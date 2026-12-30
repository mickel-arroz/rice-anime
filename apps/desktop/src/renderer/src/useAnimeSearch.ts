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
  /** Los que se pueden usar ahora. */
  const disponibles = donde.activos
    .filter((sitio) => !isComoCaido(sitio, noDisponible(donde.sitios[sitio.id])))
    .map(({ id }) => id)
    .join();
  // Que no quede ninguno también es un cambio, pero entonces no hay dónde buscar.
  useEffect(() => {
    if (disponibles) sitiosChanged();
  }, [disponibles]);

  return {
    search,
    /** Busca en el primer Sitio. Si está caído, sigue solo en el siguiente. */
    start: (text: string) => buscador.start(text, donde),
    searchOtros: (search: AnimeSearch) => buscador.searchOtros(search, donde),
    viewSitio: (search: AnimeSearch, sitio: Sitio) => buscador.view(search, sitio, donde),
    loadMore: buscador.loadMore,
    retry: (search: AnimeSearch) => buscador.retry(search, donde),
    close: buscador.close,
  };
}
