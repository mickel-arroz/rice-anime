import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

type Target = RefObject<HTMLElement | null>;

/** Lleva ahí el foco si se perdió con el elemento que lo tenía, y no si ya está en otro sitio. */
export function focusIfLost(target: Target, options?: FocusOptions) {
  if (document.activeElement === document.body) target.current?.focus(options);
}

/** Lleva la página y el foco a un título, que admite el foco. Se desplaza suave, salvo con "reducir movimiento". */
export function goToHeading({ current }: Target) {
  const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  current?.focus({ preventScroll: true });
  current?.scrollIntoView({ block: "start", behavior: isReduced ? "instant" : "smooth" });
}

/**
 * Al terminar algo que quita el elemento con el foco, no deja que se pierda. Con `preventScroll`, sin desplazar
 * la página.
 */
export function useFocusAfter(isDoing: boolean, target: Target, preventScroll = false) {
  const wasDoing = useRef(false);
  useEffect(() => {
    if (wasDoing.current && !isDoing) focusIfLost(target, { preventScroll });
    wasDoing.current = isDoing;
  }, [isDoing, target, preventScroll]);
}

/**
 * Si se quita con el foco dentro, lo recibe `next`, que tiene que seguir ahí. Sin él, lo más cercano que
 * lo rodea y lo admite: lo que lleva `tabIndex={-1}`.
 */
export function useFocusOnRemoval(target: Target, next?: Target) {
  useLayoutEffect(() => {
    const element = target.current;
    // React limpia esto antes de quitarlo de la página: todavía tiene el foco.
    return () => {
      if (!element?.contains(document.activeElement)) return;
      const receiver = next?.current ?? element.parentElement?.closest<HTMLElement>("[tabindex]");
      receiver?.focus({ preventScroll: true });
    };
  }, [target, next]);
}
