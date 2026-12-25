import { type AnimeNuevo, fichaKey } from "@rice-anime/shared";
import type { RefObject } from "react";
import { etiquetasDe } from "../etiquetas.ts";
import { AnimeCard } from "./ui/AnimeCard.tsx";
import { Carrusel } from "./ui/Carrusel.tsx";

interface AnimesNuevosProps {
  animes: AnimeNuevo[];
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
export function AnimesNuevos({ animes, after, onOpen }: AnimesNuevosProps) {
  const cards = animes.map((anime) => ({
    key: fichaKey(anime),
    content: (
      <AnimeCard
        layout="poster"
        title={anime.title}
        tags={etiquetasDe({ tipo: anime.tipo })}
        imageUrl={anime.imageUrl}
        onOpen={() => onOpen(anime)}
      />
    ),
  }));
  return <Carrusel title="Animes nuevos" {...{ labels, cards, after }} />;
}
