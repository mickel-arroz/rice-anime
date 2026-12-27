import {
  type FichaRef,
  fichaKey,
  type Seguimiento,
  type Sitio,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { AnimeEncontrado, NoDisponible, SitiosState } from "../../../shared/sitios.ts";
import { type AnimeSearch, type Busqueda, busquedaFor, type Siguiente } from "../busqueda.ts";
import { etiquetasDe, tipoNames } from "../etiquetas.ts";
import { countActivos, type FiltroBusqueda, pasaFiltro, sinFiltro } from "../filtro-busqueda.ts";
import { focusIfLost, useFocusAfter, useFocusOnRemoval } from "../focus.ts";
import { becauseNoDisponible, siguienteProblems } from "../messages.ts";
import { isSoloEnRespaldo, isSoloEnRespaldoSeguido } from "../solo-en-respaldo.ts";
import { Empty } from "./Empty.tsx";
import { FiltrarBusqueda } from "./FiltrarBusqueda.tsx";
import { PageTitle } from "./PageTitle.tsx";
import styles from "./SearchResults.module.css";
import { SitioNotice } from "./SitioNotice.tsx";
import { Button } from "./ui/Button.tsx";
import { ListAnimeCard, ListAnimeCardSkeleton } from "./ui/ListAnimeCard.tsx";
import { Notice } from "./ui/Notice.tsx";
import { useRowFocus } from "./ui/useRowFocus.ts";

/** Un resultado, y si se sabe que solo está en jkanime. */
type Resultado = AnimeEncontrado & { isSoloEnRespaldo: boolean };

interface SearchResultsProps {
  search: AnimeSearch;
  sitios: SitiosState;
  /** El del Anime, lo siga por la Ficha que lo siga. */
  seguimientoOf: (ficha: FichaRef) => Seguimiento | undefined;
  onRetry: () => void;
  onLoadMore: () => void;
  onSearchRespaldo: () => void;
  onBackToPrincipal: () => void;
  onOpen: (anime: Resultado) => void;
  onClose: () => void;
}

/**
 * Los resultados de una búsqueda, en el lugar de "Estoy viendo". Son siempre de un solo Sitio. Los filtros duran
 * lo que esa búsqueda: otra lleva otra `key`.
 */
export function SearchResults(props: SearchResultsProps) {
  const { search, sitios, onBackToPrincipal, onSearchRespaldo, onClose } = props;
  const title = useRef<HTMLHeadingElement>(null);
  const [filtro, setFiltro] = useState(sinFiltro);
  const { origen, contenido, ofreceRespaldo } = busquedaFor(search, sitios);
  const hasResults = contenido.name === "results" && contenido.animes.length > 0;
  return (
    <>
      <div className={styles.head}>
        <PageTitle ref={title}>Resultados de “{search.text}”</PageTitle>
        <div className={styles.actions}>
          {hasResults && <FiltrarBusqueda filtro={filtro} onChange={setFiltro} />}
          <Button variant="secondary" onClick={onClose}>
            Volver a Estoy viendo
          </Button>
        </div>
      </div>
      {origen && <DeRespaldo {...origen} pageTitle={title} onBack={onBackToPrincipal} />}
      <Content
        {...props}
        contenido={contenido}
        filtro={filtro}
        pageTitle={title}
        onQuitarFiltros={() => setFiltro(sinFiltro)}
      />
      {ofreceRespaldo && <BuscarEnRespaldo hasResults={hasResults} onSearch={onSearchRespaldo} />}
    </>
  );
}

interface DeRespaldoProps {
  /** Por qué no pueden ser de AnimeAV1. `null` si se puede volver a los suyos. */
  because: NoDisponible | null;
  /** Recibe el foco al volver a los de AnimeAV1. */
  pageTitle: RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
}

/** De qué Sitio son, cuando no son del principal. Recibe el foco del botón que los pidió. */
function DeRespaldo({ because, pageTitle, onBack }: DeRespaldoProps) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => focusIfLost(text), []);
  useFocusOnRemoval(text, pageTitle);
  return (
    <p ref={text} tabIndex={-1} className={styles.origin}>
      {because ? (
        `Son de ${sitioRespaldo.name}, ${becauseNoDisponible[because]}.`
      ) : (
        <>
          Son de {sitioRespaldo.name}.{" "}
          <Button variant="link" onClick={onBack}>
            Volver a los de {sitioPrincipal.name}
          </Button>
        </>
      )}
    </p>
  );
}

/** Ofrece buscar en jkanime. Solo se visita si el Usuario lo pide. */
function BuscarEnRespaldo({ hasResults, onSearch }: { hasResults: boolean; onSearch: () => void }) {
  return (
    <section className={styles.respaldo} aria-labelledby="buscar-en-respaldo">
      <div>
        <h2 id="buscar-en-respaldo">
          {hasResults ? "¿No es ninguno de estos?" : `Puede que esté en ${sitioRespaldo.name}`}
        </h2>
        <p>
          {sitioRespaldo.name} tiene Animes que {sitioPrincipal.name} no tiene. Puede pedirte una
          verificación.
        </p>
      </div>
      <Button variant="outline" onClick={onSearch}>
        Buscar en {sitioRespaldo.name}
      </Button>
    </section>
  );
}

