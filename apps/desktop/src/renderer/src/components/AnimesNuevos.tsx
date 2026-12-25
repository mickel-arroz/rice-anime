import { type AnimeNuevo, fichaKey } from "@rice-anime/shared";
import { type RefObject, useRef } from "react";
import type { useAnimesNuevos } from "../animes-nuevos.ts";
import { etiquetasDe } from "../etiquetas.ts";
import { useFocusHandOver } from "../focus.ts";
import { offlineAnimesNuevos } from "../messages.ts";
import styles from "./AnimesNuevos.module.css";
import { AnimeCard } from "./ui/AnimeCard.tsx";
import { Button } from "./ui/Button.tsx";
import { Carrusel } from "./ui/Carrusel.tsx";
import { ShortTitle } from "./ui/ShortTitle.tsx";

interface AnimesNuevosProps
  extends Pick<ReturnType<typeof useAnimesNuevos>, "nuevos" | "discard" | "restore" | "setIsHeld"> {
  offline: boolean;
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
  const { nuevos, discard, restore, setIsHeld, offline, after, onOpen } = props;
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
          <AnimeCard
            layout="poster"
            title={title}
            tags={etiquetasDe({ tipo: anime.tipo })}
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
