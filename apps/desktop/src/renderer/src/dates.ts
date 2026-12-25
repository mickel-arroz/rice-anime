import { hourMs, minuteMs } from "@rice-anime/shared";

const dayFormat = new Intl.DateTimeFormat("es", { dateStyle: "medium" });
const shortDayFormat = new Intl.DateTimeFormat("es", { day: "numeric", month: "short" });
const timeFormat = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });

/** El día de una fecha, visto desde `now`: "Hoy", "Ayer" o "3 dic 2026". */
export function dayText(date: Date, now: Date) {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Hoy";
  if (date.toDateString() === yesterday.toDateString()) return "Ayer";
  return dayFormat.format(date);
}

/** Un día, sin el año si es el de `now`: "21 dic" o "21 dic 2025". */
export const shortDayText = (date: Date, now: Date) =>
  (date.getFullYear() === now.getFullYear() ? shortDayFormat : dayFormat).format(date);

/** La hora de un momento: "20:39". */
export const timeText = (date: Date) => timeFormat.format(date);

/** Desde cuándo pasa algo, a mitad de una frase: "hoy a las 20:39" o "el 3 dic 2026 a las 20:39". */
export function sinceText(date: Date, now: Date) {
  const day = dayText(date, now);
  const isNamed = day === "Hoy" || day === "Ayer";
  return `${isNamed ? day.toLowerCase() : `el ${day}`} a las ${timeText(date)}`;
}

/** Cuánto falta, en minutos completos hacia arriba: "1 h 50 min", "4 h" o "45 min". */
export function durationText(ms: number) {
  const total = Math.ceil(ms / minuteMs);
  const [hours, minutes] = [Math.floor(total / 60), total % 60];
  return [hours > 0 && `${hours} h`, minutes > 0 && `${minutes} min`].filter(Boolean).join(" ");
}

/** Un plazo de horas exactas, en una frase: "24 horas". */
export const hoursText = (ms: number) => `${ms / hourMs} horas`;

/** Lo mismo que `momentText`, a mitad de una frase: "hoy, 20:39". */
export function momentInline(date: Date, now: Date) {
  const moment = momentText(date, now);
  return `${moment.charAt(0).toLowerCase()}${moment.slice(1)}`;
}

/** Un momento pasado: "Ahora" durante el primer minuto, y después el día y la hora. */
export function momentText(date: Date, now: Date) {
  // La hora de la API puede ir un poco adelantada a la de la computadora.
  if (now.getTime() - date.getTime() < minuteMs) return "Ahora";
  return `${dayText(date, now)}, ${timeText(date)}`;
}

/** Cuánto hace de un momento, a mitad de una frase: "ahora", "hace 4 min" o "hace 2 h". */
export function agoText(date: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / minuteMs);
  if (minutes < 1) return "ahora";
  return minutes < 60 ? `hace ${minutes} min` : `hace ${Math.floor(minutes / 60)} h`;
}
