import { type KeyboardEvent, type PointerEvent, useEffect, useId, useRef, useState } from "react";
import type { CasillaState } from "../casillas.ts";
import type { ElegirSueltos } from "../elegir-sueltos.ts";
import { CasillaCheckbox, CasillaLegend } from "./Casilla.tsx";
import styles from "./SueltosGrid.module.css";

interface SueltosGridProps {
  /** Los del tramo a la vista. */
  numbers: number[];
  stateOf: (number: number) => CasillaState;
  /** Cuánto lleva la que baja, de 0 a 100, si se sabe. */
  percent: number | null;
  /** El Episodio de inicio, si sigue el Anime. */
  start: number | undefined;
  sueltos: ElegirSueltos;
}

/**
 * Los Episodios para elegir los sueltos: con clic, arrastrando o con Mayús + clic. Con el teclado son una sola
 * parada: las flechas van de una casilla a otra, y con Mayús marcan las que recorren.
 */
export function SueltosGrid({ numbers, stateOf, percent, start, sueltos }: SueltosGridProps) {
  const { elegidos, canPick } = sueltos;
  const help = useId();
  const grid = useRef<HTMLFieldSetElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const chosen = new Set(elegidos);
  const tabStop =
    focused !== null && numbers.includes(focused)
      ? focused
      : (numbers.find((number) => canPick(number)) ?? numbers[0]);
  /** Desde cuál arrastra, y por cuál va. Pulsar sin moverse no es arrastrar. */
  const drag = useRef<{ from: number; last: number } | null>(null);
  /** Acaba de arrastrar: soltar en la casilla en la que empezó no cuenta además como clic. */
  const hasDragged = useRef(false);

  // El botón que lo abrió desaparece: el foco sigue en las casillas.
  useEffect(() => grid.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus(), []);

  const onPointerDown = (event: PointerEvent) => {
    const from = numberOf(event.target);
    hasDragged.current = false;
    // Con el dedo, arrastrar desplaza la página.
    const canDrag = event.button === 0 && !event.shiftKey && event.pointerType !== "touch";
    drag.current = canDrag && from !== null ? { from, last: from } : null;
  };
  const onPointerMove = (event: PointerEvent) => {
    // Pudo soltarlo fuera de la ventana.
    if (event.buttons !== 1) drag.current = null;
    const to = numberOf(event.target);
    if (!drag.current || to === null || to === drag.current.last) return;
    if (!hasDragged.current) sueltos.dragFrom(drag.current.from);
    hasDragged.current = true;
    drag.current.last = to;
    sueltos.extendTo(to);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    hasDragged.current = false;
    const next = event.ctrlKey || event.altKey ? null : nextCasilla(event);
    const [from, to] = [numberOf(event.target), numberOf(next)];
    if (!next || from === null || to === null) return;
    event.preventDefault();
    next.focus();
    if (event.shiftKey) sueltos.extendTo(to, from);
    else sueltos.moveTo(to);
  };

  return (
    <>
      <p id={help} className="visually-hidden">
        Con las flechas vas de uno a otro y con la barra espaciadora lo marcas. Con Mayús y las
        flechas marcas varios seguidos.
      </p>
      <fieldset
        ref={grid}
        className={styles.cells}
        aria-label="Episodios sueltos"
        aria-describedby={help}
        {...{ onPointerDown, onPointerMove, onKeyDown }}
      >
        {numbers.map((number) => (
          <CasillaCheckbox
            key={number}
            number={number}
            state={stateOf(number)}
            percent={percent}
            isStart={number === start}
            isChecked={chosen.has(number)}
            isTabStop={number === tabStop}
            disabled={!canPick(number)}
            onFocus={() => setFocused(number)}
            onPress={(isExtending) => {
              if (hasDragged.current) return;
              if (isExtending) sueltos.extendTo(number);
              else sueltos.press(number);
            }}
          />
        ))}
      </fieldset>
      {/* Las que se pueden elegir no llevan el color de su familia. */}
      <CasillaLegend
        states={numbers.filter((number) => !canPick(number)).map(stateOf)}
        hasStart={start !== undefined && numbers.includes(start)}
      />
    </>
  );
}

const casillaIn = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>("[data-episodio]") : null;
/** El Episodio de la casilla en la que pasa algo, o `null` si no es en ninguna. */
function numberOf(target: EventTarget | null) {
  const casilla = casillaIn(target);
  return casilla && Number(casilla.dataset.episodio);
}

/** A qué casilla lleva una tecla desde la que tiene el foco. */
function nextCasilla({ key, target, currentTarget }: KeyboardEvent): HTMLElement | null {
  const from = casillaIn(target);
  if (!from) return null;
  const all = [...currentTarget.querySelectorAll<HTMLElement>("[data-episodio]")];
  const index = all.indexOf(from);
  const isInColumn = (one: HTMLElement) => one.offsetLeft === from.offsetLeft;
  const found = {
    ArrowLeft: all[index - 1],
    ArrowRight: all[index + 1],
    ArrowUp: all.slice(0, index).findLast(isInColumn),
    ArrowDown: all.slice(index + 1).find(isInColumn),
    Home: all[0],
    End: all.at(-1),
  };
  return found[key as keyof typeof found] ?? null;
}
