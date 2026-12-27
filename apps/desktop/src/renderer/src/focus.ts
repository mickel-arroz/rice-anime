import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from "react";

type Target = RefObject<HTMLElement | null>;

/** Lleva ahí el foco si se perdió con el elemento que lo tenía, y no si ya está en otro sitio. */
export function focusIfLost(target: Target, options?: FocusOptions) {
  if (document.activeElement === document.body) target.current?.focus(options);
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

/**
 * En `place` se cambia una cosa por otra. Si lo que se va tenía el foco, lo recibe lo que lo sustituye: su
 * elemento lleva la referencia que devuelve.
 */
export function useFocusHandOver(place: Target) {
  const hadFocus = useRef(false);
  // Siempre la misma: si no, React la quitaría y la pondría cada vez que pinta.
  return useCallback(
    (receiver: HTMLElement | null) => {
      if (hadFocus.current) receiver?.focus({ preventScroll: true });
      hadFocus.current = false;
      // React la quita antes que al elemento: todavía tiene el foco.
      return () => {
        hadFocus.current = place.current?.contains(document.activeElement) ?? false;
      };
    },
    [place],
  );
}
