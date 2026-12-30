import {
  type FichaRef,
  fichaKey,
  type Seguimiento,
  type Sitio,
  type VistoEnIndice,
} from "@rice-anime/shared";
import { type RefObject, useRef, useState } from "react";
import type { AnimeEncontrado } from "../../../shared/sitios.ts";
import {
  type AnimeSearch,
  type Busqueda,
  busquedaFor,
  type Donde,
  type Siguiente,
} from "../busqueda.ts";
import { etiquetasDe, tipoNames } from "../etiquetas.ts";
import {
  countOfFiltrosDeBusqueda,
  type FiltrosDeBusqueda,
  pasaFiltrosDeBusqueda,
  sinFiltrosDeBusqueda,
} from "../filtros-de-busqueda.ts";
import { useFocusAfter } from "../focus.ts";
import { siguienteProblems } from "../messages.ts";
import { isSoloEnRespaldo, isSoloEnRespaldoSeguido } from "../solo-en-respaldo.ts";
import { NingunoPasa } from "./Filtrar.tsx";
import { FiltrarBusqueda } from "./FiltrarBusqueda.tsx";
import { MarcaDeVisto } from "./MarcaDeVisto.tsx";
import { RecorridoDeSitios } from "./RecorridoDeSitios.tsx";
import styles from "./SearchResults.module.css";
import { SitioNotice } from "./SitioNotice.tsx";
import { Button } from "./ui/Button.tsx";
import { ListAnimeCard, ListAnimeCardSkeleton } from "./ui/ListAnimeCard.tsx";
import { Notice } from "./ui/Notice.tsx";
import { useRowFocus } from "./ui/useRowFocus.ts";
import { ViewHead } from "./ViewHead.tsx";

/** Un resultado, y si se sabe que solo está en su Sitio. */
type Resultado = AnimeEncontrado & { isSoloEnRespaldo: boolean };

interface SearchResultsProps {
  search: AnimeSearch;
  donde: Donde;
  /** El del Anime, lo siga por la Ficha que lo siga. */
  seguimientoOf: (ficha: FichaRef) => Seguimiento | undefined;
  /** El del Anime, tenga las Fichas que tenga. */
  vistoOf: (ficha: FichaRef) => VistoEnIndice | undefined;
  onRetry: () => void;
  onLoadMore: () => void;
  /** Sigue por los Sitios que faltan. */
  onSearchOtros: () => void;
  /** Vuelve a uno ya visto. */
  onViewSitio: (sitio: Sitio) => void;
  onOpen: (anime: Resultado) => void;
  onClose: () => void;
}

/**
 * Los resultados de una búsqueda, en el lugar de "Estoy viendo". Son siempre de un solo Sitio. Los filtros duran
 * lo que esa búsqueda: otra lleva otra `key`.
 */
export function SearchResults(props: SearchResultsProps) {
  const { search, donde, onClose } = props;
  const title = useRef<HTMLHeadingElement>(null);
  const [filtros, setFiltros] = useState(sinFiltrosDeBusqueda);
  const busqueda = busquedaFor(search, donde);
  const { contenido } = busqueda;
  const hasResults = contenido.name === "results" && contenido.animes.length > 0;
  return (
    <>
      <ViewHead title={`Resultados de “${search.text}”`} titleRef={title} onClose={onClose}>
        {hasResults && <FiltrarBusqueda filtros={filtros} onChange={setFiltros} />}
      </ViewHead>
      <RecorridoDeSitios
        busqueda={busqueda}
        onView={props.onViewSitio}
        onSearchOtros={props.onSearchOtros}
      />
      <Content
        {...props}
        busqueda={busqueda}
        filtros={filtros}
        pageTitle={title}
        onQuitarFiltros={() => setFiltros(sinFiltrosDeBusqueda)}
      />
    </>
  );
}

interface ContentProps
  extends SearchResultsProps,
    Omit<ResultsProps, "animes" | "sitio" | "siguiente"> {
  busqueda: Busqueda;
}

function Content({ busqueda, search, donde, onRetry, ...props }: ContentProps) {
  const { seguimientoOf } = props;
  const { contenido, isEnNinguno } = busqueda;
  const { sitio } = contenido;
  if (contenido.name === "loading") return <LoadingResults />;
  if (contenido.name === "problem")
    return <SitioNotice sitio={sitio} problem={contenido.problem} onRetry={onRetry} />;
  if (contenido.animes.length === 0) {
    const isEnVarios = isEnNinguno && busqueda.pasos.length > 1;
    return (
      <Notice>
        {isEnVarios ? "Ningún sitio tiene un Anime" : `${sitio.name} no tiene ningún Anime`} con “
        {search.text}”. Prueba con menos palabras.
      </Notice>
    );
  }
  const animes = contenido.animes.map((anime) => ({
    ...anime,
    isSoloEnRespaldo: isSoloEnRespaldoSeguido(
      seguimientoOf(anime),
      isSoloEnRespaldo(anime, search.lecturas, donde.activos),
    ),
  }));
  // Cada Sitio empieza su lista: lo que se cargó de más en uno no cuenta en el otro.
  return (
    <Results key={sitio.id} {...props} {...{ sitio, animes }} siguiente={contenido.siguiente} />
  );
}

const skeletons = Array.from({ length: 8 }, (_, index) => index);

function LoadingResults() {
  return (
    <div className={styles.results} aria-busy="true">
      {skeletons.map((index) => (
        <ListAnimeCardSkeleton key={index} />
      ))}
    </div>
  );
}

