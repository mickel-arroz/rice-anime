/** Lo que mide una fila de cards iguales. */
export interface Medidas {
  /** De una card a la siguiente: su ancho y el espacio que las separa. */
  step: number;
  gap: number;
  /** El relleno de los lados. */
  margin: number;
  /** Lo que se ve de la fila. */
  width: number;
  /** Hasta dónde se puede desplazar. */
  end: number;
}

/** Las posiciones no son siempre números enteros: depende de la escala de la pantalla. */
export const slack = 1;

/** La primera card que se ve entera con la fila en esa posición. */
export const firstWhole = (position: number, step: number) =>
  Math.max(0, Math.ceil((position - slack) / step));

/**
 * Adónde lleva una flecha: avanza las cards que se ven enteras, una como mínimo, y deja la primera alineada
 * con el título. Si estaba entre dos, no se salta ninguna.
 */
export function nextPosition(position: number, by: 1 | -1, medidas: Medidas) {
  const { step, gap, margin, width, end } = medidas;
  const whole = Math.max(1, Math.floor((width - margin + gap) / step));
  const first = by < 0 ? firstWhole(position, step) : Math.floor((position + slack) / step);
  return Math.min(end, Math.max(0, (first + by * whole) * step));
}

/**
 * La posición con la que se ve la card de ese lugar. Es el principio de la fila si ahí ya se ve, con un trozo de
 * la siguiente; si no, la deja en el centro, o lo más cerca que se pueda.
 */
export function positionShowing(place: number, { step, gap, margin, width, end }: Medidas) {
  const start = margin + place * step;
  if (start + step * 1.5 <= width) return 0;
  return Math.min(end, Math.max(0, start - (width - (step - gap)) / 2));
}

/**
 * La card que ocupa el lugar de otra: ella misma si sigue ahí; si no, la que iba detrás o, si era la
 * última, la de delante.
 */
export function standIn(key: string, before: readonly string[], now: readonly string[]) {
  const at = before.indexOf(key);
  const candidates = [...before.slice(at), ...before.slice(0, at).reverse()];
  return candidates.find((one) => now.includes(one));
}
