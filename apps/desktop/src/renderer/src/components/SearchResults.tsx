import { type FichaRef, fichaKey, sitioPrincipal } from "@rice-anime/shared";
import type { AnimeEncontrado } from "../../../shared/sitios.ts";
import type { AnimeSearch } from "../sitio.ts";
import { PageTitle } from "./PageTitle.tsx";
import styles from "./SearchResults.module.css";
import { SitioNotice } from "./SitioNotice.tsx";
import { AnimeCard, AnimeCardSkeleton } from "./ui/AnimeCard.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";

interface SearchResultsProps {
  search: AnimeSearch;
  needsVerification: boolean;
  isFollowed: (ficha: FichaRef) => boolean;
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
    if (needsVerification)
      return <SitioNotice sitio={sitioPrincipal.name} problem="verification" onRetry={onRetry} />;
    return <LoadingResults />;
  }
  if (reading.status !== "read")
    return <SitioNotice sitio={sitioPrincipal.name} problem={reading.status} onRetry={onRetry} />;
  if (reading.value.length === 0) {
    return (
      <Notice>
        {sitioPrincipal.name} no tiene ningún Anime con “{text}”. Prueba con menos palabras.
      </Notice>
    );
  }
  return <Results animes={reading.value} isFollowed={isFollowed} onOpen={onOpen} />;
}

const skeletons = Array.from({ length: 8 }, (_, index) => index);

function LoadingResults() {
  return (
    <div className={styles.results} aria-busy="true">
      <p role="status" className="visually-hidden">
        Buscando en {sitioPrincipal.name}
      </p>
      {skeletons.map((index) => (
        <AnimeCardSkeleton key={index} layout="cover" />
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
          <li key={fichaKey(anime)}>
            <AnimeCard
              layout="cover"
              title={anime.title}
              imageUrl={anime.imageUrl}
              detail={isFollowed(anime) && "Estoy viendo"}
              onOpen={() => onOpen(anime)}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
