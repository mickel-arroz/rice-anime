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
  type DescargaExitosa,
  type EpisodioDescarga,
  type EpisodioRef,
  type Fallo,
  isSameEpisodio,
  keyOf,
  type Terminadas,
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

const registroSchema = z.array(
  z.object({
    title: z.string(),
    startEpisodio: z.number().nullable(),
    /** Dónde quedó una exitosa, si se sabe. */
    path: z.string().nullable(),
    /** Por qué falló una fallida. */
    fallo: falloSchema.nullable().default(null),
    finishedAt: z.string(),
    /** La API ya la registró. */
    sent: z.boolean(),
    /** Las medidas del video. Las primeras versiones no las guardaban. */
    resolution: z.object({ width: z.number(), height: z.number() }).nullable().default(null),
    report: descargaReport,
  }),
);
type Terminada = z.infer<typeof registroSchema>[number];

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
  const saved = createJsonFile<Terminada[]>(file, registroSchema, []);
  /** Lo último que se vio en el disco de cada exitosa. */
  const vistos = new Map<string, ArchivoVisto>();
  let version = 0;
  let sending: Promise<void> | null = null;
  let isDisposed = false;

  const save = (next: Terminada[]) => {
    version++;
    try {
      saved.set(next);
    } catch (error) {
      // Sigue en memoria; por ejemplo, porque el disco está lleno.
      console.error("No se pudo guardar el registro de Descargas:", error);
    }
  };
  const isOf = (episodio: EpisodioRef) => (one: Terminada) => isSameEpisodio(one.report, episodio);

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
    const tried = new Set<Terminada>();
    const next = () => saved.get().find((one) => !one.sent && !tried.has(one));
    for (let one = next(); one && !isDisposed; one = next()) {
      tried.add(one);
      const isSent = await send(one.report);
      if (!isSent || isDisposed) continue;
      const sent = one;
      save(saved.get().map((other) => (other === sent ? { ...other, sent: true } : other)));
      onSent(one.report.slug, one.report.number);
    }
  }

  return {
    flush,

    add(terminada: Omit<Terminada, "sent">) {
      const { report } = terminada;
      // Una exitosa es definitiva: si falla volver a descargarla, sigue ahí.
      const isReplaced = (one: Terminada) =>
        isOf(report)(one) && (isExitosa(terminada) || !isExitosa(one));
      const others = saved.get().filter((one) => !isReplaced(one));
      save([...others, { ...terminada, sent: false }]);
      flush();
    },

    /** Terminó aquí y la API todavía no lo sabe: aunque diga que toca, no hay que repetirla. */
    isUnsent: (slug: string, number: number) =>
      saved.get().some((one) => !one.sent && isOf({ slug, number })(one)),

    /** Cambia con cada cosa que cambie aquí. */
    getVersion: () => version,

    /** Las que se muestran. */
    getShown(): Terminadas {
      const all = toTerminadas(saved.get(), vistos);
      return { ...all, exitosas: shownOf(all) };
    },

    /** Todas las de un Anime. */
    getAnime: (slug: string) =>
      toTerminadas(
        saved.get().filter(({ report }) => report.slug === slug),
        vistos,
      ),

    /** Las exitosas de cada Anime, o solo las de uno, para comprobar sus archivos. */
    getExitosas(slug?: string) {
      const exitosas = saved
        .get()
        .filter((one) => isExitosa(one) && one.report.slug === (slug ?? one.report.slug));
      return [...Map.groupBy(exitosas, ({ report }) => report.slug).values()];
    },

    /** Lo que hay en el disco de esas exitosas, en el mismo orden. */
    setVistos(exitosas: Terminada[], next: ArchivoVisto[]) {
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
      const restored = missing.map(({ finishedAt, ...report }): Terminada => {
        const { result, reason } = report;
        const isFallida = result === "failed" && reason !== "already-on-disk";
        const fallo = { reason: reason ?? "unknown", servidores: null, path: null, saved: null };
        return {
          ...{ title, startEpisodio: null, path: null, resolution: null, sent: true, finishedAt },
          fallo: isFallida ? (fallo as Fallo) : null,
          report: { ...report, slug, videoServer: null, startedAt: finishedAt },
        };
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

const isExitosa = ({ report }: Pick<Terminada, "report">) => report.result === "completed";

/** Una nueva Descarga del mismo Episodio empieza sin nada visto. */
const vistoKey = ({ report }: Terminada) => `${keyOf(report)}/${report.startedAt}`;

/** De la más reciente a la más antigua. */
function toTerminadas(all: Terminada[], vistos: ReadonlyMap<string, ArchivoVisto>): Terminadas {
  const terminadas: Terminadas = { exitosas: [], fallidas: [], canceladas: [] };
  const seen = new Set<string>();
  for (const terminada of all.toReversed()) {
    const { title, startEpisodio, path, fallo, finishedAt, report } = terminada;
    const { slug, number, attempts, reason } = report;
    const isLast = !seen.has(keyOf(report));
    seen.add(keyOf(report));
    const episodio: EpisodioDescarga = { slug, number, title, startEpisodio };
    if (!isExitosa(terminada)) {
      if (!isLast) continue;
      if (fallo) terminadas.fallidas.push({ ...episodio, fallo, attempts, finishedAt });
      else terminadas.canceladas.push({ ...episodio, finishedAt });
      continue;
    }
    const visto = vistos.get(vistoKey(terminada));
    terminadas.exitosas.push({
      ...episodio,
      path: visto?.path ?? path,
      problem: visto?.problem ?? null,
      alreadyOnDisk: reason === "already-on-disk",
      finishedAt,
    });
  }
  return terminadas;
}

/**
 * Las que tienen un problema, las que no se pudieron volver a descargar y, de cada Anime, las más
 * recientes y las de sus últimos Episodios.
 */
function shownOf({ exitosas, fallidas, canceladas }: Terminadas) {
  const again = new Set([...fallidas, ...canceladas].map(keyOf));
  const shown = new Set<DescargaExitosa>(
    exitosas.filter((one) => one.problem !== null || again.has(keyOf(one))),
  );
  for (const ofAnime of Map.groupBy(exitosas, ({ slug }) => slug).values()) {
    const byNumber = ofAnime.toSorted((a, b) => b.number - a.number);
    const lasts = [...ofAnime.slice(0, recentPerAnime), ...byNumber.slice(0, recentEpisodiosCount)];
    for (const one of lasts) shown.add(one);
  }
  return exitosas.filter((one) => shown.has(one));
}
