import type { Visto } from "@rice-anime/shared";
import {
  type KeyboardEvent,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { calificacionNumber, calificacionText } from "../calificacion.ts";
import { useFocusOnRemoval } from "../focus.ts";
import { alMarcarText, markFailure } from "../messages.ts";
import type { VistoChange } from "../vistos.ts";
import { ElegirEstrellas, Estrellas } from "./Estrellas.tsx";
import { Button } from "./ui/Button.tsx";
import { Icon } from "./ui/Icon.tsx";
import { useLeaveOutside } from "./ui/useLeaveOutside.ts";
import styles from "./VistoControl.module.css";

interface VistoControlProps {
  /** `undefined` si no lo marcó. */
  visto: Visto | undefined;
  /** El que se está guardando, o que no se pudo guardar. */
  change: VistoChange | undefined;
  /** Está en "Estoy viendo". */
  isFollowed: boolean;
  /** Cuántos de sus Episodios están en la cola de esta PC: siguen en ella al marcarlo. */
  enCola: number;
  disabled: boolean;
  /** Devuelve si se pudo guardar. */
  onMark: (calificacion: number) => Promise<boolean>;
  /** El Usuario ya vio que no se pudo guardar. */
  onDismissFailure: () => void;
}

/** "¿Visto?", con su ventana para calificar el Anime. Una vez marcado, su Calificación. */
export function VistoControl(props: VistoControlProps) {
  const { visto, change, isFollowed, enCola, disabled, onMark, onDismissFailure } = props;
  const [isOpened, setIsOpened] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const place = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const isSaving = change?.status === "saving";
  // Si no se pudo guardar vuelve a verse, aunque la cerrara mientras tanto: ahí sigue lo que eligió.
  const isOpen = !visto && (isOpened || change?.status === "failed");

  const leave = () => {
    setIsOpened(false);
    onDismissFailure();
  };
  const close = () => {
    button.current?.focus({ preventScroll: true });
    leave();
  };
  const mark = async (calificacion: number) => {
    setAnnouncement("Guardando");
    const isSaved = await onMark(calificacion);
    // El fallo ya lo dice la ventana.
    setAnnouncement(isSaved ? `Marcado como Visto, con ${calificacionText(calificacion)}` : "");
    if (isSaved) setIsOpened(false);
  };

  return (
    <div className={styles.row}>
      {/* Recibe el foco al marcarlo, cuando ya no hay ni ventana ni botón. */}
      <div ref={place} tabIndex={-1} className={styles.place}>
        {visto ? (
          <span className={styles.face}>
            <Icon name="check" size={15} strokeWidth={2.5} />
            Visto
            <Estrellas calificacion={visto.calificacion} />
            <b aria-hidden="true">{calificacionNumber(visto.calificacion)}</b>
          </span>
        ) : (
          <Button
            ref={button}
            variant="plain"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            disabled={disabled}
            onClick={isOpen ? close : () => setIsOpened(true)}
          >
            <span className={styles.face}>
              ¿Visto?
              <Icon name="chevronDown" size={15} />
            </span>
          </Button>
        )}
        {isOpen && (
          <VistoWindow
            {...{ place, button, change, isSaving, isFollowed, enCola }}
            onPick={mark}
            onClose={close}
            onLeave={leave}
          />
        )}
      </div>
      <span role="status" className="visually-hidden">
        {announcement}
      </span>
    </div>
  );
}

interface VistoWindowProps extends Pick<VistoControlProps, "change" | "isFollowed" | "enCola"> {
  /** Donde está el botón: se abre junto a él. */
  place: RefObject<HTMLDivElement | null>;
  button: RefObject<HTMLButtonElement | null>;
  isSaving: boolean;
  onPick: (calificacion: number) => void;
  /** El Usuario la cierra: el foco vuelve al botón. */
  onClose: () => void;
  /** El Usuario se va a otra parte. */
  onLeave: () => void;
}

/** La ventana de las estrellas. Está en la página solo mientras está abierta. */
function VistoWindow(props: VistoWindowProps) {
  const { place, button, change, isSaving, isFollowed, enCola } = props;
  const { onPick, onClose, onLeave } = props;
  const popover = useRef<HTMLDivElement>(null);
  const estrellas = useRef<HTMLDivElement>(null);
  const [elegida, setElegida] = useState(change?.calificacion ?? null);
  const id = useId();
  const hasFailed = change?.status === "failed";

  useLayoutEffect(() => {
    // En la capa de encima, donde el panel no la recorta.
    if (place.current) popover.current?.showPopover({ source: place.current });
    estrellas.current?.focus();
  }, [place]);
  useFocusOnRemoval(popover, place);
  useLeaveOutside(popover, button, onLeave);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    // Si no, cerraría también el Detalle.
    event.preventDefault();
    onClose();
  };

  return (
    <div
      ref={popover}
      popover="manual"
      role="dialog"
      // Pulsar un texto no le quita el foco.
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      aria-describedby={isFollowed ? `${id}-note` : undefined}
      className={styles.window}
      onKeyDown={onKeyDown}
      onBlur={({ relatedTarget }) => {
        // Sin destino, es la ventana de la app la que perdió el foco. Con el botón, ya la cierra pulsarlo.
        if (relatedTarget && !place.current?.contains(relatedTarget)) onLeave();
      }}
    >
      <h3 id={`${id}-title`} className="plain-title">
        ¿Cuántas estrellas le das?
      </h3>
      <ElegirEstrellas
        ref={estrellas}
        calificacion={elegida}
        isBusy={isSaving}
        onChange={setElegida}
        onPick={(calificacion) => {
          setElegida(calificacion);
          onPick(calificacion);
        }}
      />
      {hasFailed && (
        <p role="alert" className={styles.failure}>
          {markFailure}
        </p>
      )}
      {isFollowed && <p id={`${id}-note`}>{alMarcarText(enCola)}</p>}
    </div>
  );
}
