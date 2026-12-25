import { type FichaRef, sitioId } from "@rice-anime/shared";
import { z } from "zod";
import { keyOf } from "../../shared/descargas.ts";
import { conEpisodiosDeF5 } from "../datos-de-f5.ts";
import { createJsonFile } from "../json-file.ts";
import { type Servidor, servidorKey } from "../sitios/adapter.ts";
import type { Tramo } from "./tramos.ts";

const parcialSchema = z.object({
  /** El Sitio en el que estaba. */
  sitio: sitioId,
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
  /**
   * Ya llegó entero, y solo falta darle su nombre: no hay nada que pedir al Servidor. `slug` es el de la
   * Ficha de la que bajó.
   */
  completo: z.object({ slug: z.string() }).optional(),
});
/** De qué video es un archivo parcial: solo se sigue con ese mismo. */
export type Parcial = z.infer<typeof parcialSchema>;
/** Lo que dejó una versión que los recordaba por su Episodio. Sin Sitio, estaba en el de su Ficha. */
const parcialDeEpisodio = parcialSchema.partial({ sitio: true });

/** ¿Es de ese Servidor de su Sitio? En la duda no: con otro, se empieza de cero. */
export const isServidorOf = (
  { name, playerUrl }: Pick<Servidor, "name" | "playerUrl">,
  parcial: Parcial,
) => servidorKey(name) === servidorKey(parcial.servidor) && playerUrl === parcial.playerUrl;

interface ArchivoParcial {
  /** La carpeta de su Anime. */
  folder: string;
  name: string;
  number: number;
  /** Las que usan esa carpeta. */
  fichas: FichaRef[];
}

export type Parciales = ReturnType<typeof createParciales>;
export type ParcialDeArchivo = ReturnType<Parciales["of"]>;

/**
 * De qué video es cada archivo que quedó a medias. Es de la computadora, como el disco. Se recuerdan por su
 * archivo: las Fichas de un Anime comparten carpeta, y el mismo sirve para cualquiera de ellas.
 */
export function createParciales(file: string) {
  const schema = conEpisodiosDeF5(z.record(z.string(), parcialDeEpisodio));
  const saved = createJsonFile(file, schema, {});
  /** Los de esta vez que se abrió la app. */
  const fresh = new Set<string>();

  const save = (next: ReturnType<typeof saved.get>) => {
    try {
      saved.set(next);
    } catch (error) {
      // Sigue en memoria: como mucho, al reabrir la app empieza de cero.
      console.error("No se pudo guardar qué quedó a medias:", error);
    }
  };

  /**
   * Pasa a su archivo lo que se recordaba por su Episodio. Si lo recordaban varias Fichas, solo una dice la
   * verdad y no se sabe cuál: se olvida, y el archivo se empieza de cero.
   */
  function adopt(key: string, { number, fichas }: ArchivoParcial) {
    const known = saved.get();
    const old = fichas.filter((ficha) => keyOf({ ...ficha, number }) in known);
    if (old.length === 0) return;
    const next = { ...known };
    for (const ficha of old) {
      const episodio = keyOf({ ...ficha, number });
      if (old.length === 1) next[key] ??= { sitio: ficha.sitio, ...known[episodio] } as Parcial;
      delete next[episodio];
    }
    save(next);
  }

  return {
    /** El de ese archivo. */
    of(archivo: ArchivoParcial) {
      const key = `${archivo.folder}/${archivo.name}`;
      adopt(key, archivo);
      const find = (): Parcial | null => {
        const { sitio, ...found } = saved.get()[key] ?? {};
        return sitio ? ({ sitio, ...found } as Parcial) : null;
      };
      const set = (parcial: Parcial) => save({ ...saved.get(), [key]: parcial });

      return {
        find,
        set,

        /** Eso ya está en el disco. */
        setTramos(tramos: readonly Tramo[]) {
          const parcial = find();
          if (parcial) set({ ...parcial, tramos });
        },

        /** Se agotaron los intentos de una ronda. */
        exhaust() {
          const parcial = find();
          if (parcial) set({ ...parcial, isExhausted: true });
        },

        /** Si ya estaba a medias al abrir la app. */
        isFromBefore: () => !fresh.has(key),

        /** Se está escribiendo: si se corta, ya no será de otra vez que se abrió la app. */
        touch: () => void fresh.add(key),

        forget() {
          const { [key]: known, ...rest } = saved.get();
          if (known) save(rest);
        },
      };
    },
  };
}
