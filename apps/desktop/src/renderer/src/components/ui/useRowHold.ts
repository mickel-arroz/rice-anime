import { type RefObject, useEffect } from "react";

/**
 * Dice cuándo el Usuario tiene la mano en una fila: el ratón encima, o el foco del teclado dentro. El foco que
 * deja un clic no cuenta. `onChange` tiene que ser siempre la misma.
 */
export function useRowHold(
  row: RefObject<HTMLElement | null>,
  onChange: (isHeld: boolean) => void,
) {
  useEffect(() => {
    const element = row.current;
    if (!element) return;
    let [isHovered, isFocused] = [element.matches(":hover"), false];
    const update = () => onChange(isHovered || isFocused);
    const hover = (isOver: boolean) => () => {
      isHovered = isOver;
      update();
    };
    const controller = new AbortController();
    const { signal } = controller;
    element.addEventListener("mouseenter", hover(true), { signal });
    element.addEventListener("mouseleave", hover(false), { signal });
    element.addEventListener(
      "focusin",
      ({ target }) => {
        isFocused = target instanceof Element && target.matches(":focus-visible");
        update();
      },
      { signal },
    );
    element.addEventListener(
      "focusout",
      ({ target }) => {
        // Al dejar la ventana, sigue siendo el que tiene el foco.
        if (document.activeElement === target) return;
        isFocused = false;
        update();
      },
      { signal },
    );
    update();
    return () => {
      controller.abort();
      onChange(false);
    };
  }, [row, onChange]);
}
