import { type RefObject, useRef } from "react";
import { findTyped } from "./typeahead.ts";

type Items = HTMLElement[];

/** Las opciones de un desplegable, en su orden. */
export const itemsOf = (menu: HTMLElement | null): Items => [
  ...(menu?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? []),
];

const isActive = (item: HTMLElement) => item === document.activeElement;

/** La que está a la misma altura en la columna de al lado, si la hay. */
const beside = (side: 1 | -1) => (items: Items) => {
  const active = items.find(isActive);
  if (!active) return undefined;
  return items.find(
    (item) =>
      item.offsetTop === active.offsetTop &&
      Math.sign(item.offsetLeft - active.offsetLeft) === side,
  );
};
const first = (items: Items) => items.at(0);
const last = (items: Items) => items.at(-1);

/** Adónde lleva cada tecla. Desde la última se pasa a la primera, y al revés. */
const moves: Partial<Record<string, (items: Items) => HTMLElement | undefined>> = {
  ArrowDown: (items) => items[items.findIndex(isActive) + 1] ?? first(items),
  ArrowUp: (items) => items[items.findIndex(isActive) - 1] ?? last(items),
  ArrowRight: beside(1),
  ArrowLeft: beside(-1),
  Home: first,
  PageUp: first,
  End: last,
  PageDown: last,
};

/** Lo que se tarda en escribir otra letra de lo mismo. */
const typingMs = 700;

/** Mueve el foco por las opciones con esa tecla. Devuelve si la tecla era para eso. */
export function useMenuKeys(menu: RefObject<HTMLElement | null>) {
  const typed = useRef({ text: "", at: Number.NEGATIVE_INFINITY });

  return (key: string) => {
    const items = itemsOf(menu.current);
    const move = moves[key];
    if (move) {
      move(items)?.focus();
      return true;
    }
    // El espacio pulsa la opción.
    if (key.length !== 1 || key === " ") return false;
    const isTyping = performance.now() - typed.current.at < typingMs;
    const text = isTyping ? typed.current.text + key : key;
    typed.current = { text, at: performance.now() };
    const labels = items.map(({ textContent }) => textContent);
    items[findTyped(labels, items.findIndex(isActive), text)]?.focus();
    return true;
  };
}
