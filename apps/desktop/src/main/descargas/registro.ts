import {
  type DescargaRegistrada,
  type DescargaReport,
  descargaReason,
  descargaReport,
  descargaReportsResult,
  descargasTerminadasPath,
  type FichaRef,
  fichaKey,
  hasFicha,
  isSameFicha,
  maxDescargasPerReport,
  sitioId,
} from "@rice-anime/shared";
import { z } from "zod";
import { foundInCulpable, sitioDelFallo } from "../../shared/avisos-descargas.ts";
import {
  type EpisodioRef,
  type Fallo,
  isSameEpisodio,
  keyOf,
  type Terminada,
} from "../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../shared/sitios.ts";
import { json, readJson } from "../api-client.ts";
import { conFichaDeF5, conMotivoDeF5 } from "../datos-de-f5.ts";
import type { DiskFile } from "../file-guard.ts";
import { createJsonFile } from "../json-file.ts";
import type { Session } from "../session.ts";
import type { Animes } from "./animes.ts";
import type { ArchivoVisto } from "./comprobacion.ts";

const falloSchema = z.object({
  reason: conMotivoDeF5(descargaReason.exclude(["already-on-disk"])),
  // La que guardó una versión que solo miraba un Sitio no los dice.
  sitios: z
    .array(
      z.object({
        sitio: sitioId,
        found: z.enum([
          ...["servidores", "missing", "dubbed-only"],
          ...["unresponsive", "changed", "verification"],
        ] as const),
        servidores: z.number(),
      }),
    )
    .default([]),
  path: z.string().nullable(),
  saved: z.object({ receivedBytes: z.number(), totalBytes: z.number() }).nullable(),
}) satisfies z.ZodType<Fallo>;

/** Lo que se guarda de cualquier Descarga que terminó. */
const comun = z.object({
  ...descargaReport.pick({ sitio: true, slug: true, number: true }).shape,
  ...descargaReport.pick({ attempts: true, startedAt: true }).shape,
  title: z.string(),
  startEpisodio: z.number().nullable(),
  finishedAt: z.string(),
  /** La API ya la registró. */
  sent: z.boolean(),
});
const { videoServer, sizeBytes } = descargaReport.shape;
const exitosaSchema = comun.extend({
  status: z.literal("completed"),
  /** Dónde quedó, si se sabe. */
  path: z.string().nullable(),
  sizeBytes,
  videoServer,
  alreadyOnDisk: z.boolean(),
  /**
   * Lo que se intentó después no salió bien, y al Validar se encontró su video. Es la misma Descarga, con su
   * fecha; a la API se le cuenta como un video que ya estaba en el disco.
   */
  isRecovered: z.boolean().optional(),
  /** Salió de una Ficha que ya no es de su Anime, y el Usuario ya dijo qué hacer con el archivo. */
  isAnswered: z.boolean().optional(),
});
const registroSchema = conFichaDeF5(
  z.array(
    z.discriminatedUnion("status", [
      exitosaSchema,
      comun.extend({ status: z.literal("failed"), fallo: falloSchema, videoServer }),
      comun.extend({ status: z.literal("cancelled") }),
    ]),
  ),
);
type ExitosaRegistrada = z.infer<typeof exitosaSchema>;
type Registrada = z.infer<typeof registroSchema>[number];
/** Sin lo que solo sabe el registro. Uno a uno, para no perder qué trae cada una. */
type Nueva<One = Registrada> = One extends unknown ? Omit<One, "sent"> : never;

interface RegistroOptions extends Pick<Session, "request"> {
  /** El de este Usuario: lo que quede por enviar no puede salir a nombre de otro. */
  file: string;
  /** Qué Fichas son el mismo Anime. */
  animes: Pick<Animes, "cuentaPara" | "fichasOf" | "keyOf" | "titleOf">;
  /** La API ya registró esas Descargas. La Ficha de cada una es una de las de su Anime. */
  onSent(episodios: EpisodioRef[]): void;
}

