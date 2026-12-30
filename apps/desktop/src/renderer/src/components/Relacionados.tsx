import { type FichaRef, fichaKey, type VistoEnIndice } from "@rice-anime/shared";
import { type RefObject, useId } from "react";
import type {
  AnimeConTitulo,
  AnimeVisto,
  LineaDeTiempo,
  Relacionado,
} from "../../../shared/sitios.ts";
import { tipoNames } from "../etiquetas.ts";
import { MarcaDeVisto } from "./MarcaDeVisto.tsx";
import styles from "./Relacionados.module.css";
import { Carrusel, CarruselLoading } from "./ui/Carrusel.tsx";
import { CarruselAnimeCard, CarruselAnimeCardSkeleton } from "./ui/CarruselAnimeCard.tsx";

interface RelacionadosProps {
  /** El que está abierto. */
  anime: Pick<AnimeVisto, "title" | "imageUrl">;
  linea: LineaDeTiempo;
  /** Lo que viene después. */
  after: RefObject<HTMLElement | null>;
  vistoOf: (ficha: FichaRef) => VistoEnIndice | undefined;
  onOpen: (anime: AnimeConTitulo) => void;
}

const labels = {
  previous: "Relacionados anteriores",
  next: "Relacionados siguientes",
  skip: "Saltar los relacionados",
};
const abiertoKey = "abierto";
const title = "Relacionados";
const lookOf = (hasImages: boolean) =>
  `${styles.relacionados} ${hasImages ? "" : styles.withoutImages}`;

/** Los Animes relacionados con el del Detalle, en una línea de tiempo en la que él tiene su lugar. */
export function Relacionados({ anime, linea, after, vistoOf, onOpen }: RelacionadosProps) {
  const { anteriores, abierto, posteriores } = linea;
  const relacionados = [...anteriores, ...posteriores];
  const hasYears = relacionados.some(({ year }) => year !== null);
  // Con unas sí y otras no, el hueco dice que falta; sin ninguna, solo ocuparía sitio.
  const hasImages = relacionados.some(({ imageUrl }) => imageUrl);
  const toCard = (one: Relacionado, isNextDated: boolean) => ({
    key: fichaKey(one),
    content: (
      <EnLaLinea
        {...{ ...one, hasImages, isNextDated }}
        visto={vistoOf(one)}
        onOpen={() => onOpen(one)}
      />
    ),
  });
  const cards = [
    // El último va antes que el abierto.
    ...anteriores.map((one) => toCard(one, true)),
    {
      key: abiertoKey,
      content: (
        <EnLaLinea
          {...{ ...anime, ...abierto, hasImages }}
          relacion="Este Anime"
          isNextDated={posteriores[0]?.year !== null}
        />
      ),
    },
    ...posteriores.map((one, index) => toCard(one, posteriores[index + 1]?.year !== null)),
  ];
  return (
    <div className={lookOf(hasImages)}>
      <Carrusel
        title={title}
        level={3}
        note={!hasYears && "Su Sitio no da las fechas: delante van solo las precuelas."}
        {...{ labels, cards, after }}
        initial={abiertoKey}
      />
    </div>
  );
}

interface EnLaLineaProps extends Pick<Relacionado, "relacion" | "year" | "tipo"> {
  title: string;
  imageUrl: string | null;
  hasImages: boolean;
  /** Se sabe que el siguiente salió después. */
  isNextDated: boolean;
  /** Si el Usuario ya lo vio. Del que está abierto no se dice: ya lo dice su Detalle. */
  visto?: VistoEnIndice | undefined;
  /** Sin él, es el que está abierto. */
  onOpen?: () => void;
}

/** Uno, con su punto en la línea y el tramo que lleva al siguiente. */
function EnLaLinea(props: EnLaLineaProps) {
  const { title, imageUrl, relacion, year, tipo, hasImages, isNextDated, visto, onOpen } = props;
  const yearId = useId();
  const look = [styles.place, !onOpen && styles.abierto, !isNextDated && styles.isUnknown];
  return (
    <div className={look.filter(Boolean).join(" ")}>
      <p className={styles.mark}>{year !== null && <span id={yearId}>{year}</span>}</p>
      <CarruselAnimeCard
        {...{ title, onOpen }}
        mark={visto && <MarcaDeVisto {...visto} isSmall />}
        imageUrl={hasImages ? imageUrl : undefined}
        detail={relacion}
        tag={tipo && tipoNames[tipo]}
        describedBy={year === null ? undefined : yearId}
      />
    </div>
  );
}

const skeletons = Array.from({ length: 6 }, (_, index) => index);

/** Su hueco mientras se lee la página del Anime: hasta entonces no se sabe si tiene alguno. */
export function RelacionadosLoading({ hasImages }: { hasImages: boolean }) {
  return (
    <div className={lookOf(hasImages)} aria-busy="true">
      <p role="status" className="visually-hidden">
        Buscando los relacionados
      </p>
      <CarruselLoading title={title} level={3}>
        {skeletons.map((index) => (
          <div key={index} className={styles.place}>
            <p className={styles.mark} />
            <CarruselAnimeCardSkeleton hasImage={hasImages} />
          </div>
        ))}
      </CarruselLoading>
    </div>
  );
}
