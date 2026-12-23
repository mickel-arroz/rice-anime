const dayFormat = new Intl.DateTimeFormat("es", { dateStyle: "medium" });
const timeFormat = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });

/** El día de una fecha, visto desde `now`: "Hoy", "Ayer" o "3 dic 2026". */
export function dayText(date: Date, now: Date) {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Hoy";
  if (date.toDateString() === yesterday.toDateString()) return "Ayer";
  return dayFormat.format(date);
}

/** Un momento pasado: "Ahora" durante el primer minuto, y después el día y la hora. */
export function momentText(date: Date, now: Date) {
  // La hora de la API puede ir un poco adelantada a la de la computadora.
  if (now.getTime() - date.getTime() < 60_000) return "Ahora";
  return `${dayText(date, now)}, ${timeFormat.format(date)}`;
}
