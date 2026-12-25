import {
  type FocusEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { firstWhole, type Medidas, nextPosition, positionShowing, slack, standIn } from "./fila.ts";

/** La card que no se mueve de su sitio cuando cambian las demás. */
interface Anchor {
  key: string;
  /** Las que había la última vez que estuvo. */
  order: readonly string[];
  /** El lugar que ocupa, ella o la que la sustituye. */
  place: number;
}

function measure(row: HTMLElement): Medidas {
  const { columnGap, paddingLeft } = getComputedStyle(row);
  const gap = Number.parseFloat(columnGap);
  return {
    step: (row.firstElementChild?.getBoundingClientRect().width ?? 0) + gap,
    gap,
    margin: Number.parseFloat(paddingLeft),
    width: row.clientWidth,
    end: row.scrollWidth - row.clientWidth,
  };
}

const isSameOrder = (some: readonly string[], others: readonly string[]) =>
  some.length === others.length && some.every((key, index) => key === others[index]);

/**
 * El desplazamiento de una fila de cards iguales, una por cada `key`. Solo se mueve cuando alguien la mueve:
 * si llegan o se quitan cards, las que se veían siguen en su sitio. Si es suave o no, lo dice su CSS. Empieza
 * con la card `initial` a la vista o, sin ella, por el principio.
 */
export function useRowScroll(
  row: RefObject<HTMLElement | null>,
  keys: readonly string[],
  initial?: string,
) {
  /** `null` si caben todas. */
  const [edges, setEdges] = useState<{ atStart: boolean; atEnd: boolean } | null>(null);
  const position = useRef(0);
  /** Adónde va, si una flecha la está moviendo. */
  const goal = useRef<number | null>(null);
  const shown = useRef(keys);
  const anchor = useRef<Anchor | null>(null);
  /** El que tenía el foco cuando se dejó la ventana, que al volver lo recibe otra vez. */
  const focusedOnLeaving = useRef<Element | null>(null);

  const updateEdges = useCallback(() => {
    if (!row.current) return;
    const { end } = measure(row.current);
    const { scrollLeft } = row.current;
    const now =
      end <= slack ? null : { atStart: scrollLeft <= slack, atEnd: scrollLeft >= end - slack };
    setEdges((edges) =>
      edges?.atStart === now?.atStart && edges?.atEnd === now?.atEnd ? edges : now,
    );
  }, [row]);

  /** Deja donde estaba la primera card que se veía entera, que ahora puede tener otras delante. */
  const holdStill = (row: HTMLElement, before: readonly string[]) => {
    // Al principio, las nuevas salen a la vista.
    if (position.current <= slack) return;
    const { step } = measure(row);
    if (!anchor.current) {
      const place = Math.min(firstWhole(position.current, step), before.length - 1);
      const key = before[place];
      if (key === undefined) return;
      anchor.current = { key, order: before, place };
    }
    const { key, order, place } = anchor.current;
    const heir = standIn(key, order, keys);
    if (heir === undefined) return;
    const now = keys.indexOf(heir);
    // Si se quitó, se la espera: puede volver, y entonces recupera su sitio.
    anchor.current = { key, order: heir === key ? keys : order, place: now };
    if (now === place) return;
    const moved = (now - place) * step;
    row.scrollTo({ left: position.current + moved, behavior: "instant" });
    position.current = row.scrollLeft;
    if (goal.current === null) return;
    goal.current += moved;
    row.scrollTo({ left: goal.current });
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al aparecer la fila.
  useLayoutEffect(() => {
    const place = initial === undefined ? 0 : keys.indexOf(initial);
    if (!row.current || place <= 0) return;
    row.current.scrollTo({
      left: positionShowing(place, measure(row.current)),
      behavior: "instant",
    });
    position.current = row.current.scrollLeft;
  }, []);

  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = keys;
    if (row.current && !isSameOrder(before, keys)) holdStill(row.current, before);
    updateEdges();
  });

  useEffect(() => {
    if (!row.current) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(row.current);
    return () => observer.disconnect();
  }, [row, updateEdges]);

  return {
    edges,
    move: (by: 1 | -1) => {
      if (!row.current) return;
      // Si todavía se está moviendo, cuenta desde donde iba a parar.
      const from = goal.current ?? row.current.scrollLeft;
      goal.current = nextPosition(from, by, measure(row.current));
      row.current.scrollTo({ left: goal.current });
    },
    /** Lo que lleva la fila. */
    rowProps: {
      onScroll: () => {
        if (!row.current || row.current.scrollLeft === position.current) return;
        position.current = row.current.scrollLeft;
        anchor.current = null;
        updateEdges();
      },
      onScrollEnd: () => {
        goal.current = null;
      },
      /** Con el teclado, la card con el foco queda entera a la vista. Con el ratón, se movería al pulsarla. */
      onFocus: ({ target }: FocusEvent<HTMLElement>) => {
        const isBack = target === focusedOnLeaving.current;
        focusedOnLeaving.current = null;
        if (isBack || !row.current || !target.matches(":focus-visible")) return;
        if (goal.current !== null) {
          goal.current = null;
          row.current.scrollTo({ left: row.current.scrollLeft, behavior: "instant" });
        }
        // Chromium no la mueve si ya se ve un trozo.
        target.closest("li")?.scrollIntoView({ block: "nearest", inline: "nearest" });
      },
      onBlur: ({ target }: FocusEvent<HTMLElement>) => {
        // Al dejar la ventana, sigue siendo el que tiene el foco.
        focusedOnLeaving.current = document.activeElement === target ? target : null;
      },
    },
  };
}
