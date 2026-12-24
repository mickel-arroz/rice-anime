import {
  type DescargaReport,
  descargaReason,
  descargaReport,
  descargasPath,
} from "@rice-anime/shared";
import { z } from "zod";
import type {
  DescargaCancelada,
  DescargaExitosa,
  DescargaFallida,
  EpisodioDescarga,
  Fallo,
} from "../../shared/descargas.ts";
import { ApiError, json } from "../api-client.ts";
import { createJsonFile } from "../json-file.ts";
import type { Session } from "../session.ts";

/** Cuántas exitosas de cada Anime se muestran. El resto está en su Detalle. */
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
    /** Dónde quedó una exitosa. */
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

export interface Terminadas {
  /** Las últimas exitosas de cada Anime. */
  recent: DescargaExitosa[];
  fallidas: DescargaFallida[];
  canceladas: DescargaCancelada[];
}

interface RegistroOptions extends Pick<Session, "request"> {
  /** El de este Usuario: lo que quede por enviar no puede salir a nombre de otro. */
  file: string;
  /** La API ya registró esa Descarga. */
  onSent(slug: string, number: number): void;
}

/**
 * Cómo terminó la última Descarga de cada Episodio de un Usuario en esta PC. Se guardan en el disco antes de contárselas a la
 * API: si no responde, se vuelven a enviar hasta que las registre.
 */
export function createRegistro({ file, request, onSent }: RegistroOptions) {
  const saved = createJsonFile<Terminada[]>(file, registroSchema, []);
  let sending: Promise<void> | null = null;
  let isDisposed = false;

  const save = (next: Terminada[]) => {
    try {
      saved.set(next);
    } catch (error) {
      // Sigue en memoria; por ejemplo, porque el disco está lleno.
      console.error("No se pudo guardar el registro de Descargas:", error);
    }
  };
  const isOf = (slug: string, number: number) => (one: Terminada) =>
    one.report.slug === slug && one.report.number === number;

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
      const { slug, number } = terminada.report;
      const others = saved.get().filter((one) => !isOf(slug, number)(one));
      save([...others, { ...terminada, sent: false }]);
      flush();
    },

    /** Terminó aquí y la API todavía no lo sabe: aunque diga que toca, no hay que repetirla. */
    isUnsent: (slug: string, number: number) =>
      saved.get().some((one) => !one.sent && isOf(slug, number)(one)),

    /** Todas las que se muestran, de la más reciente a la más antigua. */
    getAll(): Terminadas {
      const counts = new Map<string, number>();
      const all: Terminadas = { recent: [], fallidas: [], canceladas: [] };
      for (const { path, fallo, report, ...more } of saved.get().toReversed()) {
        const { slug, number, attempts, reason } = report;
        const { title, startEpisodio, finishedAt } = more;
        const episodio: EpisodioDescarga = { slug, number, title, startEpisodio };
        if (report.result === "cancelled") all.canceladas.push({ ...episodio, finishedAt });
        if (fallo) all.fallidas.push({ ...episodio, fallo, attempts, finishedAt });
        if (path === null) continue;
        const count = (counts.get(slug) ?? 0) + 1;
        counts.set(slug, count);
        if (count > recentPerAnime) continue;
        const alreadyOnDisk = reason === "already-on-disk";
        all.recent.push({ ...episodio, path, alreadyOnDisk, finishedAt });
      }
      return all;
    },

    dispose() {
      isDisposed = true;
    },
  };
}
