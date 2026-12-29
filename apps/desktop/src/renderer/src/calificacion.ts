import { calificacionStep, maxCalificacion, minCalificacion } from "@rice-anime/shared";

const format = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });

/** "3,5". */
export const calificacionNumber = (calificacion: number) => format.format(calificacion);
/** "3,5 de 5 estrellas". */
export const calificacionText = (calificacion: number) =>
  `${calificacionNumber(calificacion)} de ${maxCalificacion} estrellas`;

const clamp = (value: number) => Math.min(maxCalificacion, Math.max(minCalificacion, value));

/** La que se elige al pulsar ahí, a `x` del borde izquierdo de todas las estrellas. */
export const calificacionAt = (x: number, width: number) =>
  clamp(Math.ceil(((x / width) * maxCalificacion) / calificacionStep) * calificacionStep);

/** La que se elige con esa tecla, o `null` si no elige ninguna. `current` es `null` si aún no hay. */
export function calificacionWithKey(key: string, current: number | null) {
  const move = (by: number) => (current === null ? minCalificacion : clamp(current + by));
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return move(calificacionStep);
    case "ArrowLeft":
    case "ArrowDown":
      return move(-calificacionStep);
    case "Home":
      return minCalificacion;
    case "End":
      return maxCalificacion;
    default:
      return /^[1-5]$/.test(key) ? Number(key) : null;
  }
}

/** Qué parte de esa estrella, desde la 0, se ve llena. */
export const filledPart = (calificacion: number | null, index: number) =>
  Math.min(1, Math.max(0, (calificacion ?? 0) - index));
