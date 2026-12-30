import { type FichaRef, fichaKey, sitioOf } from "@rice-anime/shared";
import { Fragment } from "react";
import { Button } from "./ui/Button.tsx";

interface EpisodioLinksProps {
  /** Las Fichas de su Anime que lo tienen: una por Sitio. Sin ninguna no se ve nada. */
  fichas: FichaRef[];
  number: number;
}

/** Lleva a la página del Episodio en cada Sitio. Se abre en el navegador. */
export function EpisodioLinks({ fichas, number }: EpisodioLinksProps) {
  if (fichas.length === 0) return null;
  return (
    <p>
      Ver en{" "}
      {fichas.map(({ sitio, slug }, index) => {
        const { name } = sitioOf(sitio);
        return (
          <Fragment key={fichaKey({ sitio, slug })}>
            {index > 0 && " o en "}
            <Button
              variant="link"
              aria-label={`Ver el Episodio ${number} en ${name}, en el navegador`}
              onClick={() => window.riceAnime.openEnSitio({ sitio, slug }, number)}
            >
              {name}
            </Button>
          </Fragment>
        );
      })}
    </p>
  );
}