/**
 * Cómo terminó la última Descarga de cada Episodio de un Usuario en esta PC y, si no salió bien, también
 * la última exitosa. Se guardan en el disco antes de contárselas a la API: si no responde, se vuelven a
 * enviar hasta que las registre.
 */
export function createRegistro({ file, request, animes, onSent }: RegistroOptions) {
  const saved = createJsonFile<Registrada[]>(file, registroSchema, []);
  /** Lo último que se vio en el disco de cada exitosa. */
  const vistos = new Map<string, ArchivoVisto>();
  /** Lo que se cuenta de lo guardado y lo visto, hasta que cambie algo. */
  let terminadas: Terminada[] | null = null;
  let sending: Promise<void> | null = null;
  let isDisposed = false;

  const save = (next: Registrada[]) => {
    terminadas = null;
    try {
      saved.set(next);
    } catch (error) {
      // Sigue en memoria; por ejemplo, porque el disco está lleno.
      console.error("No se pudo guardar el registro de Descargas:", error);
    }
  };
  const isOfAnime = (one: Registrada, ficha: FichaRef) => {
    const cuenta = animes.cuentaPara(one);
    return hasFicha({ fichas: animes.fichasOf(ficha) }, cuenta);
  };
  const isOf = (episodio: EpisodioRef) => (one: Registrada) => isSameEpisodio(one, episodio);

  /** Una que no cumple el contrato haría que la API rechazara la petición entera. */
  function isSendable(one: Registrada) {
    const { success, error } = descargaReport.safeParse(reportOf(one));
    if (!success) console.error(`No se puede contar a la API ${keyOf(one)}:`, error);
    return success;
  }

  /** Las que la API registró: no conoce los Episodios que no están en el Catálogo. */
  async function send(some: Registrada[]): Promise<Registrada[]> {
    try {
      const response = await request(descargasTerminadasPath, json("POST", some.map(reportOf)));
      const { unknown } = await readJson(response, descargaReportsResult);
      const rejected = new Set(unknown);
      const sent = some.filter((_, index) => !rejected.has(index));
      if (sent.length < some.length) {
        const left = some.filter((_, index) => rejected.has(index)).map(keyOf);
        console.error(`La API no conoce ${left.join(", ")}`);
      }
      return sent;
    } catch (error) {
      console.error(`No se pudo registrar ${some.map(keyOf).join(", ")}:`, error);
      return [];
    }
  }

  /** Envía las que faltan, de la más antigua a la más reciente. */
  function flush() {
    sending ??= sendAll().finally(() => {
      sending = null;
    });
    return sending;
  }

  async function sendAll() {
    // Lo que la API rechaza no detiene a lo demás.
    const tried = new Set<string>();
    const next = () =>
      saved
        .get()
        .filter((one) => !one.sent && !tried.has(registradaKey(one)))
        .slice(0, maxDescargasPerReport);
    for (let some = next(); some.length > 0 && !isDisposed; some = next()) {
      for (const one of some) tried.add(registradaKey(one));
      const sendable = some.filter(isSendable);
      if (sendable.length === 0) continue;
      const sent = await send(sendable);
      if (sent.length === 0 || isDisposed) continue;
      const keys = new Set(sent.map(registradaKey));
      save(saved.get().map((one) => (keys.has(registradaKey(one)) ? { ...one, sent: true } : one)));
      onSent(sent.map((one) => ({ ...animes.cuentaPara(one), number: one.number })));
    }
  }

  /** Guarda todas de una vez, y se las cuenta a la API. */
  function addAll(nuevas: Nueva[]) {
    if (nuevas.length === 0) return;
    // Es el mismo, aunque salga de otra Ficha de su Anime. No si es de una que se quitó de él sin que lo
    // nuevo lo sea: su archivo puede estar en otra carpeta.
    const placeOf = (one: Nueva) => `${isDeQuitada(one, animes)}/${episodioDe(one, animes)}`;
    const byPlace = new Map(nuevas.map((nueva) => [placeOf(nueva), nueva]));
    const isReplaced = (one: Registrada) => {
      const nueva = byPlace.get(placeOf(one));
      // Una exitosa es definitiva: si falla volver a descargarla, sigue ahí.
      return nueva !== undefined && (nueva.status === "completed" || !isExitosa(one));
    };
    const others = saved.get().filter((one) => !isReplaced(one));
    save([...others, ...nuevas.map((nueva): Registrada => ({ ...nueva, sent: false }))]);
    flush();
  }

  /** Una por Episodio, de la más reciente a la más antigua. La misma lista mientras no cambie nada. */
  function getTerminadas() {
    terminadas ??= toTerminadas(saved.get(), vistos, animes);
    return terminadas;
  }

  return {
    flush,

    add: (nueva: Nueva) => addAll([nueva]),

    /**
     * Terminó aquí, en cualquier Ficha de su Anime, y la API todavía no lo sabe: aunque diga que toca, no hay
     * que repetirla.
     */
    isUnsent: (episodio: EpisodioRef) =>
      saved
        .get()
        .some((one) => !one.sent && one.number === episodio.number && isOfAnime(one, episodio)),

    /** Queda alguna de ese Anime que la API todavía no sabe. */
    hasUnsent: (ficha: FichaRef) => saved.get().some((one) => !one.sent && isOfAnime(one, ficha)),

    /** Cambió qué Fichas son el mismo Anime. */
    animesChanged() {
      terminadas = null;
    },

    getTerminadas,

    /** Las exitosas de cada Ficha, o solo las de un Anime, para comprobar sus archivos. */
    getExitosas(ficha?: FichaRef) {
      const exitosas = saved.get().filter(isExitosa);
      const wanted = ficha ? exitosas.filter((one) => isOfAnime(one, ficha)) : exitosas;
      const byFicha = Map.groupBy(wanted, (one) =>
        [one, animes.cuentaPara(one)].map(fichaKey).join(),
      );
      return [...byFicha.values()].flatMap((exitosas) => {
        const last = exitosas.at(-1);
        // Con el título de cuando bajaron, y la carpeta del Anime para el que cuentan.
        return last ? { anime: { ...animes.cuentaPara(last), title: last.title }, exitosas } : [];
      });
    },

    /** Si alguna exitosa de una Ficha que se quitó cuenta para el Anime de esa otra. */
    hasFrom: (quitada: FichaRef, ficha: FichaRef) =>
      saved
        .get()
        .some((one) => isExitosa(one) && isSameFicha(one, quitada) && isOfAnime(one, ficha)),

    /** El Usuario ya dijo qué hacer con esos Episodios de un Anime que salieron de una Ficha que quitó. */
    answer(ficha: FichaRef, isWanted: (number: number) => boolean = () => true) {
      const isAnswered = (one: Registrada) =>
        isWanted(one.number) && isOfAnime(one, ficha) && quitadaDe(one, animes) !== null;
      save(saved.get().map((one) => (isAnswered(one) ? { ...one, isAnswered: true } : one)));
    },

    /** Lo que hay en el disco de esas exitosas, en el mismo orden. */
    setVistos(exitosas: ExitosaRegistrada[], next: ArchivoVisto[]) {
      for (const [index, exitosa] of exitosas.entries()) {
        const visto = next[index];
        const known = vistos.get(registradaKey(exitosa));
        if (!visto || (known?.path === visto.path && known.problem === visto.problem)) continue;
        vistos.set(registradaKey(exitosa), visto);
        terminadas = null;
      }
    },

    /**
     * Dónde está ahora el video de esas exitosas de un Anime, que no estaba donde quedó o no se sabía. Devuelve
     * si alguna cambió.
     */
    relocate(ficha: FichaRef, pathOf: (number: number) => string | undefined) {
      const isLost = (one: ExitosaRegistrada) => {
        const visto = vistos.get(registradaKey(one));
        return visto ? visto.problem === "missing" : one.path === null;
      };
      let hasChanged = false;
      const next = saved.get().map((one) => {
        if (one.status !== "completed" || !isOfAnime(one, ficha) || !isLost(one)) return one;
        const path = pathOf(one.number);
        if (path === undefined || path === one.path) return one;
        hasChanged = true;
        return { ...one, path };
      });
      if (hasChanged) save(next);
      return hasChanged;
    },

    /**
     * Se encontraron en el disco los videos de esos Episodios de un Anime. Devuelve los que desde ahora quedan como
     * descargados, de menor a mayor: los que nunca bajaron bien, y los que sí pero después falló o se canceló otra
     * Descarga. `isBusy` dice si uno no se toca, porque se está bajando o se pidió otra vez.
     */
    found(
      { title, startEpisodio, ...ficha }: Pick<Registrada, "title" | "startEpisodio"> & FichaRef,
      videos: ReadonlyMap<number, Pick<DiskFile, "path" | "sizeBytes">>,
      isBusy: (number: number, hasExitosa: boolean) => boolean,
    ): number[] {
      const now = new Date().toISOString();
      const conocidas = new Map(getTerminadas().map((one) => [animes.keyOf(one), one]));
      const nuevas: Nueva[] = [];
      const recuperadas: Nueva[] = [];
      for (const [number, { path, sizeBytes }] of videos) {
        const key = animes.keyOf({ ...ficha, number });
        const { exitosa, last } = conocidas.get(key) ?? {};
        if (isBusy(number, Boolean(exitosa))) continue;
        if (!exitosa) {
          nuevas.push({
            ...{ ...ficha, number, title, startEpisodio, status: "completed", path, sizeBytes },
            ...{
              videoServer: null,
              alreadyOnDisk: true,
              attempts: 1,
              startedAt: now,
              finishedAt: now,
            },
          });
          continue;
        }
        // Si espera que el Usuario diga qué hacer con su archivo, no.
        if (!last || exitosa.quitada) continue;
        const guardada = saved
          .get()
          .filter(isExitosa)
          .findLast((one) => episodioDe(one, animes) === key);
        if (!guardada) continue;
        // Una Ficha que se quitó del Anime ya no cuenta para él desde ahora.
        const suya = { ...guardada, ...animes.cuentaPara(guardada) };
        recuperadas.push({ ...suya, path, sizeBytes, startedAt: now, isRecovered: true });
      }
      const all = [...recuperadas, ...nuevas];
      addAll(all);
      return all.map(({ number }) => number).toSorted((a, b) => a - b);
    },

    /** Añade las que registró la API de un Anime y aquí no están; por ejemplo, porque se dañó el archivo. */
    restore({ title, ...ficha }: AnimeConTitulo, registradas: DescargaRegistrada[]) {
      const missing = registradas.filter(({ result, ...episodio }) => {
        const known = saved.get().filter((one) => isOf(episodio)(one) && isOfAnime(one, ficha));
        return known.length === 0 || (result === "completed" && !known.some(isExitosa));
      });
      if (missing.length === 0) return;
      const restored = missing.map((one): Registrada => {
        const { result, reason, sizeBytes, finishedAt, videoServer = null, ...more } = one;
        const comun = {
          ...{ ...more, title, startEpisodio: null, sent: true },
          ...{ startedAt: finishedAt, finishedAt },
        };
        if (result === "cancelled") return { ...comun, status: result };
        const alreadyOnDisk = reason === "already-on-disk";
        if (result === "completed") {
          return { ...comun, path: null, status: result, videoServer, sizeBytes, alreadyOnDisk };
        }
        const fallo: Fallo = {
          reason: alreadyOnDisk || reason === null ? "unknown" : reason,
          ...{ sitios: [], path: null, saved: null },
        };
        return { ...comun, status: result, fallo, videoServer };
      });
      save(
        [...restored, ...saved.get()].toSorted(
          (a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt),
        ),
      );
    },

    dispose() {
      isDisposed = true;
    },
  };
}