interface ContentProps
  extends SearchResultsProps,
    Omit<ResultsProps, "animes" | "sitio" | "siguiente"> {
  contenido: Busqueda["contenido"];
}

function Content({ contenido, search, onRetry, ...props }: ContentProps) {
  const { seguimientoOf } = props;
  const { sitio } = contenido;
  if (contenido.name === "loading") return <LoadingResults sitio={sitio} />;
  if (contenido.name === "problem")
    return <SitioNotice sitio={sitio} problem={contenido.problem} onRetry={onRetry} />;
  if (contenido.animes.length === 0) {
    return (
      <Notice>
        {sitio.name} no tiene ningún Anime con “{search.text}”. Prueba con menos palabras
        {sitio === sitioPrincipal && `, o búscalo en ${sitioRespaldo.name}`}.
      </Notice>
    );
  }
  const animes = contenido.animes.map((anime) => ({
    ...anime,
    isSoloEnRespaldo: isSoloEnRespaldoSeguido(
      seguimientoOf(anime),
      isSoloEnRespaldo(anime, search.principal),
    ),
  }));
  return <Results {...props} {...{ sitio, animes }} siguiente={contenido.siguiente} />;
}

const skeletons = Array.from({ length: 8 }, (_, index) => index);

function LoadingResults({ sitio }: { sitio: Sitio }) {
  return (
    <div className={styles.results} aria-busy="true">
      <p role="status" className="visually-hidden">
        Buscando en {sitio.name}
      </p>
      {skeletons.map((index) => (
        <ListAnimeCardSkeleton key={index} />
      ))}
    </div>
  );
}

interface ResultsProps extends Pick<SearchResultsProps, "seguimientoOf" | "onLoadMore" | "onOpen"> {
  sitio: Sitio;
  /** Los de todas las páginas que ya cargaron. */
  animes: Resultado[];
  siguiente: Siguiente;
  filtro: FiltroBusqueda;
  /** Recibe el foco si se va la última card, o el botón que quita los filtros. */
  pageTitle: RefObject<HTMLHeadingElement | null>;
  onQuitarFiltros: () => void;
}

/** Quedan páginas por cargar, o las últimas no se pudieron leer. */
const canHaveMore = (siguiente: Siguiente) => siguiente !== "none" && siguiente !== "unknown";

/** Los que pasan el filtro, en el orden del Sitio, y cómo cargar más. */
function Results(props: ResultsProps) {
  const { sitio, animes, siguiente, filtro, seguimientoOf, pageTitle, onQuitarFiltros } = props;
  const list = useRef<HTMLUListElement>(null);
  const isFiltered = countActivos(filtro) > 0;
  const isShown = (anime: Resultado) =>
    pasaFiltro(filtro, anime, seguimientoOf(anime) !== undefined);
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
  return (
    <>
      <p role="status" className="visually-hidden">
        {siguiente === "loading"
          ? `Cargando más resultados de ${sitio.name}`
          : countText(shown.length, animes.length, isFiltered, canHaveMore(siguiente))}
      </p>
      {shown.length === 0 ? (
        <NingunoPasa
          loaded={canHaveMore(siguiente) ? animes.length : null}
          pageTitle={pageTitle}
          onQuitarFiltros={onQuitarFiltros}
        />
      ) : (
        <ul ref={list} className={styles.results} aria-label="Resultados">
          {shown.map((anime) => (
            <li key={fichaKey(anime)} ref={cardRef}>
              <ListAnimeCard
                ref={anime === firstNew ? arrived : undefined}
                title={anime.title}
                imageUrl={anime.imageUrl}
                kind={anime.tipo ? tipoNames[anime.tipo] : undefined}
                tags={[
                  ...(seguimientoOf(anime) ? [{ text: "Estoy viendo" }] : []),
                  ...etiquetasDe({ isSoloEnRespaldo: anime.isSoloEnRespaldo }),
                ]}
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

function countText(shown: number, total: number, isFiltered: boolean, hasMore: boolean) {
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

interface NingunoPasaProps extends Pick<ResultsProps, "pageTitle" | "onQuitarFiltros"> {
  /** Cuántos cargaron, si puede haber más. */
  loaded: number | null;
}

/** Hay resultados, pero el filtro no deja ninguno a la vista. */
function NingunoPasa({ loaded, pageTitle, onQuitarFiltros }: NingunoPasaProps) {
  const place = useRef<HTMLDivElement>(null);
  useFocusOnRemoval(place, pageTitle);
  return (
    <div ref={place}>
      <Empty
        title="Ninguno pasa el filtro"
        action={
          <Button variant="secondary" onClick={onQuitarFiltros}>
            Quitar filtros
          </Button>
        }
      >
        {loaded === null
          ? "Ningún resultado es así. Quita los filtros para verlos todos."
          : `De los ${loaded} que cargaron, ninguno es así. Puedes cargar más o quitar los filtros.`}
      </Empty>
    </div>
  );
}
