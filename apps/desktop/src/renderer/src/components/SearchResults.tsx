import {
  type FichaRef,
  fichaKey,
  type Seguimiento,
  type Sitio,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import { type RefObject, useEffect, useRef } from "react";
import {
  type AnimeEncontrado,
  type NoDisponible,
  noDisponible,
  type SitiosState,
} from "../../../shared/sitios.ts";
import { focusIfLost, useFocusOnRemoval } from "../focus.ts";
import { becauseNoDisponible } from "../messages.ts";
import type { AnimeSearch } from "../sitio.ts";
import { isSoloEnRespaldo, isSoloEnRespaldoSeguido, soloEnRespaldo } from "../solo-en-respaldo.ts";
import { PageTitle } from "./PageTitle.tsx";
import styles from "./SearchResults.module.css";
import { SitioNotice } from "./SitioNotice.tsx";
import { AnimeCard, AnimeCardSkeleton } from "./ui/AnimeCard.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Tag } from "./ui/Tag.tsx";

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

/** Los resultados de una búsqueda, en el lugar de "Estoy viendo". Son siempre de un solo Sitio. */
export function SearchResults(props: SearchResultsProps) {
  const { search, sitios, onBackToPrincipal, onSearchRespaldo, onClose } = props;
  const title = useRef<HTMLHeadingElement>(null);
  const { principal, respaldo } = search;
  return (
    <>
      <div className={styles.head}>
        <PageTitle ref={title}>Resultados de “{search.text}”</PageTitle>
        <Button variant="secondary" onClick={onClose}>
          Volver a Estoy viendo
        </Button>
      </div>
      {respaldo && !hasFailedAlone(respaldo) && (
        <DeRespaldo
          because={respaldo.isAutomatic ? noDisponible(sitios[sitioPrincipal.id]) : null}
          pageTitle={title}
          onBack={onBackToPrincipal}
        />
      )}
      <Content {...props} />
      {!respaldo && principal && principal.status !== "cancelled" && (
        <BuscarEnRespaldo
          hasResults={principal.status === "read" && principal.value.length > 0}
          onSearch={onSearchRespaldo}
        />
      )}
    </>
  );
}

/** Se buscó ahí sin que el Usuario lo pidiera, y no hay nada de lo que decir de dónde es. */
const hasFailedAlone = ({ isAutomatic, reading }: NonNullable<AnimeSearch["respaldo"]>) =>
  isAutomatic && reading !== null && reading.status !== "read";

/** Los dos piden la verificación. Primero la de AnimeAV1: al pasarla se busca ahí. */
const isWaitingPrincipal = ({ search: { respaldo }, sitios }: SearchResultsProps) =>
  respaldo?.isAutomatic === true &&
  respaldo.reading?.status === "verification" &&
  sitios[sitioPrincipal.id].isBlocked;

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

function Content(props: SearchResultsProps) {
  const { search, sitios, seguimientoOf, onRetry, onOpen } = props;
  const { text, principal, respaldo } = search;
  if (isWaitingPrincipal(props))
    return <SitioNotice sitio={sitioPrincipal} problem="verification" onRetry={onRetry} />;
  const sitio = respaldo ? sitioRespaldo : sitioPrincipal;
  const reading = respaldo ? respaldo.reading : principal;
  // Una búsqueda cancelada ya no se muestra: si llega aquí, es que otra ocupa su lugar.
  if (!reading || reading.status === "cancelled") {
    // La de AnimeAV1 no se espera: se sigue en jkanime.
    if (respaldo && sitios[sitio.id].isBlocked)
      return <SitioNotice sitio={sitio} problem="verification" onRetry={onRetry} />;
    return <LoadingResults sitio={sitio} />;
  }
  if (reading.status !== "read")
    return <SitioNotice sitio={sitio} problem={reading.status} onRetry={onRetry} />;
  if (reading.value.length === 0) {
    return (
      <Notice>
        {sitio.name} no tiene ningún Anime con “{text}”. Prueba con menos palabras
        {!respaldo && `, o búscalo en ${sitioRespaldo.name}`}.
      </Notice>
    );
  }
  const animes = reading.value.map((anime) => ({
    ...anime,
    isSoloEnRespaldo: isSoloEnRespaldoSeguido(
      seguimientoOf(anime),
      isSoloEnRespaldo(anime, principal),
    ),
  }));
  return <Results animes={animes} seguimientoOf={seguimientoOf} onOpen={onOpen} />;
}

const skeletons = Array.from({ length: 8 }, (_, index) => index);

function LoadingResults({ sitio }: { sitio: Sitio }) {
  return (
    <div className={styles.results} aria-busy="true">
      <p role="status" className="visually-hidden">
        Buscando en {sitio.name}
      </p>
      {skeletons.map((index) => (
        <AnimeCardSkeleton key={index} layout="cover" />
      ))}
    </div>
  );
}

interface ResultsProps extends Pick<SearchResultsProps, "seguimientoOf" | "onOpen"> {
  animes: Resultado[];
}

function Results({ animes, seguimientoOf, onOpen }: ResultsProps) {
  return (
    <>
      <p role="status" className="visually-hidden">
        {animes.length === 1 ? "1 Anime encontrado" : `${animes.length} Animes encontrados`}
      </p>
      <ul className={styles.results} aria-label="Resultados">
        {animes.map((anime) => (
          <li key={fichaKey(anime)}>
            <AnimeCard
              layout="cover"
              title={anime.title}
              imageUrl={anime.imageUrl}
              detail={seguimientoOf(anime) && "Estoy viendo"}
              onOpen={() => onOpen(anime)}
            >
              {anime.isSoloEnRespaldo && (
                <>
                  {" "}
                  <Tag onImage>{soloEnRespaldo}</Tag>
                </>
              )}
            </AnimeCard>
          </li>
        ))}
      </ul>
    </>
  );
}