const isExitosa = (one: Registrada): one is ExitosaRegistrada => one.status === "completed";

/** Lo que se le cuenta a la API. */
function reportOf(one: Registrada): DescargaReport {
  const { sitio, slug, number, attempts, startedAt, status: result } = one;
  const comun = { sitio, slug, number, attempts, startedAt, result };
  switch (one.status) {
    case "completed": {
      const { videoServer, sizeBytes, alreadyOnDisk, isRecovered } = one;
      if (isRecovered) return { ...comun, reason: "already-on-disk", videoServer: null, sizeBytes };
      return { ...comun, reason: alreadyOnDisk ? "already-on-disk" : null, videoServer, sizeBytes };
    }
    case "failed":
      return {
        ...comun,
        reason: one.fallo.reason,
        videoServer: one.videoServer,
        sizeBytes: null,
      };
    case "cancelled":
      return { ...comun, reason: null, videoServer: null, sizeBytes: null };
  }
}

type FichasDeAnimes = Pick<Animes, "cuentaPara" | "keyOf">;
/** El Episodio para el que cuenta, el mismo desde cualquier Ficha de su Anime. */
const episodioDe = (one: Nueva, animes: FichasDeAnimes) =>
  animes.keyOf({ ...animes.cuentaPara(one), number: one.number });
