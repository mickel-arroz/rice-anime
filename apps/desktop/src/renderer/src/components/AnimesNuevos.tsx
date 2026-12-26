import { type AnimeNuevo, deshacerMs, fichaKey } from "@rice-anime/shared";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { useAnimesNuevos } from "../animes-nuevos.ts";
import { tipoNames } from "../etiquetas.ts";
import { useFocusHandOver } from "../focus.ts";
import { offlineAnimesNuevos } from "../messages.ts";
import styles from "./AnimesNuevos.module.css";
import { Button } from "./ui/Button.tsx";
import { Carrusel } from "./ui/Carrusel.tsx";
import { CarruselAnimeCard } from "./ui/CarruselAnimeCard.tsx";
import { ShortTitle } from "./ui/ShortTitle.tsx";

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

  // Las que quedaran de antes, o llegaran con la sección cerrada, ya terminaron.
  useLayoutEffect(endOffer, [endOffer]);
  // biome-ignore lint/correctness/useExhaustiveDependencies(offerCount): otro que se quita da a todos un plazo nuevo.
  useEffect(() => {
    if (!isOffering || isHeld) return;
    const timer = setTimeout(endOffer, deshacerMs);
    return () => clearTimeout(timer);
  }, [isOffering, offerCount, isHeld, endOffer]);

  const cards = nuevos.map(({ anime, isGap }) => ({
    key: fichaKey(anime),
    content: (
      <Nuevo
        {...{ anime, isGap, offline }}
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
  isGap: boolean;
  offline: boolean;
  onOpen: () => void;
  onDiscard: () => void;
  onRestore: () => void;
}

/** La card de uno o, si se acaba de quitar, su hueco. */
function Nuevo({ anime, isGap, offline, onOpen, onDiscard, onRestore }: NuevoProps) {
  const place = useRef<HTMLDivElement>(null);
  const handOver = useFocusHandOver(place);
  const { title } = anime;
  return (
    <div ref={place} className={styles.nuevo}>
      {isGap ? (
        <div className={styles.gap}>
          <p>
            Quitaste <ShortTitle>{title}</ShortTitle>
          </p>
          <Button
            ref={handOver}
            variant="outline"
            aria-label={`Deshacer: ${title}`}
            disabled={offline}
            onClick={onRestore}
          >
            Deshacer
          </Button>
        </div>
      ) : (
        <>
          <CarruselAnimeCard
            layout="poster"
            title={title}
            tag={anime.tipo && tipoNames[anime.tipo]}
            imageUrl={anime.imageUrl}
            onOpen={onOpen}
          />
          <span className={styles.discard}>
            <Button
              ref={handOver}
              variant="quiet"
              aria-label={`No me interesa: ${title}`}
              disabled={offline}
              onClick={onDiscard}
            >
              No me interesa
            </Button>
          </span>
        </>
      )}
    </div>
  );
}
