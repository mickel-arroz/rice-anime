import { z } from "zod";
import type { EpisodioDescarga } from "../../shared/descargas.ts";
import type { Servidor } from "../jkanime/reader.ts";
import { createJsonFile } from "../json-file.ts";

const parcialSchema = z.object({
  /** El nombre del Servidor de video del que venía. */
  servidor: z.string(),
  /** Su reproductor: jkanime puede dar dos con el mismo nombre. */
  playerUrl: z.string(),
  totalBytes: z.number(),
  etag: z.string().nullable(),
  lastModified: z.string().nullable(),
  extension: z.string(),
});
/** De qué video es un archivo parcial: solo se sigue con ese mismo. */
export type Parcial = z.infer<typeof parcialSchema>;

/** ¿Es de ese Servidor? En la duda no: con otro, se empieza de cero. */
export const isServidorOf = (
  { name, playerUrl }: Pick<Servidor, "name" | "playerUrl">,
  parcial: Parcial,
) => name === parcial.servidor && playerUrl === parcial.playerUrl;

export type Parciales = ReturnType<typeof createParciales>;

type Episodio = Pick<EpisodioDescarga, "slug" | "number">;
const keyOf = ({ slug, number }: Episodio) => `${slug}/${number}`;

/** De qué video es cada archivo que quedó a medias. Es de la computadora, como el disco. */
export function createParciales(file: string) {
  const saved = createJsonFile(file, z.record(z.string(), parcialSchema), {});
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

  return {
    find: (episodio: Episodio): Parcial | null => saved.get()[keyOf(episodio)] ?? null,

    /** Si ya estaba a medias al abrir la app. */
    isFromBefore: (episodio: Episodio) => !fresh.has(keyOf(episodio)),

    /** Se está escribiendo: si se corta, ya no será de otra vez que se abrió la app. */
    touch: (episodio: Episodio) => void fresh.add(keyOf(episodio)),

    set(episodio: Episodio, parcial: Parcial) {
      save({ ...saved.get(), [keyOf(episodio)]: parcial });
    },

    forget(episodio: Episodio) {
      const { [keyOf(episodio)]: known, ...rest } = saved.get();
      if (known) save(rest);
    },
  };
}
