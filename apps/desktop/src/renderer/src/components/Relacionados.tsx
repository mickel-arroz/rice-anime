import { fichaKey } from "@rice-anime/shared";
import { type RefObject, useId } from "react";
import type {
  AnimeConTitulo,
  AnimeVisto,
  LineaDeTiempo,
  Relacionado,
} from "../../../shared/sitios.ts";
import { tipoNames } from "../etiquetas.ts";
import styles from "./Relacionados.module.css";
import { Carrusel } from "./ui/Carrusel.tsx";
import { CarruselAnimeCard } from "./ui/CarruselAnimeCard.tsx";

interface RelacionadosProps {
  /** El que está abierto. */
  anime: Pick<AnimeVisto, "title" | "imageUrl">;
  linea: LineaDeTiempo;
  /** Lo que viene después. */
  after: RefObject<HTMLElement | null>;
  onOpen: (anime: AnimeConTitulo) => void;
}

const labels = {
  previous: "Relacionados anteriores",
  next: "Relacionados siguientes",
  skip: "Saltar los relacionados",
};
const abiertoKey = "abierto";

/** Los Animes relacionados con el del Detalle, en una línea de tiempo en la que él tiene su lugar. */
export function Relacionados({ anime, linea, after, onOpen }: RelacionadosProps) {
  const { anteriores, abierto, posteriores } = linea;
  const relacionados = [...anteriores, ...posteriores];
  const hasYears = relacionados.some(({ year }) => year !== null);
  // Con unas sí y otras no, el hueco dice que falta; sin ninguna, solo ocuparía sitio.
  const hasImages = relacionados.some(({ imageUrl }) => imageUrl);
  const toCard = (one: Relacionado, next: Relacionado | undefined) => ({
    key: fichaKey(one),
    content: (
      <EnLaLinea
        {...one}
        hasImages={hasImages}
        isNextDated={next?.year !== null}
        onOpen={() => onOpen(one)}
      />
    ),
  });
  const cards = [
    // El último va antes que el abierto.
    ...anteriores.map((one) => toCard(one, undefined)),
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
    ...posteriores.map((one, index) => toCard(one, posteriores[index + 1])),
  ];
  return (
    <div className={`${styles.relacionados} ${hasImages ? "" : styles.withoutImages}`}>
      <Carrusel
        title="Relacionados"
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
  /** Sin él, es el que está abierto. */
  onOpen?: () => void;
}

/** Uno, con su punto en la línea y el tramo que lleva al siguiente. */
function EnLaLinea(props: EnLaLineaProps) {
  const { title, imageUrl, relacion, year, tipo, hasImages, isNextDated, onOpen } = props;
  const yearId = useId();
  const look = [styles.place, !onOpen && styles.abierto, !isNextDated && styles.isUnknown];
  return (
    <div className={look.filter(Boolean).join(" ")}>
      <p className={styles.mark}>{year !== null && <span id={yearId}>{year}</span>}</p>
      <CarruselAnimeCard
        {...{ layout: "portrait", title, onOpen }}
        imageUrl={hasImages ? imageUrl : undefined}
        detail={relacion}
        tag={tipo && tipoNames[tipo]}
        describedBy={year === null ? undefined : yearId}
      />
    </div>
  );
}
