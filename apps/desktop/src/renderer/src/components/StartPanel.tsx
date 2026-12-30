import { isSpecial } from "@rice-anime/shared";
import { useEffect, useRef } from "react";
import { casillaNames } from "../casillas.ts";
import type { StartPlan } from "../episodio-inicio.ts";
import { focusIfLost } from "../focus.ts";
import { Casilla, CasillaLegend, CasillaOption } from "./Casilla.tsx";
import styles from "./EpisodiosBox.module.css";
import { EpisodiosBox, type EpisodiosProps, useRange } from "./EpisodiosBox.tsx";

interface StartPanelProps extends EpisodiosProps {
  /** Cuántos hay, si no se dice como siempre. */
  summary?: string;
  /** Qué pasaría con lo que lleva elegido. */
  plan: StartPlan;
  /** El Episodio de inicio que tiene, si está cambiándolo. */
  current?: number | undefined;
  /** Cuánto lleva la que baja, de 0 a 100, si se sabe. */
  percent?: number | null;
  onPick: (number: number) => void;
}

/**
 * Los Episodios para elegir el de inicio. Son botones de opción: se elige uno, con el ratón o con
 * las flechas, y el teclado no tiene que pasar por todos para llegar al pie.
 */
export function StartPanel(props: StartPanelProps) {
  const { episodios, plan, current, percent = null, onPick } = props;
  const { start, option, isFinished } = plan;
  const { shown, isLast, rangeSelect, keepRange } = useRange(episodios, start);
  const group = useRef<HTMLDivElement>(null);

  // El botón que lo abrió desaparece: el foco sigue en lo que se pregunta. Con "Solo los nuevos", es esa opción.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al empezar a elegir.
  useEffect(() => {
    if (option !== "new") firstIn(group.current)?.focus();
  }, []);
  // Si termina mientras se elige, las dos opciones se van, quizá con el foco.
  useEffect(() => {
    if (isFinished) focusIfLost({ current: firstIn(group.current) });
  }, [isFinished]);
  // Va al elegido, que puede saberse después. Si el Usuario ya está en otra parte, no lo mueve.
  const hasStart = start !== null;
  useEffect(() => {
    if (!hasStart || !group.current?.contains(document.activeElement)) return;
    group.current.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, [hasStart]);

  const { stateOf } = plan;
  /** El que no ha salido, si se empieza en él. De uno finalizado no se espera, y no se nombra. */
  const next = isLast && !isFinished && upcomingIn(plan, current);
  const states = shown.map(({ number }) => stateOf(number));
  if (next) states.push("upcoming");
  const isShown = (one: number | null | undefined) =>
    one === next || shown.some(({ number }) => number === one);
  const describe = (number: number) =>
    [
      plan.bajan.includes(number) ? "Bajará" : casillaNames[stateOf(number)],
      number === current && "tu inicio actual",
    ]
      .filter(Boolean)
      .join(", ");
  return (
    <EpisodiosBox {...props} aside={rangeSelect}>
      <div
        ref={group}
        className={styles.cells}
        role="radiogroup"
        aria-label="¿Desde qué Episodio lo descargamos?"
      >
        {shown.map(({ number }) => (
          <CasillaOption
            key={number}
            name="episodio-de-inicio"
            number={number}
            state={stateOf(number)}
            percent={percent}
            description={describe(number)}
            isStart={number === start}
            wasStart={number === current}
            disabled={isSpecial(number)}
            onPick={() => {
              // Si aparecen más Episodios, lo elegido sigue a la vista.
              keepRange();
              onPick(number);
            }}
          />
        ))}
        {next && (
          <Casilla
            number={next}
            state="upcoming"
            isStart={next === start}
            wasStart={next === current}
          />
        )}
      </div>
      <CasillaLegend
        states={states}
        hasStart={isShown(start)}
        hadStart={current !== undefined && current !== start && isShown(current)}
      />
    </EpisodiosBox>
  );
}

/** La casilla elegida o, sin ninguna, la primera que se puede elegir. */
const firstIn = (group: HTMLElement | null) =>
  group?.querySelector<HTMLElement>("input:checked") ??
  group?.querySelector<HTMLElement>("input:enabled") ??
  null;

/** El Episodio que todavía no sale y en el que se empieza, con lo elegido o con lo que tiene. */
const upcomingIn = ({ start, last }: StartPlan, current: number | undefined) =>
  [start, current].find((one) => one && last !== null && one > last);
