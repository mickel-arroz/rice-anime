import {
  type DescargaRegistrada,
  type DescargaReport,
  descargaReason,
  descargaReport,
  descargasPath,
  type FichaRef,
  fichaKey,
  isSameFicha,
} from "@rice-anime/shared";
import { z } from "zod";
import {
  type EpisodioRef,
  type Fallo,
  isSameEpisodio,
  keyOf,
  type Terminada,
} from "../../shared/descargas.ts";
import { ApiError, json } from "../api-client.ts";
import { conFichaDeF5, conMotivoDeF5 } from "../datos-de-f5.ts";
import { createJsonFile } from "../json-file.ts";
import type { Session } from "../session.ts";
import type { Animes } from "./animes.ts";
import type { ArchivoVisto } from "./comprobacion.ts";

const falloSchema = z.object({
  reason: conMotivoDeF5(descargaReason.exclude(["already-on-disk"])),
  servidores: z.number().nullable(),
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
  animes: Pick<Animes, "fichasOf" | "keyOf" | "titleOf">;
  /** La API ya registró esa Descarga. */
  onSent(episodio: EpisodioRef): void;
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
  const isOfAnime = (one: FichaRef, ficha: FichaRef) =>
    animes.fichasOf(ficha).some((other) => isSameFicha(other, one));
  const isOf = (episodio: EpisodioRef) => (one: Registrada) => isSameEpisodio(one, episodio);

  async function send(report: DescargaReport) {
    try {
      const response = await request(descargasPath, json("POST", report));
      if (!response.ok) throw new ApiError(response.status);
      return true;
    } catch (error) {
      console.error(`No se pudo registrar ${keyOf(report)}:`, error);
      return false;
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
    // Una que la API rechaza no detiene a las demás.
    const tried = new Set<Registrada>();
    const next = () => saved.get().find((one) => !one.sent && !tried.has(one));
    for (let one = next(); one && !isDisposed; one = next()) {
      tried.add(one);
      const isSent = await send(reportOf(one));
      if (!isSent || isDisposed) continue;
      const sent = one;
      save(saved.get().map((other) => (other === sent ? { ...other, sent: true } : other)));
      onSent(one);
    }
  }

  return {
    flush,

    add(nueva: Nueva) {
      // Una exitosa es definitiva: si falla volver a descargarla, sigue ahí.
      const isReplaced = (one: Registrada) =>
        isOf(nueva)(one) && (nueva.status === "completed" || !isExitosa(one));
      const others = saved.get().filter((one) => !isReplaced(one));
      save([...others, { ...nueva, sent: false }]);
      flush();
    },

    /**
     * Terminó aquí, en cualquier Ficha de su Anime, y la API todavía no lo sabe: aunque diga que toca, no hay
     * que repetirla.
     */
    isUnsent: (episodio: EpisodioRef) =>
      saved.get().some((one) => !one.sent && animes.keyOf(one) === animes.keyOf(episodio)),

    /** Queda alguna de ese Anime que la API todavía no sabe. */
    hasUnsent: (ficha: FichaRef) => saved.get().some((one) => !one.sent && isOfAnime(one, ficha)),

    /** Cambió qué Fichas son el mismo Anime. */
    animesChanged() {
      terminadas = null;
    },

    /** Una por Episodio, de la más reciente a la más antigua. La misma lista mientras no cambie nada. */
    getTerminadas() {
      terminadas ??= toTerminadas(saved.get(), vistos, animes);
      return terminadas;
    },

    /** Las exitosas de cada Ficha, o solo las de un Anime, para comprobar sus archivos. */
    getExitosas(ficha?: FichaRef) {
      const exitosas = saved.get().filter(isExitosa);
      const wanted = ficha ? exitosas.filter((one) => isOfAnime(one, ficha)) : exitosas;
      return [...Map.groupBy(wanted, fichaKey).values()];
    },

    /** Lo que hay en el disco de esas exitosas, en el mismo orden. */
    setVistos(exitosas: ExitosaRegistrada[], next: ArchivoVisto[]) {
      for (const [index, exitosa] of exitosas.entries()) {
        const visto = next[index];
        const known = vistos.get(vistoKey(exitosa));
        if (!visto || (known?.path === visto.path && known.problem === visto.problem)) continue;
        vistos.set(vistoKey(exitosa), visto);
        terminadas = null;
      }
    },

    /** Añade las que registró la API y aquí no están; por ejemplo, porque se dañó el archivo. */
    restore(title: string, registradas: DescargaRegistrada[]) {
      const missing = registradas.filter(({ result, ...episodio }) => {
        const known = saved.get().filter(isOf(episodio));
        return known.length === 0 || (result === "completed" && !known.some(isExitosa));
      });
      if (missing.length === 0) return;
      const restored = missing.map((one): Registrada => {
        const { result, reason, sizeBytes, finishedAt, ...more } = one;
        const comun = {
          ...{ ...more, title, startEpisodio: null, sent: true },
          ...{ startedAt: finishedAt, finishedAt },
        };
        if (result === "cancelled") return { ...comun, status: result };
        const alreadyOnDisk = reason === "already-on-disk";
        if (result === "completed") {
          const unknown = { path: null, videoServer: null };
          return { ...comun, ...unknown, status: result, sizeBytes, alreadyOnDisk };
        }
        const fallo: Fallo = {
          reason: alreadyOnDisk || reason === null ? "unknown" : reason,
          ...{ servidores: null, path: null, saved: null },
        };
        return { ...comun, status: result, fallo, videoServer: null };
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

const isExitosa = (one: Registrada) => one.status === "completed";

/** Lo que se le cuenta a la API. */
function reportOf(one: Registrada): DescargaReport {
  const { sitio, slug, number, attempts, startedAt, status: result } = one;
  const comun = { sitio, slug, number, attempts, startedAt, result };
  switch (one.status) {
    case "completed": {
      const { videoServer, sizeBytes, alreadyOnDisk } = one;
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

/** Una nueva Descarga del mismo Episodio empieza sin nada visto. */
const vistoKey = (one: Registrada) => `${keyOf(one)}/${one.startedAt}`;

/** Una por Episodio de cada Anime, de la más reciente a la más antigua. */
function toTerminadas(
  all: Registrada[],
  vistos: ReadonlyMap<string, ArchivoVisto>,
  animes: Pick<Animes, "keyOf" | "titleOf">,
): Terminada[] {
  const byEpisodio = Map.groupBy(all.toReversed(), animes.keyOf);
  return [...byEpisodio.values()].flatMap((same) => {
    const [latest] = same;
    if (!latest) return [];
    const { sitio, slug, number, startEpisodio } = latest;
    const title = animes.titleOf(latest) ?? latest.title;
    const exitosa = same.find(isExitosa);
    // Lo que no salió bien solo cuenta si se intentó después; antes, quizá con otra Ficha, ya no importa.
    const last = latest.status === "completed" ? undefined : latest;
    const visto = exitosa && vistos.get(vistoKey(exitosa));
    return {
      ...{ sitio, slug, number, title, startEpisodio },
      exitosa: exitosa
        ? {
            path: visto?.path ?? exitosa.path,
            problem: visto?.problem ?? null,
            alreadyOnDisk: exitosa.alreadyOnDisk,
            finishedAt: exitosa.finishedAt,
          }
        : null,
      last: last ? lastOf(last) : null,
    };
  });
}

function lastOf(one: Exclude<Registrada, ExitosaRegistrada>): Terminada["last"] {
  const { status, finishedAt } = one;
  if (status === "cancelled") return { status, finishedAt };
  return { status, finishedAt, fallo: one.fallo, attempts: one.attempts };
}
