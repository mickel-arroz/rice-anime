import type { Sitio } from "@rice-anime/shared";
import { useEffect, useEffectEvent, useState } from "react";
import { isComoCaido, noDisponible } from "../../shared/sitios.ts";
import { type AnimeSearch, createBuscador, type Donde } from "./busqueda.ts";

/** La búsqueda que se muestra, o `null` si no hay ninguna, y lo que se puede hacer con ella. */
export function useAnimeSearch(donde: Donde) {
  const [search, setSearch] = useState<AnimeSearch | null>(null);
  const [buscador] = useState(() => createBuscador(window.riceAnime, setSearch));

  useEffect(() => () => void buscador.close(), [buscador]);

  const sitiosChanged = useEffectEvent(() => {
    if (search) buscador.sitiosChanged(search, donde);
  });
  /** Los que hay, y cuáles se pueden usar ahora. */
  const estado = donde.activos
    .map((sitio) => `${sitio.id} ${isComoCaido(sitio, noDisponible(donde.sitios[sitio.id]))}`)
    .join();
  const shown = search && (search.buscando ?? search.viendo);
  /** También si pasa a uno que se apagó mientras buscaba en otro. */
  const isApagado = shown !== null && !donde.activos.some(({ id }) => id === shown);
  // biome-ignore lint/correctness/useExhaustiveDependencies: son lo que cambia, y ya lo mira `sitiosChanged`.
  useEffect(() => {
    sitiosChanged();
  }, [estado, isApagado]);

  return {
    search,
    /** Busca en el primer Sitio. Si está caído, sigue solo en el siguiente. */
    start: (text: string) => buscador.start(text, donde),
    searchOtros: (search: AnimeSearch) => buscador.searchOtros(search, donde),
    viewSitio: (search: AnimeSearch, sitio: Sitio) => buscador.view(search, sitio, donde),
    loadMore: (search: AnimeSearch) => buscador.loadMore(search, donde),
    retry: (search: AnimeSearch) => buscador.retry(search, donde),
    close: buscador.close,
  };
}
