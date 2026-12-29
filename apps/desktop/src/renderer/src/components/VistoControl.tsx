import type { Visto } from "@rice-anime/shared";
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { calificacionNumber, calificacionText } from "../calificacion.ts";
import { focusIfLost, useFocusOnRemoval } from "../focus.ts";
import { alMarcarText, vistoFailures, vistoGone } from "../messages.ts";
import type { VistoChange } from "../vistos.ts";
import { ElegirEstrellas, Estrellas } from "./Estrellas.tsx";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Button } from "./ui/Button.tsx";
import { Icon } from "./ui/Icon.tsx";
import { useLeaveOutside } from "./ui/useLeaveOutside.ts";
import styles from "./VistoControl.module.css";

interface VistoControlProps {
  /** `undefined` si no lo marcó. */
  visto: Visto | undefined;
  /** El que se está guardando, o que no se pudo guardar. */
  change: VistoChange | undefined;
  /** Se puede marcar: terminó y no es Visto. */
  canMark: boolean;
  /** Está en "Estoy viendo". */
  isFollowed: boolean;
  /** Si es Visto, se puede decir "Ya lo terminé". */
  canFinish: boolean;
  /** Cuántos de sus Episodios están en la cola de esta PC: siguen en ella al marcarlo. */
  enCola: number;
  disabled: boolean;
  /** Los tres devuelven si se pudo guardar. */
  onMark: (calificacion: number) => Promise<boolean>;
  onRate: (calificacion: number) => Promise<boolean>;
  onFinish: (visto: Visto) => Promise<boolean>;
  /** El Usuario ya vio que no se pudo guardar. */
  onDismissFailure: () => void;
}

/** "¿Visto?", o su Calificación una vez marcado. Abre la ventana para calificarlo. */
export function VistoControl(props: VistoControlProps) {
  const { visto, change, canMark, isFollowed, canFinish, enCola } = props;
  const { disabled, onDismissFailure } = props;
  const [isOpened, setIsOpened] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const place = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hasFailed = change?.status === "failed";
  /** Lo quitó otro Dispositivo: intentarlo otra vez lo marcaría de nuevo, y eso no lo pidió. */
  const isGone = hasFailed && change.kind !== "mark" && !visto;
  const hasButton = visto !== undefined || canMark;
  // Si no se pudo guardar vuelve a verse, aunque la cerrara mientras tanto: ahí sigue lo que eligió.
  const isOpen = hasButton && !isGone && (isOpened || hasFailed);

  // Si volvió a emisión, ya no queda ni el botón.
  useEffect(() => {
    if (isGone) focusIfLost(place, { preventScroll: true });
  }, [isGone]);

  const open = () => {
    onDismissFailure();
    setIsOpened(true);
  };
  const leave = () => {
    setIsOpened(false);
    onDismissFailure();
  };
  const close = () => {
    button.current?.focus({ preventScroll: true });
    leave();
  };
  /** `done`: lo que se anuncia al guardarlo. */
  const save = async (saving: Promise<boolean>, done: string) => {
    setAnnouncement("Guardando");
    // Puede estar a la vista solo por el fallo anterior: al intentarlo otra vez no se cierra.
    setIsOpened(true);
    const isSaved = await saving;
    // El fallo ya lo dice la ventana.
    setAnnouncement(isSaved ? done : "");
    if (isSaved) setIsOpened(false);
  };
  const pick = (calificacion: number) => {
    const text = calificacionText(calificacion);
    if (visto) save(props.onRate(calificacion), `Calificación cambiada: ${text}`);
    else save(props.onMark(calificacion), `Marcado como Visto, con ${text}`);
  };
  const finish = (visto: Visto) => {
    const text = calificacionText(visto.calificacion);
    save(props.onFinish(visto), `Salió de “Estoy viendo”. Sigue como Visto, con ${text}`);
  };

  return (
    <div className={styles.row}>
      {/* Recibe el foco si se queda sin botón. */}
      <div ref={place} tabIndex={-1} className={styles.place}>
        {isGone && (
          <p role="alert" className={styles.gone}>
            {vistoGone}
          </p>
        )}
        {hasButton && (
          <Button
            ref={button}
            variant="plain"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            disabled={disabled}
            onClick={isOpen ? close : open}
          >
            <span className={styles.face}>
              {visto ? (
                <>
                  <Icon name="check" size={15} strokeWidth={2.5} />
                  Visto
                  <Estrellas calificacion={visto.calificacion} />
                  <b aria-hidden="true">{calificacionNumber(visto.calificacion)}</b>
                </>
              ) : (
                "¿Visto?"
              )}
              <Icon name="chevronDown" size={15} />
            </span>
          </Button>
        )}
        {isOpen && (
          <VistoWindow
            {...{ place, button, visto, change, isFollowed, canFinish, enCola }}
            onPick={pick}
            onFinish={finish}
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

interface VistoWindowProps
  extends Pick<VistoControlProps, "visto" | "change" | "isFollowed" | "canFinish" | "enCola"> {
  /** Donde está el botón: se abre junto a él. */
  place: RefObject<HTMLDivElement | null>;
  button: RefObject<HTMLButtonElement | null>;
  onPick: (calificacion: number) => void;
  onFinish: (visto: Visto) => void;
  /** El Usuario la cierra: el foco vuelve al botón. */
  onClose: () => void;
  /** El Usuario se va a otra parte. */
  onLeave: () => void;
}

/** La ventana de las estrellas. Está en la página solo mientras está abierta. */
function VistoWindow(props: VistoWindowProps) {
  const { place, button, visto, change, onPick, onFinish, onClose, onLeave } = props;
  const popover = useRef<HTMLDivElement>(null);
  const estrellas = useRef<HTMLDivElement>(null);
  const [elegida, setElegida] = useState(change?.calificacion ?? visto?.calificacion ?? null);
  const id = useId();
  const isSaving = change?.status === "saving";
  const isFinishing = isSaving && change.kind === "finish";
  /** Al marcarlo sale de "Estoy viendo"; al cambiar la Calificación, no. */
  const willLeave = !visto && props.isFollowed;

  useLayoutEffect(() => {
    // En la capa de encima, donde el panel no la recorta.
    if (place.current) popover.current?.showPopover({ source: place.current });
    estrellas.current?.focus();
  }, [place]);
  useFocusOnRemoval(popover, button);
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
      aria-describedby={willLeave ? `${id}-note` : undefined}
      className={styles.window}
      onKeyDown={onKeyDown}
      onBlur={({ relatedTarget }) => {
        // Sin destino, es la ventana de la app la que perdió el foco. Con el botón, ya la cierra pulsarlo.
        if (relatedTarget && !place.current?.contains(relatedTarget)) onLeave();
      }}
    >
      <h3 id={`${id}-title`} className="plain-title">
        {visto ? "Tu calificación" : "¿Cuántas estrellas le das?"}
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
      {change?.status === "failed" && (
        <p role="alert" className={styles.failure}>
          {vistoFailures[change.kind]}
        </p>
      )}
      {willLeave && <p id={`${id}-note`}>{alMarcarText(props.enCola)}</p>}
      {/* Deja de seguirse un momento antes de cerrarse: hasta entonces el botón conserva el foco. */}
      {visto && (props.canFinish || isFinishing) && (
        <div className={styles.actions}>
          <Button variant="secondary" disabled={isSaving} onClick={() => onFinish(visto)}>
            <BusyLabel isBusy={isFinishing} busy="Guardando">
              Ya lo terminé
            </BusyLabel>
          </Button>
        </div>
      )}
    </div>
  );
}
