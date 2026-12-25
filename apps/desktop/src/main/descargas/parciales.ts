import { sitioId } from "@rice-anime/shared";
import { z } from "zod";
import { type EpisodioRef, keyOf } from "../../shared/descargas.ts";
import { conEpisodiosDeF5 } from "../datos-de-f5.ts";
import { createJsonFile } from "../json-file.ts";
import { type Servidor, servidorKey } from "../sitios/adapter.ts";
import type { Tramo } from "./tramos.ts";

const parcialSchema = z.object({
  /** El Sitio en el que estaba. Sin él lo dejó una versión que solo usaba el de su Ficha. */
  sitio: sitioId.optional(),
  /** El nombre del Servidor de video del que venía. */
  servidor: z.string(),
  /** Su reproductor: un Sitio puede dar dos con el mismo nombre. */
  playerUrl: z.string(),
  totalBytes: z.number(),
  etag: z.string().nullable(),
  lastModified: z.string().nullable(),
  extension: z.string(),
  /** Ya se agotó con él una ronda de intentos: a la siguiente se compara con los demás. */
  isExhausted: z.boolean(),
  /**
   * Lo que ya hay de él en el disco, con su tamaño reservado. Sin esto lo dejó una versión que lo escribía
   * seguido, o aún no llegó nada: lo que hay es lo que pesa el archivo.
   */
  tramos: z
    .array(z.object({ start: z.number(), end: z.number() }))
    .readonly()
    .optional(),
});
/** De qué video es un archivo parcial: solo se sigue con ese mismo. */
export type Parcial = z.infer<typeof parcialSchema>;

/** ¿Es de ese Servidor de su Sitio? En la duda no: con otro, se empieza de cero. */
export const isServidorOf = (
  { name, playerUrl }: Pick<Servidor, "name" | "playerUrl">,
  parcial: Parcial,
) => servidorKey(name) === servidorKey(parcial.servidor) && playerUrl === parcial.playerUrl;

export type Parciales = ReturnType<typeof createParciales>;

/** De qué video es cada archivo que quedó a medias. Es de la computadora, como el disco. */
export function createParciales(file: string) {
  const saved = createJsonFile(file, conEpisodiosDeF5(z.record(z.string(), parcialSchema)), {});
  /** Los de esta vez que se abrió la app. */
  const fresh = new Set<string>();

  const save = (next: Record<string, Parcial>) => {
    try {
      saved.set(next);
    } catch (error) {
      // Sigue en memoria: como mucho, al reabrir la app empieza de cero.
      console.error("No se pudo guardar qué quedó a medias:", error);
    }
  };

  const find = (episodio: EpisodioRef): Parcial | null => saved.get()[keyOf(episodio)] ?? null;
  const set = (episodio: EpisodioRef, parcial: Parcial) =>
    save({ ...saved.get(), [keyOf(episodio)]: parcial });

  return {
    find,
    set,

    /** Eso ya está en el disco. */
    setTramos(episodio: EpisodioRef, tramos: readonly Tramo[]) {
      const parcial = find(episodio);
      if (parcial) set(episodio, { ...parcial, tramos });
    },

    /** Se agotaron los intentos de una ronda. */
    exhaust(episodio: EpisodioRef) {
      const parcial = find(episodio);
      if (parcial) set(episodio, { ...parcial, isExhausted: true });
    },

    /** Si ya estaba a medias al abrir la app. */
    isFromBefore: (episodio: EpisodioRef) => !fresh.has(keyOf(episodio)),

    /** Se está escribiendo: si se corta, ya no será de otra vez que se abrió la app. */
    touch: (episodio: EpisodioRef) => void fresh.add(keyOf(episodio)),

    forget(episodio: EpisodioRef) {
      const { [keyOf(episodio)]: known, ...rest } = saved.get();
      if (known) save(rest);
    },
  };
}
