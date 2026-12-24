import { type RefObject, useEffect, useRef } from "react";

type Target = RefObject<HTMLElement | null>;

/** Lleva ahí el foco si se perdió con el elemento que lo tenía, y no si ya está en otro sitio. */
export function focusIfLost(target: Target) {
  if (document.activeElement === document.body) target.current?.focus();
}

/** Al terminar algo que quita o desactiva el elemento con el foco, no deja que se pierda. */
export function useFocusAfter(isDoing: boolean, target: Target) {
  const wasDoing = useRef(false);
  useEffect(() => {
    if (wasDoing.current && !isDoing) focusIfLost(target);
    wasDoing.current = isDoing;
  }, [isDoing, target]);
}
