import {
  type DescargaRegistrada,
  type DescargaReport,
  descargaReason,
  descargaReport,
  descargasPath,
  recentEpisodiosCount,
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
import { createJsonFile } from "../json-file.ts";
import type { Session } from "../session.ts";
import type { ArchivoVisto } from "./comprobacion.ts";
import type { AnimeNames } from "./nombres.ts";

/** Cuántas exitosas de cada Anime se muestran, además de las de sus últimos Episodios. */
const recentPerAnime = 8;

const falloSchema = z.object({
  reason: descargaReason.exclude(["already-on-disk"]),
  servidores: z.number().nullable(),
  path: z.string().nullable(),
  saved: z.object({ receivedBytes: z.number(), totalBytes: z.number() }).nullable(),
}) satisfies z.ZodType<Fallo>;

/** Lo que se guarda de cualquier Descarga que terminó. */
const comun = z.object({
  ...descargaReport.pick({ slug: true, number: true, attempts: true, startedAt: true }).shape,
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
const registroSchema = z.array(
  z.discriminatedUnion("status", [
    exitosaSchema,
    comun.extend({ status: z.literal("failed"), fallo: falloSchema, videoServer }),
    comun.extend({ status: z.literal("cancelled") }),
  ]),
);
type ExitosaRegistrada = z.infer<typeof exitosaSchema>;
type Registrada = z.infer<typeof registroSchema>[number];
/** Sin lo que solo sabe el registro. Uno a uno, para no perder qué trae cada una. */
type Nueva<One = Registrada> = One extends unknown ? Omit<One, "sent"> : never;

interface RegistroOptions extends Pick<Session, "request"> {
  /** El de este Usuario: lo que quede por enviar no puede salir a nombre de otro. */
  file: string;
  /** La API ya registró esa Descarga. */
  onSent(slug: string, number: number): void;
}

/**
 * Cómo terminó la última Descarga de cada Episodio de un Usuario en esta PC y, si no salió bien, también
 * la última exitosa. Se guardan en el disco antes de contárselas a la API: si no responde, se vuelven a
 * enviar hasta que las registre.
 */
export function createRegistro({ file, request, onSent }: RegistroOptions) {
  const saved = createJsonFile<Registrada[]>(file, registroSchema, []);
  /** Lo último que se vio en el disco de cada exitosa. */
  const vistos = new Map<string, ArchivoVisto>();
  let version = 0;
  let sending: Promise<void> | null = null;
  let isDisposed = false;

  const save = (next: Registrada[]) => {
    version++;
    try {
      saved.set(next);
    } catch (error) {
      // Sigue en memoria; por ejemplo, porque el disco está lleno.
      console.error("No se pudo guardar el registro de Descargas:", error);
    }
  };
  const isOf = (episodio: EpisodioRef) => (one: Registrada) => isSameEpisodio(one, episodio);

  async function send(report: DescargaReport) {
    try {
      const response = await request(descargasPath, json("POST", report));
      if (!response.ok) throw new ApiError(response.status);
      return true;
    } catch (error) {
      console.error(`No se pudo registrar ${report.slug}/${report.number}:`, error);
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
      onSent(one.slug, one.number);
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

    /** Terminó aquí y la API todavía no lo sabe: aunque diga que toca, no hay que repetirla. */
    isUnsent: (slug: string, number: number) =>
      saved.get().some((one) => !one.sent && isOf({ slug, number })(one)),

    /** Cambia con cada cosa que cambie aquí. */
    getVersion: () => version,

    /** Las que se muestran. */
    getShown: () => shownOf(toTerminadas(saved.get(), vistos)),

    /** Todas las de un Anime. */
    getAnime: (slug: string) =>
      toTerminadas(
        saved.get().filter((one) => one.slug === slug),
        vistos,
      ),

    /** Las exitosas de cada Anime, o solo las de uno, para comprobar sus archivos. */
    getExitosas(slug?: string) {
      const exitosas = saved.get().filter(isExitosa);
      const wanted = slug ? exitosas.filter((one) => one.slug === slug) : exitosas;
      return [...Map.groupBy(wanted, (one) => one.slug).values()];
    },

    /** Lo que hay en el disco de esas exitosas, en el mismo orden. */
    setVistos(exitosas: ExitosaRegistrada[], next: ArchivoVisto[]) {
      for (const [index, exitosa] of exitosas.entries()) {
        const visto = next[index];
        const known = vistos.get(vistoKey(exitosa));
        if (!visto || (known?.path === visto.path && known.problem === visto.problem)) continue;
        vistos.set(vistoKey(exitosa), visto);
        version++;
      }
    },

    /** Añade las que registró la API y aquí no están; por ejemplo, porque se dañó el archivo. */
    restore({ slug, title }: AnimeNames, registradas: DescargaRegistrada[]) {
      const missing = registradas.filter(({ number, result }) => {
        const known = saved.get().filter(isOf({ slug, number }));
        return known.length === 0 || (result === "completed" && !known.some(isExitosa));
      });
      if (missing.length === 0) return;
      const restored = missing.map((one): Registrada => {
        const { result, reason, sizeBytes, finishedAt, ...more } = one;
        const comun = {
          ...{ ...more, slug, title, startEpisodio: null, sent: true },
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
  const { slug, number, attempts, startedAt, status: result } = one;
  const comun = { slug, number, attempts, startedAt, result };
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

/** Una por Episodio, de la más reciente a la más antigua. */
function toTerminadas(all: Registrada[], vistos: ReadonlyMap<string, ArchivoVisto>): Terminada[] {
  const byEpisodio = Map.groupBy(all.toReversed(), keyOf);
  return [...byEpisodio.values()].flatMap((same) => {
    const [latest] = same;
    if (!latest) return [];
    const { slug, number, title, startEpisodio } = latest;
    // Una exitosa quita lo anterior: lo que haya además se intentó después.
    const exitosa = same.find(isExitosa);
    const last = same.find((one) => one.status !== "completed");
    const visto = exitosa && vistos.get(vistoKey(exitosa));
    return {
      ...{ slug, number, title, startEpisodio },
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

/**
 * Las que tienen algo que contar y, de cada Anime, las más recientes y las de sus últimos Episodios.
 */
function shownOf(terminadas: Terminada[]) {
  const shown = new Set(terminadas.filter(({ exitosa, last }) => last || exitosa?.problem));
  for (const ofAnime of Map.groupBy(terminadas, ({ slug }) => slug).values()) {
    const byNumber = ofAnime.toSorted((a, b) => b.number - a.number);
    const lasts = [...ofAnime.slice(0, recentPerAnime), ...byNumber.slice(0, recentEpisodiosCount)];
    for (const one of lasts) shown.add(one);
  }
  return terminadas.filter((one) => shown.has(one));
}
