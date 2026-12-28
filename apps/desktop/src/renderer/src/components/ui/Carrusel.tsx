import {
  type ReactNode,
  type RefCallback,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { useFocusOnRemoval } from "../../focus.ts";
import { Button } from "./Button.tsx";
import styles from "./Carrusel.module.css";
import { useRowFocus } from "./useRowFocus.ts";
import { useRowHold } from "./useRowHold.ts";
import { useRowScroll } from "./useRowScroll.ts";

export interface CarruselCard {
  /** La misma mientras sea la misma card, aunque cambie lo que lleva. */
  key: string;
  /**
   * Si se pueden quitar, con un botón que se pueda usar, al menos: el primero recibe el foco si se quita la card
   * de al lado.
   */
  content: ReactNode;
}

interface CarruselProps {
  title: string;
  /** El nivel de su título. Sin él, el 2. */
  level?: 2 | 3;
  /** Un texto junto al título. */
  note?: string | false;
  /** Los nombres de sus botones, para quien no los ve. */
  labels: { previous: string; next: string; skip: string };
  cards: CarruselCard[];
  /** La `key` de la que está a la vista al principio. Sin ella, la primera. */
  initial?: string;
  /** Lo que viene después. Ahí lleva `skip`, y ahí va el foco si se quitan todas las cards. */
  after: RefObject<HTMLElement | null>;
  /** El Usuario pone el ratón o el foco del teclado en la fila, o los quita. */
  onHoldChange?: (isHeld: boolean) => void;
}

const ignoreHold = () => {};

/**
 * Una fila de cards de borde a borde de lo que la contiene, que decide cuánto miden: `--carrusel-card-width` y
 * `--carrusel-card-height`. Si no caben, se recorre con flechas, con un gesto lateral
 * o con el teclado. Sin ninguna card, no se pinta nada: hay que dejarlo montado, para que no se pierda el foco.
 */
export function Carrusel({ cards, ...props }: CarruselProps) {
  const row = useRef<HTMLUListElement>(null);
  const keys = cards.map(({ key }) => key);
  const cardRef = useRowFocus(row, keys, props.after);
  if (cards.length === 0) return null;
  return <Section {...{ ...props, row, cards, keys, cardRef }} />;
}

interface SectionProps extends CarruselProps {
  row: RefObject<HTMLUListElement | null>;
  keys: string[];
  cardRef: RefCallback<HTMLElement>;
}

function Section(props: SectionProps) {
  const { title, level = 2, note, labels, cards, initial, after, row, keys, cardRef } = props;
  const Heading = `h${level}` as const;
  const titleId = useId();
  const section = useRef<HTMLElement>(null);
  const { edges, move, rowProps } = useRowScroll(row, keys, initial);
  useFocusOnRemoval(section, after);
  useRowHold(row, props.onHoldChange ?? ignoreHold);
  return (
    <section ref={section} className={styles.section} aria-labelledby={titleId}>
      <header className={styles.header}>
        <Heading id={titleId}>{title}</Heading>
        {note && <p>{note}</p>}
        {edges && <Controls {...{ labels, edges, row, after }} onMove={move} />}
      </header>
      <ul ref={row} className={styles.row} aria-labelledby={titleId} {...rowProps}>
        {cards.map(({ key, content }) => (
          <li key={key} ref={cardRef}>
            {content}
          </li>
        ))}
      </ul>
    </section>
  );
}

interface CarruselLoadingProps extends Pick<CarruselProps, "title" | "level"> {
  /** Los huecos de sus cards. Los que no caben no se ven. */
  children: ReactNode[];
}

/** El hueco de un `Carrusel` mientras carga. Quien lo usa anuncia la carga. */
export function CarruselLoading({ title, level = 2, children }: CarruselLoadingProps) {
  const Heading = `h${level}` as const;
  return (
    <div className={styles.section}>
      <div className={styles.header}>
        <Heading>{title}</Heading>
      </div>
      <div className={`${styles.row} ${styles.loading}`}>{children}</div>
    </div>
  );
}

interface ControlsProps extends Pick<SectionProps, "labels" | "row" | "after"> {
  edges: { atStart: boolean; atEnd: boolean };
  onMove: (by: 1 | -1) => void;
}

function Controls({ labels, edges, row, after, onMove }: ControlsProps) {
  const controls = useRef<HTMLDivElement>(null);
  const firstButton = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    firstButton.current = row.current?.querySelector("button") ?? null;
  });
  // Se van cuando ya caben todas: la primera está a la vista.
  useFocusOnRemoval(controls, firstButton);
  return (
    <div ref={controls} className={styles.controls}>
      <span className={styles.skip}>
        <Button variant="secondary" onClick={() => after.current?.focus({ preventScroll: true })}>
          {labels.skip}
        </Button>
      </span>
      <Button
        variant="icon"
        aria-label={labels.previous}
        title="Anteriores"
        disabled={edges.atStart}
        onClick={() => onMove(-1)}
      >
        <Chevron path="M15 5l-7 7 7 7" />
      </Button>
      <Button
        variant="icon"
        aria-label={labels.next}
        title="Siguientes"
        disabled={edges.atEnd}
        onClick={() => onMove(1)}
      >
        <Chevron path="M9 5l7 7-7 7" />
      </Button>
    </div>
  );
}

const Chevron = ({ path }: { path: string }) => (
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
    <path d={path} />
  </svg>
);
