import { type AnimeNuevo, deshacerMs, fichaKey } from "@rice-anime/shared";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { useAnimesNuevos } from "../animes-nuevos.ts";
import { momentInline } from "../dates.ts";
import { etiquetasDe } from "../etiquetas.ts";
import { offlineAnimesNuevos } from "../messages.ts";
import { useNow } from "../useNow.ts";
import styles from "./AnimesNuevos.module.css";
import { AnimeCard } from "./ui/AnimeCard.tsx";
import { Button } from "./ui/Button.tsx";
import { Carrusel } from "./ui/Carrusel.tsx";

interface AnimesNuevosProps
  extends Omit<ReturnType<typeof useAnimesNuevos>, "failures" | "dismissFailure"> {
  offline: boolean;
  /** Si cambia, la fila empieza otra vez por el principio. */
  inicios: number;
  /** "Estoy viendo", que va debajo. */
  after: RefObject<HTMLElement | null>;
  onOpen: (anime: AnimeNuevo) => void;
}

const labels = {
  previous: "Animes nuevos anteriores",
  next: "Animes nuevos siguientes",
  skip: "Saltar a Estoy viendo",
};

/** Los Animes que un Sitio añadió hace poco. Sin ninguno, o mientras no se sabe, no se pinta nada. */
export function AnimesNuevos(props: AnimesNuevosProps) {
  const { nuevos, discard, restore, offline, inicios, after, onOpen } = props;
  const { isOffering, offerCount, endOffer } = props;
  /** El Usuario tiene el ratón o el foco del teclado en la fila: nada se mueve bajo su mano. */
  const [isHeld, setIsHeld] = useState(false);
  const now = useNow();

  // Las que quedaran de antes, o llegaran con la sección cerrada, ya terminaron.
  useLayoutEffect(endOffer, [endOffer]);
  // biome-ignore lint/correctness/useExhaustiveDependencies(offerCount): otro que se quita da a todos un plazo nuevo.
  useEffect(() => {
    if (!isOffering || isHeld) return;
    const timer = setTimeout(endOffer, deshacerMs);
    return () => clearTimeout(timer);
  }, [isOffering, offerCount, isHeld, endOffer]);

  const cards = nuevos.map(({ anime, isFaded }) => ({
    key: fichaKey(anime),
    content: (
      <Nuevo
        {...{ anime, isFaded, now, offline }}
        onOpen={() => onOpen(anime)}
        onDiscard={() => discard(anime)}
        onRestore={() => restore(anime)}
      />
    ),
  }));
  return (
    <Carrusel
      key={inicios}
      title="Animes nuevos"
      note={offline && offlineAnimesNuevos}
      {...{ labels, cards, after }}
      onHoldChange={setIsHeld}
    />
  );
}

interface NuevoProps {
  anime: AnimeNuevo;
  /** Se acaba de quitar. */
  isFaded: boolean;
  now: Date;
  offline: boolean;
  onOpen: () => void;
  onDiscard: () => void;
  onRestore: () => void;
}

/** La card de uno, con el ojo que lo quita. Si se acaba de quitar, se difumina, y el mismo ojo lo devuelve. */
function Nuevo({ anime, isFaded, now, offline, onOpen, onDiscard, onRestore }: NuevoProps) {
  const place = useRef<HTMLDivElement>(null);
  const eye = useRef<HTMLButtonElement>(null);
  const { title, imageUrl, episodioCount } = anime;
  const action = isFaded ? "Deshacer" : "No me interesa";

  // Si no se pudo deshacer, el foco puede estar ya en la card, que deja de admitirlo.
  useLayoutEffect(() => {
    if (isFaded && place.current?.contains(document.activeElement)) eye.current?.focus();
  }, [isFaded]);

  return (
    <div ref={place} className={styles.nuevo}>
      <AnimeCard
        layout="framed"
        titleLines={2}
        isNamedByTitle
        {...{ title, imageUrl, isFaded, onOpen }}
        tags={etiquetasDe(anime)}
        detail={
          <span className={styles.detail}>
            {episodioCount && (
              <>
                {episodiosText(episodioCount)}
                <br />
              </>
            )}
            Salió {momentInline(new Date(anime.since), now)}
          </span>
        }
      />
      {/* Siempre en la página: así un lector de pantalla dice lo que llega. */}
      <span className="visually-hidden" aria-live="polite">
        {isFaded && `Quitaste ${title}`}
      </span>
      <span className={styles.eye}>
        <Button
          ref={eye}
          variant="icon"
          aria-label={`${action}: ${title}`}
          title={action}
          disabled={offline}
          onClick={isFaded ? onRestore : onDiscard}
        >
          <Eye isCrossed={!isFaded} />
        </Button>
      </span>
    </div>
  );
}

const episodiosText = (count: number) => (count === 1 ? "1 Episodio" : `${count} Episodios`);

const Eye = ({ isCrossed }: { isCrossed: boolean }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {isCrossed ? (
      <path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-2.7 3.6M6.5 6.6A17 17 0 0 0 2.5 12s3.5 7 9.5 7a9.5 9.5 0 0 0 5.3-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
    ) : (
      <>
        <path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
        <circle cx="12" cy="12" r="3" />
      </>
    )}
  </svg>
);