interface ResultsProps
  extends Pick<SearchResultsProps, "seguimientoOf" | "vistoOf" | "onLoadMore" | "onOpen"> {
  sitio: Sitio;
  /** Los de todas las páginas que ya cargaron. */
  animes: Resultado[];
  siguiente: Siguiente;
  filtros: FiltrosDeBusqueda;
  /** Recibe el foco si se va la última card, o el botón que quita los filtros. */
  pageTitle: RefObject<HTMLHeadingElement | null>;
  onQuitarFiltros: () => void;
}

/** Quedan páginas por cargar, o las últimas no se pudieron leer. */
const canHaveMore = (siguiente: Siguiente) => siguiente !== "none" && siguiente !== "unknown";

/** Los que pasan el filtro, en el orden del Sitio, y cómo cargar más. */
function Results(props: ResultsProps) {
  const { sitio, animes, siguiente, filtros, seguimientoOf, pageTitle, onQuitarFiltros } = props;
  const list = useRef<HTMLUListElement>(null);
  const isFiltered = countOfFiltrosDeBusqueda(filtros) > 0;
  const isShown = (anime: Resultado) =>
    pasaFiltrosDeBusqueda(filtros, anime, seguimientoOf(anime) !== undefined);
  const shown = animes.filter(isShown);
  /** Cuántos había al pedir la última página: detrás van los que trajo. */
  const [countBefore, setCountBefore] = useState(animes.length);
  const firstNew = animes.slice(countBefore).find(isShown);
  /** Con la última página se va "Cargar más". Si tenía el foco, pasa a lo primero que llegó. */
  const arrived = useRef<HTMLButtonElement>(null);
  const end = useRef<HTMLParagraphElement>(null);
  useFocusAfter(siguiente === "loading", firstNew ? arrived : end, true);
  // Al dejar de seguir uno en su Detalle, el filtro puede quitar la card que lo abrió.
  const cardRef = useRowFocus(list, shown.map(fichaKey), pageTitle);
  const markOf = (anime: Resultado) => {
    const visto = props.vistoOf(anime);
    return visto && <MarcaDeVisto {...visto} />;
  };
  return (
    <>
      <p role="status" className="visually-hidden">
        {siguiente === "loading"
          ? `Cargando más resultados de ${sitio.name}`
          : resultsText(shown.length, animes.length, isFiltered, canHaveMore(siguiente))}
      </p>
      {shown.length === 0 ? (
        <NingunoPasa title="Ninguno pasa el filtro" onClear={onQuitarFiltros} next={pageTitle}>
          {canHaveMore(siguiente)
            ? `De los ${animes.length} que cargaron, ninguno es así. Puedes cargar más o quitar los filtros.`
            : "Ningún resultado es así. Quita los filtros para verlos todos."}
        </NingunoPasa>
      ) : (
        <ul ref={list} className={styles.results} aria-label="Resultados">
          {shown.map((anime) => (
            <li key={fichaKey(anime)} ref={cardRef}>
              <ListAnimeCard
                ref={anime === firstNew ? arrived : undefined}
                title={anime.title}
                imageUrl={anime.imageUrl}
                kind={anime.tipo ? tipoNames[anime.tipo] : undefined}
                description={anime.description}
                tags={[
                  ...(seguimientoOf(anime) ? [{ text: "Estoy viendo" }] : []),
                  ...etiquetasDe({ sitio: anime.sitio, isSoloEnRespaldo: anime.isSoloEnRespaldo }),
                ]}
                mark={markOf(anime)}
                onOpen={() => props.onOpen(anime)}
              />
            </li>
          ))}
        </ul>
      )}
      <CargarMas
        {...{ sitio, siguiente, end }}
        loaded={isFiltered ? animes.length : null}
        onLoadMore={() => {
          setCountBefore(animes.length);
          props.onLoadMore();
        }}
      />
    </>
  );
}

function resultsText(shown: number, total: number, isFiltered: boolean, hasMore: boolean) {
  const found = total === 1 ? "1 Anime encontrado" : `${total} Animes encontrados`;
  if (!isFiltered) return hasMore ? `${found}, y hay más` : found;
  return `Con el filtro, ${shown} de ${found}${hasMore ? ". Puede haber más" : ""}`;
}

interface CargarMasProps extends Pick<ResultsProps, "sitio" | "siguiente" | "onLoadMore"> {
  /** Cuántos mira el filtro, si hay alguno puesto. */
  loaded: number | null;
  /** Lo que dice que no hay más, para llevarle el foco. */
  end: RefObject<HTMLParagraphElement | null>;
}

/** El pie de los resultados. Solo se lee otra página si el Usuario lo pide. */
function CargarMas({ sitio, siguiente, loaded, end, onLoadMore }: CargarMasProps) {
  if (siguiente === "unknown") return null;
  if (siguiente === "none") {
    return (
      <p ref={end} tabIndex={-1} className={styles.more}>
        No hay más resultados.
      </p>
    );
  }
  const isLoading = siguiente === "loading";
  const problem = isLoading || siguiente === "ready" ? null : siguiente;
  return (
    <div className={styles.more}>
      <Button variant="secondary" disabled={isLoading} onClick={onLoadMore}>
        {isLoading && <span className={styles.spinner} aria-hidden="true" />}
        {isLoading ? "Cargando" : problem ? "Reintentar" : "Cargar más"}
      </Button>
      {problem && (
        <p role="alert" className={styles.problem}>
          {siguienteProblems(sitio.name)[problem]}
        </p>
      )}
      {loaded !== null && <p>El filtro mira los {loaded} que ya cargaron. Puede haber más.</p>}
    </div>
  );
}
