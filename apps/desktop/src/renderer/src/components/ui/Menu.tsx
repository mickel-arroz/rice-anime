import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import styles from "./Menu.module.css";
import { itemsOf, useMenuKeys } from "./menuKeys.ts";

/**
 * Lo que se ve en el botón: lo elegido y una flecha (`value`); un icono, con un punto si hay algo que no se
 * debe pasar por alto; o algo que ya tiene su propio aspecto (`plain`).
 */
type MenuFace =
  | { kind: "value" }
  | { kind: "icon"; icon: ReactNode; hasDot?: boolean }
  | { kind: "plain"; content: ReactNode };

interface MenuProps {
  /** Qué es: "Ordenar". */
  label: string;
  /** Cómo está ahora: "Más reciente", "2 activos". Va en el nombre del botón, detrás de `label`. */
  value?: string | undefined;
  face: MenuFace;
  /** Algo que se lee y no se pulsa, encima de las opciones. */
  header?: ReactNode;
  /** Las piezas de `MenuItems.tsx`. */
  children: ReactNode;
}

/** Cierra el desplegable, con el foco en su botón. */
export const CloseMenu = createContext(() => {});

/**
 * El desplegable de toda la app: un botón que abre una lista de opciones. Se recorre con las flechas, Inicio y
 * Fin, o escribiendo el principio de una. Se cierra al elegir, con Escape, pulsando fuera o al salir el foco.
 */
export function Menu({ label, value, face, header, children }: MenuProps) {
  /** Abierto, y con qué letra si se abrió escribiendo. */
  const [opened, setOpened] = useState<{ letter: string | null } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const name = value ? `${label}: ${value}` : label;

  const close = () => {
    button.current?.focus({ preventScroll: true });
    setOpened(null);
  };
  const openWithKeys = (event: KeyboardEvent) => {
    if (opened) return;
    // Como en una lista del sistema, escribir busca aunque esté cerrada.
    const isLetter = face.kind === "value" && isTyped(event) && event.key !== " ";
    if (!isLetter && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setOpened({ letter: isLetter ? event.key : null });
  };

  return (
    <>
      <Button
        ref={button}
        variant={face.kind === "value" ? "select" : face.kind}
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={opened !== null}
        title={face.kind === "icon" ? name : undefined}
        onClick={() => setOpened(opened ? null : { letter: null })}
        onKeyDown={openWithKeys}
      >
        {face.kind === "value" && (
          <>
            {value}
            <Icon name="chevronDown" size={16} />
          </>
        )}
        {face.kind === "icon" && face.icon}
        {face.kind === "icon" && face.hasDot && <span className={styles.dot} />}
        {face.kind === "plain" && face.content}
      </Button>
      {opened && (
        <CloseMenu value={close}>
          <Popover
            {...{ label, header, button }}
            letter={opened.letter}
            onClose={close}
            onLeave={() => setOpened(null)}
          >
            {children}
          </Popover>
        </CloseMenu>
      )}
    </>
  );
}

interface PopoverProps extends Pick<MenuProps, "label" | "header" | "children"> {
  button: RefObject<HTMLButtonElement | null>;
  letter: string | null;
  /** El Usuario lo cierra: el foco vuelve al botón. */
  onClose: () => void;
  /** El Usuario se va a otra parte. */
  onLeave: () => void;
}

/** Lo que se despliega. Está en la página solo mientras está abierto. */
function Popover({ button, letter, label, header, children, onClose, onLeave }: PopoverProps) {
  const popover = useRef<HTMLDivElement>(null);
  const headerId = useId();
  const press = useMenuKeys(popover);

  const open = useEffectEvent((element: HTMLElement, source: HTMLElement) => {
    // Va en la capa de encima, donde un panel no lo recorta, y se coloca junto a su botón.
    element.showPopover({ source });
    const items = itemsOf(element);
    const chosen = items.find((item) => item.matches("[role=menuitemradio][aria-checked=true]"));
    (chosen ?? items[0])?.focus();
    if (letter) press(letter);
  });
  useLayoutEffect(() => {
    const element = popover.current;
    if (!element || !button.current) return;
    open(element, button.current);
    // El sitio que tiene se sabe después, y cambia con la ventana: la opción con el foco sigue a la vista.
    const placement = new ResizeObserver(() => {
      itemsOf(element)
        .find((item) => item === document.activeElement)
        ?.scrollIntoView({ block: "nearest" });
    });
    placement.observe(element);
    return () => placement.disconnect();
  }, [button]);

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

  const onKeyDown = (event: KeyboardEvent) => {
    // El navegador sigue desde el botón, que ya tiene el foco.
    if (event.key === "Tab") return onClose();
    if (event.key === "Escape") onClose();
    else if (event.ctrlKey || event.metaKey || event.altKey || !press(event.key)) return;
    // Ni desplaza la página ni, con Escape, cierra también el panel de detrás.
    event.preventDefault();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: las teclas llegan de sus opciones.
    <div
      ref={popover}
      popover="manual"
      // Pulsar un título no le quita el foco.
      tabIndex={-1}
      className={styles.popover}
      onKeyDown={onKeyDown}
      onBlur={({ relatedTarget }) => {
        // Sin destino, es la ventana la que perdió el foco. Con el botón, ya lo cierra pulsarlo.
        if (!relatedTarget || relatedTarget === button.current) return;
        if (!popover.current?.contains(relatedTarget)) onLeave();
      }}
    >
      {header && (
        <div id={headerId} className={styles.header}>
          {header}
        </div>
      )}
      <div role="menu" aria-label={label} aria-describedby={header ? headerId : undefined}>
        {children}
      </div>
    </div>
  );
}

const isTyped = ({ key, ctrlKey, metaKey, altKey }: KeyboardEvent) =>
  key.length === 1 && !ctrlKey && !metaKey && !altKey;
