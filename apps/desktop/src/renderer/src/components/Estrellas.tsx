import { maxCalificacion, minCalificacion } from "@rice-anime/shared";
import { type KeyboardEvent, type PointerEvent, type Ref, useState } from "react";
import {
  calificacionAt,
  calificacionText,
  calificacionWithKey,
  filledPart,
} from "../calificacion.ts";
import styles from "./Estrellas.module.css";

const indexes = Array.from({ length: maxCalificacion }, (_, index) => index);

const Dibujo = ({ size, isFilled = false }: { size: number; isFilled?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={isFilled ? "currentColor" : "none"}
    stroke="currentColor"
    // Pequeña, con el mismo trazo casi no se vería.
    strokeWidth={size > 20 ? 1.4 : 1.8}
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 3l2.75 5.7 6.25.85-4.55 4.35 1.1 6.2L12 17.1l-5.55 3 1.1-6.2L3 9.55l6.25-.85z" />
  </svg>
);

/** Una estrella: su contorno siempre se ve, y se llena desde la izquierda. */
const Estrella = ({ part, size }: { part: number; size: number }) => (
  <span className={styles.estrella}>
    <Dibujo size={size} />
    {part > 0 && (
      <span className={styles.filled} style={{ width: `${part * 100}%` }}>
        <Dibujo size={size} isFilled />
      </span>
    )}
  </span>
);

const Cinco = ({ calificacion, size }: { calificacion: number | null; size: number }) =>
  indexes.map((index) => (
    <Estrella key={index} part={filledPart(calificacion, index)} size={size} />
  ));

/** Las estrellas de una Calificación, del color del texto. No se pulsan. */
export const Estrellas = ({ calificacion, size = 15 }: { calificacion: number; size?: number }) => (
  <span role="img" aria-label={calificacionText(calificacion)} className={styles.fixed}>
    <Cinco {...{ calificacion, size }} />
  </span>
);

interface ElegirEstrellasProps {
  ref?: Ref<HTMLDivElement>;
  /** La elegida, o `null` si aún no hay. */
  calificacion: number | null;
  /** Se está guardando: no se cambia. */
  isBusy: boolean;
  /** La cambió con el teclado, sin guardarla. */
  onChange: (calificacion: number) => void;
  /** Pulsó una estrella, o Intro. */
  onPick: (calificacion: number) => void;
}

/** Las cinco estrellas para elegir una Calificación: la mitad izquierda de cada una da la media. */
export function ElegirEstrellas(props: ElegirEstrellasProps) {
  const { ref, calificacion, isBusy, onChange, onPick } = props;
  /** La que quedaría al pulsar donde está el ratón. */
  const [preview, setPreview] = useState<number | null>(null);
  const isPreview = preview !== null && !isBusy;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const next = calificacionWithKey(event.key, calificacion);
    if (next === null && event.key !== "Enter") return;
    // Ni desplaza el panel ni pulsa otra cosa.
    event.preventDefault();
    if (isBusy) return;
    // El ratón pudo quedarse encima: manda el teclado.
    setPreview(null);
    if (next !== null) onChange(next);
    else if (calificacion !== null && !event.repeat) onPick(calificacion);
  };
  const under = ({ currentTarget, clientX }: { currentTarget: Element; clientX: number }) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    return calificacionAt(clientX - left, width);
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Tu calificación"
      aria-valuemin={minCalificacion}
      aria-valuemax={maxCalificacion}
      aria-valuenow={calificacion ?? minCalificacion}
      aria-valuetext={calificacion === null ? "Sin elegir" : calificacionText(calificacion)}
      aria-disabled={isBusy}
      className={`${styles.picker} ${isPreview ? styles.preview : ""}`}
      onKeyDown={onKeyDown}
      onPointerMove={(event: PointerEvent) => setPreview(under(event))}
      onPointerLeave={() => setPreview(null)}
      onClick={(event) => {
        // El de un lector de pantalla no dice en cuál: pulsaría siempre la del medio.
        if (!isBusy && event.detail > 0) onPick(under(event));
      }}
    >
      <Cinco calificacion={isPreview ? preview : calificacion} size={36} />
    </div>
  );
}
