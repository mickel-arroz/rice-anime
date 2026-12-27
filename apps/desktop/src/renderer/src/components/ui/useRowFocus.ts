import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";
import { standIn } from "./fila.ts";

/**
 * No deja que se pierda el foco cuando desaparece la card que lo tenía, o la que abrió el modal que se
 * cierra: pasa a la que ocupa su lugar o, si no queda ninguna, a `after`. Devuelve la referencia
 * que lleva cada card.
 */
export function useRowFocus(
  row: RefObject<HTMLElement | null>,
  keys: readonly string[],
  after: RefObject<HTMLElement | null>,
) {
  /** La última que tuvo el foco, mientras no pase a otro sitio de la página, y las que había entonces. */
  const holder = useRef<{ key: string; order: readonly string[] } | null>(null);
  const isRemoved = useRef(false);

  const giveBack = useEffectEvent(() => {
    if (!holder.current) return;
    const key = standIn(holder.current.key, holder.current.order, keys);
    const card =
      key &&
      row.current?.children[keys.indexOf(key)]?.querySelector<HTMLElement>("button:not([inert])");
    (card || after.current)?.focus({ preventScroll: true });
  });
  const follow = useEffectEvent(({ target }: FocusEvent) => {
    if (!(target instanceof Element) || target.closest("dialog")) return;
    const card = row.current?.contains(target) && target.closest("li");
    const key = card && row.current && keys[[...row.current.children].indexOf(card)];
    holder.current = key ? { key, order: keys } : null;
  });

  /** Un modal, al cerrarse, devuelve el foco a la card que lo abrió, si sigue ahí. */
  const checkClosed = useEffectEvent(({ target }: Event) => {
    const { activeElement } = document;
    // Si no está, Chromium deja el foco un momento en lo que ya no se ve.
    const isInClosed = target instanceof Element && target.contains(activeElement);
    if (isInClosed || activeElement === document.body) giveBack();
  });

  useLayoutEffect(() => {
    if (holder.current && keys.includes(holder.current.key)) holder.current.order = keys;
    if (!isRemoved.current) return;
    isRemoved.current = false;
    giveBack();
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener("focusin", (event) => follow(event), { signal });
    // No burbujea.
    document.addEventListener("close", (event) => checkClosed(event), { signal, capture: true });
    return () => controller.abort();
  }, []);

  // Siempre la misma: si no, React la quitaría y la pondría cada vez que pinta.
  return useCallback(
    (card: HTMLElement | null) => () => {
      // React la quita antes que al elemento: todavía tiene el foco.
      if (card?.contains(document.activeElement)) isRemoved.current = true;
    },
    [],
  );
}
