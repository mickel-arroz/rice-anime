import { type DescargaReport, descargaReport, descargasPath } from "@rice-anime/shared";
import { z } from "zod";
import type { DescargaExitosa } from "../../shared/descargas.ts";
import { ApiError, json } from "../api-client.ts";
import { createJsonFile } from "../json-file.ts";
import type { Session } from "../session.ts";

/** Cuántas exitosas de cada Anime se muestran. El resto está en su Detalle. */
const recentPerAnime = 8;

const registroSchema = z.array(
  z.object({
    title: z.string(),
    startEpisodio: z.number(),
    path: z.string(),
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
 * Las Descargas exitosas de un Usuario en esta PC. Se guardan en el disco antes de contárselas a la
 * API: si no responde, se vuelven a enviar hasta que las registre.
 */
export function createRegistro({ file, request, onSent }: RegistroOptions) {
  const saved = createJsonFile<Terminada[]>(file, registroSchema, []);
  let isSending = false;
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
  async function flush() {
    if (isSending) return;
    isSending = true;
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
    isSending = false;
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

    /** Las últimas de cada Anime, de la más reciente a la más antigua. */
    recent(): DescargaExitosa[] {
      const counts = new Map<string, number>();
      return saved
        .get()
        .toReversed()
        .filter(({ report: { slug } }) => {
          counts.set(slug, (counts.get(slug) ?? 0) + 1);
          return (counts.get(slug) ?? 0) <= recentPerAnime;
        })
        .map(({ title, startEpisodio, path, finishedAt, report }) => ({
          slug: report.slug,
          title,
          number: report.number,
          startEpisodio,
          path,
          alreadyOnDisk: report.reason === "already-on-disk",
          finishedAt,
        }));
    },

    dispose() {
      isDisposed = true;
    },
  };
}
