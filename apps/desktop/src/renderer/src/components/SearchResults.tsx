import {
  type FichaRef,
  fichaKey,
  type Seguimiento,
  type Sitio,
  sitioPrincipal,
  sitioRespaldo,
} from "@rice-anime/shared";
import { type RefObject, useEffect, useRef } from "react";
import type { AnimeEncontrado, NoDisponible, SitiosState } from "../../../shared/sitios.ts";
import { type AnimeSearch, type Busqueda, busquedaFor } from "../busqueda.ts";
import { focusIfLost, useFocusOnRemoval } from "../focus.ts";
import { becauseNoDisponible } from "../messages.ts";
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
  const { origen, contenido, ofreceRespaldo } = busquedaFor(search, sitios);
  return (
    <>
      <div className={styles.head}>
        <PageTitle ref={title}>Resultados de “{search.text}”</PageTitle>
        <Button variant="secondary" onClick={onClose}>
          Volver a Estoy viendo
        </Button>
      </div>
      {origen && <DeRespaldo {...origen} pageTitle={title} onBack={onBackToPrincipal} />}
      <Content {...props} contenido={contenido} />
      {ofreceRespaldo && (
        <BuscarEnRespaldo
          hasResults={contenido.name === "results" && contenido.animes.length > 0}
          onSearch={onSearchRespaldo}
        />
      )}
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

interface ContentProps extends SearchResultsProps {
  contenido: Busqueda["contenido"];
}

function Content({ contenido, search, seguimientoOf, onRetry, onOpen }: ContentProps) {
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
