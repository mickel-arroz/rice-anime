import { type RefObject, useEffect, useEffectEvent } from "react";

type Target = RefObject<HTMLElement | null>;

/** Avisa si se pulsa fuera de algo que se abrió con un botón, y no deja que el foco se pierda al cerrarlo. */
export function useLeaveOutside(popover: Target, button: Target, onLeave: () => void) {
  const leaveIfOutside = useEffectEvent(({ target }: PointerEvent) => {
    if (!(target instanceof Node)) return;
    if (popover.current?.contains(target) || button.current?.contains(target)) return;
    onLeave();
    // El foco se mueve al terminar de pulsar. Si lo pulsado no lo admite, vuelve al botón.
    requestAnimationFrame(() => {
      const focused = document.activeElement;
      const isTaken =
        focused instanceof HTMLElement && (focused.tabIndex >= 0 || focused.closest("[popover]"));
      if (!isTaken) button.current?.focus({ preventScroll: true });
    });
  });
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => leaveIfOutside(event);
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);
}
