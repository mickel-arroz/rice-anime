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
import { type AnimeSearch, type Busqueda, busquedaFor } from "../busqueda.ts";
import { etiquetasDe, tipoNames } from "../etiquetas.ts";
import { countActivos, type FiltroBusqueda, pasaFiltro, sinFiltro } from "../filtro-busqueda.ts";
import { focusIfLost, useFocusOnRemoval } from "../focus.ts";
import { becauseNoDisponible } from "../messages.ts";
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

interface ContentProps extends SearchResultsProps, Omit<ResultsProps, "animes"> {
  contenido: Busqueda["contenido"];
}

function Content({ contenido, search, onRetry, ...props }: ContentProps) {
  const { seguimientoOf, onOpen, filtro, pageTitle, onQuitarFiltros } = props;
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
  return <Results {...{ animes, filtro, seguimientoOf, pageTitle, onQuitarFiltros, onOpen }} />;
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

interface ResultsProps extends Pick<SearchResultsProps, "seguimientoOf" | "onOpen"> {
  animes: Resultado[];
  filtro: FiltroBusqueda;
  /** Recibe el foco si se va la última card, o el botón que quita los filtros. */
  pageTitle: RefObject<HTMLHeadingElement | null>;
  onQuitarFiltros: () => void;
}

/** Los que pasan el filtro, en el orden del Sitio. */
function Results(props: ResultsProps) {
  const { animes, filtro, seguimientoOf, pageTitle, onQuitarFiltros, onOpen } = props;
  const list = useRef<HTMLUListElement>(null);
  const shown = animes.filter((anime) =>
    pasaFiltro(filtro, anime, seguimientoOf(anime) !== undefined),
  );
  // Al dejar de seguir uno en su Detalle, el filtro puede quitar la card que lo abrió.
  const cardRef = useRowFocus(list, shown.map(fichaKey), pageTitle);
  return (
    <>
      <p role="status" className="visually-hidden">
        {countText(shown.length, animes.length, countActivos(filtro) > 0)}
      </p>
      {shown.length === 0 ? (
        <NingunoPasa pageTitle={pageTitle} onQuitarFiltros={onQuitarFiltros} />
      ) : (
        <ul ref={list} className={styles.results} aria-label="Resultados">
          {shown.map((anime) => (
            <li key={fichaKey(anime)} ref={cardRef}>
              <ListAnimeCard
                title={anime.title}
                imageUrl={anime.imageUrl}
                kind={anime.tipo ? tipoNames[anime.tipo] : undefined}
                tags={[
                  ...(seguimientoOf(anime) ? [{ text: "Estoy viendo" }] : []),
                  ...etiquetasDe({ isSoloEnRespaldo: anime.isSoloEnRespaldo }),
                ]}
                onOpen={() => onOpen(anime)}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function countText(shown: number, total: number, isFiltered: boolean) {
  const found = total === 1 ? "1 Anime encontrado" : `${total} Animes encontrados`;
  return isFiltered ? `Con el filtro, ${shown} de ${found}` : found;
}

/** Hay resultados, pero el filtro no deja ninguno a la vista. */
function NingunoPasa({
  pageTitle,
  onQuitarFiltros,
}: Pick<ResultsProps, "pageTitle" | "onQuitarFiltros">) {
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
        Ningún resultado es así. Quita los filtros para verlos todos.
      </Empty>
    </div>
  );
}
