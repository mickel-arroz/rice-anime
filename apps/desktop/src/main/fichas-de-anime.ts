import {
  type FichaElegida,
  type FichaRef,
  type FichasDeAnime,
  fichaDeAnimePath,
  fichaElegida,
  fichaKey,
  fichaRef,
  fichasDeAnimePath,
  fichasDeAnime as fichasDeAnimeSchema,
  type SitioId,
  sitioId,
} from "@rice-anime/shared";
import { json, readJson } from "./api-client.ts";
import type { AnimeConocido } from "./descargas/animes.ts";
import type { Session } from "./session.ts";

interface FichasDeAnimeOptions extends Pick<Session, "request"> {
  /** Se asegura de que la Ficha esté en el Catálogo. Rechaza si no se pudo. */
  ensureSaved(ficha: FichaRef): Promise<void>;
  /** La API dijo qué Fichas forman un Anime. */
  onRead(anime: AnimeConocido): void;
  /** El Usuario corrigió el Anime de esa Ficha, que sigue siendo suya. Termina cuando lo demás está al día. */
  onSaved(ficha: FichaRef): Promise<void>;
  /** No se pudo guardar una corrección. */
  onFailure(): void;
}

const refsOf = ({ sitios }: FichasDeAnime): FichaRef[] =>
  sitios.flatMap(({ sitio, ficha }) => (ficha ? [{ sitio, slug: ficha.slug }] : []));

/** Las Fichas de cada Anime, como las ve un Usuario, y lo que corrige a mano. */
export function createFichasDeAnime(options: FichasDeAnimeOptions) {
  const { request, ensureSaved, onRead, onSaved, onFailure } = options;

  async function read(response: Response) {
    const found = await readJson(response, fichasDeAnimeSchema);
    const { sitios, anteriores } = found;
    const fichas = refsOf(found);
    const title = sitios.find(({ ficha }) => ficha)?.ficha?.title;
    if (title !== undefined) onRead({ fichas, title, anteriores });
    return found;
  }

  return {
    /** `null` si no se pudieron pedir a la API. */
    async get(wanted: FichaRef): Promise<FichasDeAnime | null> {
      const ficha = fichaRef.parse(wanted);
      try {
        await ensureSaved(ficha);
        return await read(await request(fichasDeAnimePath(ficha)));
      } catch (error) {
        console.error(`No se pudieron cargar las Fichas de ${fichaKey(ficha)}:`, error);
        return null;
      }
    },

    /**
     * Dice cuál es la Ficha de un Anime en un Sitio, o que no hay ninguna. Devuelve cómo queda, o `null` si
     * no se pudo guardar.
     */
    async choose(
      wanted: FichaRef,
      sitio: SitioId,
      elegida: FichaElegida,
    ): Promise<FichasDeAnime | null> {
      // Llega por IPC: el tipo no garantiza el valor.
      const ficha = fichaRef.parse(wanted);
      const otro = sitioId.parse(sitio);
      const body = fichaElegida.parse(elegida);
      try {
        await ensureSaved(ficha);
        if (body.slug !== null) await ensureSaved({ sitio: otro, slug: body.slug });
        const response = await request(fichaDeAnimePath(ficha, otro), json("PUT", body));
        const saved = await read(response);
        const [siguiente] = refsOf(saved);
        await onSaved(siguiente ?? ficha);
        return saved;
      } catch (error) {
        console.error(`No se pudo cambiar la Ficha de ${fichaKey(ficha)} en ${otro}:`, error);
        onFailure();
        return null;
      }
    },
  };
}
