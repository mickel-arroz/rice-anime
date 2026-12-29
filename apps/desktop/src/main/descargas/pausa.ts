import { type AnimeEnCola, fichaRef } from "@rice-anime/shared";
import { z } from "zod";
import type { EpisodioRef } from "../../shared/descargas.ts";
import { createJsonFile } from "../json-file.ts";
import { filterEpisodios, withoutEpisodios } from "./cola.ts";

const episodios = z.array(z.object({ ...fichaRef.shape, number: z.number() }));
const schema = z.object({
  /** Toda la Cola, también lo que llegue después. */
  todo: z.boolean(),
  /** Los que se pausaron de uno en uno. */
  pausados: episodios,
  /** Los de "Descargar ahora", del último que se pidió al primero. Bajan aunque todo esté en pausa. */
  primeros: episodios,
});
type Pausa = z.infer<typeof schema>;

const noPausa: Pausa = { todo: false, pausados: [], primeros: [] };

interface PausaOptions {
  /** Es de este Usuario en este Dispositivo: la API no lo sabe. */
  file: string;
  /** El mismo Episodio, desde cualquier Ficha de su Anime. */
  keyOf(episodio: EpisodioRef): string;
}

/** Lo que el Usuario decidió de la Cola: qué está en pausa, y qué va primero. Dura aunque se cierre la app. */
export function createPausa({ file, keyOf }: PausaOptions) {
  const saved = createJsonFile<Pausa>(file, schema, noPausa);

  const save = (next: Pausa) => {
    try {
      saved.set(next);
    } catch (error) {
      // Vale hasta que se cierre la app.
      console.error("No se pudo guardar qué está en pausa:", error);
    }
  };
  const isIn = (all: EpisodioRef[], episodio: EpisodioRef) => {
    const key = keyOf(episodio);
    return all.some((one) => keyOf(one) === key);
  };
  const without = (all: EpisodioRef[], episodio: EpisodioRef) => {
    const key = keyOf(episodio);
    return all.filter((one) => keyOf(one) !== key);
  };
  const refOf = ({ sitio, slug, number }: EpisodioRef): EpisodioRef => ({ sitio, slug, number });
  const isPrimero = (episodio: EpisodioRef) => isIn(saved.get().primeros, episodio);

  /** Se queda solo con los que cumplen `isWanted`. */
  function keepOnly(isWanted: (episodio: EpisodioRef) => boolean) {
    const { todo, pausados, primeros } = saved.get();
    const next = {
      todo,
      pausados: pausados.filter(isWanted),
      primeros: primeros.filter(isWanted),
    };
    const isSame =
      next.pausados.length === pausados.length && next.primeros.length === primeros.length;
    if (!isSame) save(next);
  }

  return {
    isTodo: () => saved.get().todo,
    isPrimero,
    isPausado(episodio: EpisodioRef) {
      const { todo, pausados } = saved.get();
      return isIn(pausados, episodio) || (todo && !isPrimero(episodio));
    },

    /** Al pausar o reanudar todo se olvida lo que se decidió de cada uno. */
    setTodo: (todo: boolean) => save({ ...noPausa, todo }),

    set(episodio: EpisodioRef, isPaused: boolean) {
      const { todo, pausados, primeros } = saved.get();
      const others = without(pausados, episodio);
      save({
        todo,
        pausados: isPaused ? [...others, refOf(episodio)] : others,
        primeros: isPaused ? without(primeros, episodio) : primeros,
      });
    },

    /** Va antes que todos los demás, y deja de estar en pausa. */
    setPrimero(episodio: EpisodioRef) {
      const { todo, pausados, primeros } = saved.get();
      save({
        todo,
        pausados: without(pausados, episodio),
        primeros: [refOf(episodio), ...without(primeros, episodio)],
      });
    },

    keepOnly,
    /** Ya terminó. Si vuelve a la Cola, es como otro cualquiera. */
    forget(episodio: EpisodioRef) {
      const key = keyOf(episodio);
      keepOnly((one) => keyOf(one) !== key);
    },

    /** La Cola con los primeros delante, y los demás en su orden. */
    sort(cola: AnimeEnCola[]): AnimeEnCola[] {
      const { primeros } = saved.get();
      if (primeros.length === 0) return cola;
      const delante = primeros.flatMap((primero) => {
        const key = keyOf(primero);
        return filterEpisodios(cola, (one) => keyOf(one) === key);
      });
      return [...delante, ...withoutEpisodios(cola, isPrimero)];
    },
  };
}
