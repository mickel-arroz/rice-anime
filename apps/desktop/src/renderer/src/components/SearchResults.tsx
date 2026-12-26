import type { AnimeEncontrado } from "../../../shared/jkanime.ts";
import type { AnimeSearch } from "../jkanime.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import { Button } from "./Button.tsx";
import { JkanimeNotice } from "./JkanimeNotice.tsx";
import { Notice } from "./Notice.tsx";
import { PageTitle } from "./PageTitle.tsx";
import styles from "./SearchResults.module.css";
import { Skeleton } from "./Skeleton.tsx";

interface SearchResultsProps {
  search: AnimeSearch;
  needsVerification: boolean;
  isFollowed: (slug: string) => boolean;
  onRetry: () => void;
  onOpen: (anime: AnimeEncontrado) => void;
  onClose: () => void;
}

/** Los resultados de una búsqueda, en el lugar de "Estoy viendo". */
export function SearchResults(props: SearchResultsProps) {
  return (
    <>
      <div className={styles.head}>
        <PageTitle>Resultados de “{props.search.text}”</PageTitle>
        <Button variant="secondary" onClick={props.onClose}>
          Volver a Estoy viendo
        </Button>
      </div>
      <Content {...props} />
    </>
  );
}

function Content(props: SearchResultsProps) {
  const { search, needsVerification, isFollowed, onRetry, onOpen } = props;
  const { text, reading } = search;
  // Una búsqueda cancelada ya no se muestra: si llega aquí, es que otra ocupa su lugar.
  if (!reading || reading.status === "cancelled") {
    if (needsVerification) return <JkanimeNotice problem="verification" onRetry={onRetry} />;
    return <LoadingResults />;
  }
  if (reading.status !== "read")
    return <JkanimeNotice problem={reading.status} onRetry={onRetry} />;
  if (reading.value.length === 0) {
    return <Notice>jkanime no tiene ningún Anime con “{text}”. Prueba con menos palabras.</Notice>;
  }
  return <Results animes={reading.value} isFollowed={isFollowed} onOpen={onOpen} />;
}

const skeletons = Array.from({ length: 8 }, (_, index) => index);

function LoadingResults() {
  return (
    <div className={styles.results} aria-busy="true">
      <p role="status" className="visually-hidden">
        Buscando en jkanime
      </p>
      {skeletons.map((index) => (
        <Skeleton key={index} height={240} borderRadius={8} />
      ))}
    </div>
  );
}

interface ResultsProps extends Pick<SearchResultsProps, "isFollowed" | "onOpen"> {
  animes: AnimeEncontrado[];
}

function Results({ animes, isFollowed, onOpen }: ResultsProps) {
  return (
    <>
      <p role="status" className="visually-hidden">
        {animes.length === 1 ? "1 Anime encontrado" : `${animes.length} Animes encontrados`}
      </p>
      <ul className={styles.results} aria-label="Resultados">
        {animes.map((anime) => (
          <li key={anime.slug}>
            <button type="button" className={styles.anime} onClick={() => onOpen(anime)}>
              <AnimeImage url={anime.imageUrl} />
              <span className={styles.title}>
                {anime.title}
                {isFollowed(anime.slug) && <small> Estoy viendo</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
