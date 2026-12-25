import { type ReactNode, type RefObject, useId, useLayoutEffect, useRef } from "react";
import { useFocusOnRemoval } from "../../focus.ts";
import { Button } from "./Button.tsx";
import styles from "./Carrusel.module.css";
import { useRowFocus } from "./useRowFocus.ts";
import { useRowHold } from "./useRowHold.ts";
import { useRowScroll } from "./useRowScroll.ts";

export interface CarruselCard {
  /** La misma mientras sea la misma card, aunque cambie lo que lleva. */
  key: string;
  /** Con un botón, al menos: el primero es el que recibe el foco si se quita la card de al lado. */
  content: ReactNode;
}

interface CarruselProps {
  title: string;
  /** Un texto junto al título. */
  note?: string | false;
  /** Los nombres de sus botones, para quien no los ve. */
  labels: { previous: string; next: string; skip: string };
  cards: CarruselCard[];
  /** Lo que viene después. Ahí lleva `skip`, y ahí va el foco si se quitan todas las cards. */
  after: RefObject<HTMLElement | null>;
  /** El Usuario pone el ratón o el foco del teclado en la fila, o los quita. */
  onHoldChange: (isHeld: boolean) => void;
}

/**
 * Una fila de cards de borde a borde de la ventana. Si no caben, se recorre con flechas, con un gesto lateral
 * o con el teclado. Sin ninguna card, no se pinta nada: hay que dejarlo montado, para que no se pierda el foco.
 */
export function Carrusel({ cards, ...props }: CarruselProps) {
  const row = useRef<HTMLUListElement>(null);
  const keys = cards.map(({ key }) => key);
  const onFocusRemoved = useRowFocus(row, keys, props.after);
  if (cards.length === 0) return null;
  return <Section {...{ ...props, row, cards, keys, onFocusRemoved }} />;
}

interface SectionProps extends CarruselProps {
  row: RefObject<HTMLUListElement | null>;
  keys: string[];
  onFocusRemoved: () => void;
}

function Section(props: SectionProps) {
  const { title, note, labels, cards, after, row, keys, onFocusRemoved, onHoldChange } = props;
  const titleId = useId();
  const section = useRef<HTMLElement>(null);
  const { edges, move, rowProps } = useRowScroll(row, keys);
  useFocusOnRemoval(section, after);
  useRowHold(row, onHoldChange);
  return (
    <section ref={section} className={styles.section} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        {note && <p>{note}</p>}
        {edges && <Controls {...{ labels, edges, row, after }} onMove={move} />}
      </header>
      <ul ref={row} className={styles.row} aria-labelledby={titleId} {...rowProps}>
        {cards.map(({ key, content }) => (
          <Item key={key} onFocusRemoved={onFocusRemoved}>
            {content}
          </Item>
        ))}
      </ul>
    </section>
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

function Item({ children, onFocusRemoved }: { children: ReactNode; onFocusRemoved: () => void }) {
  const item = useRef<HTMLLIElement>(null);
  const notice = useRef(onFocusRemoved);
  useLayoutEffect(() => {
    const element = item.current;
    // React limpia esto antes de quitarla de la página: todavía tiene el foco.
    return () => {
      if (element?.contains(document.activeElement)) notice.current();
    };
  }, []);
  return <li ref={item}>{children}</li>;
}
