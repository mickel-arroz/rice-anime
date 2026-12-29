import type { VistoEnIndice } from "@rice-anime/shared";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { calificacionNumber, calificacionText } from "../calificacion.ts";
import { focusIfLost, useFocusOnRemoval } from "../focus.ts";
import { alMarcarText, alQuitarText, vistoFailures, vistoGone } from "../messages.ts";
import type { VistoChange } from "../vistos.ts";
import { ElegirEstrellas, Estrellas } from "./Estrellas.tsx";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Button } from "./ui/Button.tsx";
import { Icon } from "./ui/Icon.tsx";
import { useLeaveOutside } from "./ui/useLeaveOutside.ts";
import styles from "./VistoControl.module.css";

interface VistoControlProps {
  /** `undefined` si no lo marcó. */
  visto: VistoEnIndice | undefined;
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
  /** Los cuatro devuelven si se pudo guardar. */
  onMark: (calificacion: number) => Promise<boolean>;
  onRate: (calificacion: number) => Promise<boolean>;
  onFinish: (visto: VistoEnIndice) => Promise<boolean>;
  onRemove: (visto: VistoEnIndice) => Promise<boolean>;
  /** El Usuario ya vio que no se pudo guardar. */
  onDismissFailure: () => void;
}

/** "¿Visto?", o su Calificación una vez marcado. Abre la ventana para calificarlo. */
export function VistoControl(props: VistoControlProps) {
  const { visto, change, canMark, isFollowed, canFinish, enCola } = props;
  const { disabled, onDismissFailure } = props;
  const [isOpened, setIsOpened] = useState(false);
  /** Qué enseña la ventana. `back`: las estrellas, tras decir que no se quite. */
  const [fase, setFase] = useState<"estrellas" | "quitar" | "back">("estrellas");
  const [announcement, setAnnouncement] = useState("");
  const place = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hasFailed = change?.status === "failed";
  /** Lo quitó otro Dispositivo: intentarlo otra vez lo marcaría de nuevo, y eso no lo pidió. */
  const isGone = hasFailed && change.kind !== "mark" && !visto;
  const hasButton = visto !== undefined || canMark;
  // Si no se pudo guardar vuelve a verse, aunque la cerrara mientras tanto: ahí sigue lo que eligió.
  const isAsking = fase === "quitar" || change?.kind === "remove";
  // Sin la marca ya no hay nada que preguntar.
  const isOpen = hasButton && !isGone && !(isAsking && !visto) && (isOpened || hasFailed);

  // Si volvió a emisión, ya no queda ni el botón.
  useEffect(() => {
    if (isGone || !hasButton) focusIfLost(place, { preventScroll: true });
  }, [isGone, hasButton]);

  const open = () => {
    onDismissFailure();
    setFase("estrellas");
    setIsOpened(true);
  };
  const leave = () => {
    setIsOpened(false);
    setFase("estrellas");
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
  const finish = (visto: VistoEnIndice) => {
    const text = calificacionText(visto.calificacion);
    save(props.onFinish(visto), `Salió de “Estoy viendo”. Sigue como Visto, con ${text}`);
  };
  const keep = () => {
    onDismissFailure();
    setIsOpened(true);
    setFase("back");
  };

  return (
    <div className={`${styles.row} ${hasButton || isGone ? "" : styles.empty}`}>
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
        {isOpen && !isAsking && (
          <EstrellasWindow
            {...{ place, button, visto, change, isFollowed, canFinish, enCola }}
            isBack={fase === "back"}
            onPick={pick}
            onFinish={finish}
            onAskRemove={() => {
              onDismissFailure();
              setFase("quitar");
            }}
            onClose={close}
            onLeave={leave}
          />
        )}
        {isOpen && isAsking && visto && (
          <QuitarWindow
            {...{ place, button, visto, change, isFollowed }}
            onKeep={keep}
            onRemove={() => save(props.onRemove(visto), "Ya no está como Visto")}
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

interface VentanaProps {
  /** Donde está el botón: se abre junto a él. */
  place: RefObject<HTMLDivElement | null>;
  button: RefObject<HTMLButtonElement | null>;
  /** El Usuario se va a otra parte. */
  onLeave: () => void;
}

interface VentanaBoxProps extends VentanaProps {
  title: string;
  /** Qué pasa si sigue adelante. */
  note?: string | false;
  /** Quien recibe el foco al abrirse. */
  first: RefObject<HTMLElement | null>;
  onEscape: () => void;
  /** Lo que va entre el título y la nota. */
  children?: ReactNode;
  /** Lo que va al final. */
  footer?: ReactNode;
}

/** La ventana que se abre con el botón. Está en la página solo mientras está abierta. */
function Ventana(props: VentanaBoxProps) {
  const { place, button, onLeave, title, note, first, onEscape, children, footer } = props;
  const popover = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    // En la capa de encima, donde el panel no la recorta.
    if (place.current) popover.current?.showPopover({ source: place.current });
    first.current?.focus();
  }, [place, first]);
  useFocusOnRemoval(popover, button);
  useLeaveOutside(popover, button, onLeave);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    // Si no, cerraría también el Detalle.
    event.preventDefault();
    onEscape();
  };

  return (
    <div
      ref={popover}
      popover="manual"
      role="dialog"
      // Pulsar un texto no le quita el foco.
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      aria-describedby={note ? `${id}-note` : undefined}
      className={styles.window}
      onKeyDown={onKeyDown}
      onBlur={({ relatedTarget }) => {
        // Sin destino, es la ventana de la app la que perdió el foco. Con el botón, ya la cierra pulsarlo.
        if (relatedTarget && !place.current?.contains(relatedTarget)) onLeave();
      }}
    >
      <h3 id={`${id}-title`} className="plain-title">
        {title}
      </h3>
      {children}
      {note && <p id={`${id}-note`}>{note}</p>}
      {footer}
    </div>
  );
}

/** Lo que dice si el último cambio no se pudo guardar. */
const Failure = ({ change }: Pick<VistoControlProps, "change">) =>
  change?.status === "failed" && (
    <p role="alert" className={styles.failure}>
      {vistoFailures[change.kind]}
    </p>
  );

interface EstrellasWindowProps
  extends VentanaProps,
    Pick<VistoControlProps, "visto" | "change" | "isFollowed" | "canFinish" | "enCola"> {
  /** Vuelve de decir que no se quite. */
  isBack: boolean;
  onPick: (calificacion: number) => void;
  onFinish: (visto: VistoEnIndice) => void;
  onAskRemove: () => void;
  /** El Usuario la cierra: el foco vuelve al botón. */
  onClose: () => void;
}

/** Las estrellas y, si ya es Visto, lo demás que se puede hacer con él. */
function EstrellasWindow(props: EstrellasWindowProps) {
  const { place, button, visto, change, onPick, onFinish, onLeave } = props;
  const estrellas = useRef<HTMLDivElement>(null);
  const quitar = useRef<HTMLButtonElement>(null);
  const [elegida, setElegida] = useState(change?.calificacion ?? visto?.calificacion ?? null);
  const isSaving = change?.status === "saving";
  const isFinishing = isSaving && change.kind === "finish";
  /** Al marcarlo sale de "Estoy viendo"; al cambiar la Calificación, no. */
  const willLeave = !visto && props.isFollowed;

  return (
    <Ventana
      {...{ place, button, onLeave }}
      title={visto ? "Tu calificación" : "¿Cuántas estrellas le das?"}
      note={willLeave && alMarcarText(props.enCola)}
      first={props.isBack ? quitar : estrellas}
      onEscape={props.onClose}
      footer={
        visto && (
          <div className={styles.actions}>
            {/* Deja de seguirse un momento antes de cerrarse: hasta entonces el botón conserva el foco. */}
            {(props.canFinish || isFinishing) && (
              <Button variant="secondary" disabled={isSaving} onClick={() => onFinish(visto)}>
                <BusyLabel isBusy={isFinishing} busy="Guardando">
                  Ya lo terminé
                </BusyLabel>
              </Button>
            )}
            <span className={styles.remove}>
              <Button ref={quitar} variant="link" disabled={isSaving} onClick={props.onAskRemove}>
                Quitar de Vistos
              </Button>
            </span>
          </div>
        )
      }
    >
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
      <Failure change={change} />
    </Ventana>
  );
}

interface QuitarWindowProps extends VentanaProps, Pick<VistoControlProps, "change" | "isFollowed"> {
  visto: VistoEnIndice;
  /** El Usuario prefiere dejarlo: vuelve a las estrellas. */
  onKeep: () => void;
  onRemove: () => void;
}

/** Antes de quitarle la marca dice qué va a pasar. El foco empieza en dejarlo. */
function QuitarWindow(props: QuitarWindowProps) {
  const { place, button, visto, change, onLeave, onKeep, onRemove } = props;
  const dejarlo = useRef<HTMLButtonElement>(null);
  const isSaving = change?.status === "saving";

  return (
    <Ventana
      {...{ place, button, onLeave }}
      title="¿Quitarlo de Vistos?"
      note={alQuitarText(visto, props.isFollowed)}
      first={dejarlo}
      // Mientras se guarda ya no hay a qué volver.
      onEscape={isSaving ? onLeave : onKeep}
      footer={
        <>
          <Failure change={change} />
          <div className={styles.answers}>
            <Button ref={dejarlo} variant="secondary" disabled={isSaving} onClick={onKeep}>
              No, dejarlo
            </Button>
            <Button variant="outline" disabled={isSaving} onClick={onRemove}>
              <BusyLabel isBusy={isSaving} busy="Quitando">
                Sí, quitarlo
              </BusyLabel>
            </Button>
          </div>
        </>
      }
    />
  );
}