/** Salió de una Ficha que el Usuario quitó después de su Anime. */
const isDeQuitada = (one: Nueva, animes: FichasDeAnimes) =>
  !isSameFicha(animes.cuentaPara(one), one);

/** La Ficha de la que salió una exitosa, si ya no es de su Anime y falta que el Usuario diga qué hacer. */
function quitadaDe(one: Registrada, animes: Pick<Animes, "cuentaPara">): FichaRef | null {
  // Lo que ya estaba en el disco no salió de ella.
  if (one.status !== "completed" || one.alreadyOnDisk || one.isAnswered) return null;
  const { sitio, slug } = one;
  return isSameFicha(animes.cuentaPara(one), one) ? null : { sitio, slug };
}

/** De qué Descarga se trata, aunque cambie algo de ella. Otra del mismo Episodio empieza a otra hora. */
const registradaKey = (one: Registrada) => `${keyOf(one)}/${one.startedAt}`;

/** Una por Episodio de cada Anime, de la más reciente a la más antigua. */
function toTerminadas(
  all: Registrada[],
  vistos: ReadonlyMap<string, ArchivoVisto>,
  animes: Pick<Animes, "cuentaPara" | "keyOf" | "titleOf">,
): Terminada[] {
  const byEpisodio = Map.groupBy(all.toReversed(), (one) => episodioDe(one, animes));
  return [...byEpisodio.values()].flatMap((same) => {
    const [latest] = same;
    if (!latest) return [];
    const { number, startEpisodio } = latest;
    const ficha = animes.cuentaPara(latest);
    const title = animes.titleOf(ficha) ?? latest.title;
    const exitosa = same.find(isExitosa);
    // Lo que no salió bien solo cuenta si se intentó después; antes, quizá con otra Ficha, ya no importa.
    const last = latest.status === "completed" ? undefined : latest;
    const visto = exitosa && vistos.get(registradaKey(exitosa));
    return {
      ...{ ...ficha, number, title, startEpisodio },
      exitosa: exitosa
        ? {
            path: visto?.path ?? exitosa.path,
            problem: visto?.problem ?? null,
            alreadyOnDisk: exitosa.alreadyOnDisk,
            origen: { sitio: exitosa.sitio, videoServer: exitosa.videoServer },
            finishedAt: exitosa.finishedAt,
            quitada: visto?.problem === "missing" ? null : quitadaDe(exitosa, animes),
          }
        : null,
      last: last ? lastOf(last) : null,
    };
  });
}

function lastOf(one: Exclude<Registrada, ExitosaRegistrada>): Terminada["last"] {
  const { status, finishedAt } = one;
  if (status === "cancelled") return { status, finishedAt };
  return { status, finishedAt, fallo: withCulpable(one), attempts: one.attempts };
}

/** Lo que guardó F5 y lo que viene de la API no dicen qué dio cada Sitio: el que falló es el de su Ficha. */
function withCulpable({ fallo, sitio }: Extract<Registrada, { status: "failed" }>): Fallo {
  const found = foundInCulpable(fallo.reason);
  if (!found || sitioDelFallo(fallo)) return fallo;
  return { ...fallo, sitios: [...fallo.sitios, { sitio, found, servidores: 0 }] };
}
