import { type AnimeNuevo, fichaKey } from "@rice-anime/shared";
import { AnimeCard } from "./ui/AnimeCard.tsx";
import { Carrusel } from "./ui/Carrusel.tsx";

interface AnimesNuevosProps {
  animes: AnimeNuevo[];
  onOpen: (anime: AnimeNuevo) => void;
}

/** Los Animes que un Sitio añadió hace poco. Sin ninguno, o mientras no se sabe, no se pinta nada. */
export function AnimesNuevos({ animes, onOpen }: AnimesNuevosProps) {
  if (animes.length === 0) return null;
  return (
    <Carrusel title="Animes nuevos">
      {animes.map((anime) => (
        <li key={fichaKey(anime)}>
          <AnimeCard
            layout="poster"
            title={anime.title}
            imageUrl={anime.imageUrl}
            onOpen={() => onOpen(anime)}
          />
        </li>
      ))}
    </Carrusel>
  );
}
