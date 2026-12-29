import { type ReactNode, useEffect, useRef } from "react";
import type { Eleccion } from "../detalle.ts";
import type { StartOption } from "../episodio-inicio.ts";
import { focusIfLost, useFocusAfter } from "../focus.ts";
import { changeFailures, offlineSeguimiento } from "../messages.ts";
import type { SeguimientoChange } from "../seguimientos.ts";
import { ConfirmButton, StartOptions } from "./DesdeCuando.tsx";
import styles from "./SeguimientoActions.module.css";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Button } from "./ui/Button.tsx";

export type FollowMode =
  /** Todavía no se sabe si el Usuario lo sigue. */
  | { status: "unknown"; failed: boolean }
  | { status: "following" }
  /** `canFollow`: ya se ven sus Episodios, así que se puede elegir el de inicio. */
  | { status: "not-following"; canFollow: boolean }
  /** Elige desde cuándo, para empezar a seguirlo o para cambiar su inicio. */
  | { status: "choosing"; eleccion: Eleccion };

interface SeguimientoActionsProps {
  mode: FollowMode;
  /** El cambio que se está guardando, o que no se pudo guardar. */
  change: SeguimientoChange | undefined;
  offline: boolean;
  /** Se están pidiendo Episodios: después puede venir la pregunta de si también quiere seguirlo. */
  isAsking: boolean;
  /** Por qué no se puede marcar como Visto, si no se puede. */
  deVisto: string | null;
  closeButton: ReactNode;
  /** "Elegir sueltos", o `null` si no hay entre cuáles. */
  sueltos: {
    disabled: boolean;
    /** Acaba de salir de elegirlos: el foco vuelve a su botón. */
    isBack: boolean;
    /** Se pregunta si también quiere seguir el Anime. */
    isPreguntaOpen: boolean;
    onOpen: () => void;
  } | null;
  /** "Estoy viendo": empieza a elegir desde cuándo. */
  onFollow: () => void;
  onPickOption: (option: StartOption) => void;
  onCancel: () => void;
  onConfirm: (eleccion: Eleccion, startEpisodio: number) => void;
  onUnfollow: () => void;
  onRetry: () => void;
}

/** El pie del Detalle: seguir el Anime, confirmar el Episodio de inicio, dejar de verlo o elegir sueltos. */
export function SeguimientoActions(props: SeguimientoActionsProps) {
  const { mode, change, offline, isAsking, closeButton, sueltos, onCancel } = props;
  const mainButton = useRef<HTMLButtonElement>(null);
  const sueltosButton = useRef<HTMLButtonElement>(null);
  const isSaving = change?.status === "saving";
  const isDisabled = offline || isSaving;
  const { status } = mode;

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al aparecer.
  useEffect(() => {
    if (sueltos?.isBack) focusIfLost(sueltosButton);
  }, []);
  // Si dice que no, el que los pidió ya no está. Si dice que sí, este tampoco.
  useFocusAfter(sueltos?.isPreguntaOpen === true, sueltosButton);
  // El botón que se pulsó cambia por otro: el foco no se pierde.
  // biome-ignore lint/correctness/useExhaustiveDependencies: se comprueba en cada cambio de botones.
  useEffect(() => focusIfLost(mainButton), [status]);

  const buttons = () => {
    switch (mode.status) {
      case "unknown":
        if (mode.failed && !offline) {
          return (
            <Button ref={mainButton} variant="outline" onClick={props.onRetry}>
              Reintentar
            </Button>
          );
        }
        return (
          <Button variant="primary" disabled>
            Estoy viendo
          </Button>
        );
      case "following":
        return (
          <Button
            ref={mainButton}
            variant="secondary"
            disabled={isDisabled}
            onClick={props.onUnfollow}
          >
            <BusyLabel isBusy={isSaving && change.kind === "unfollow"} busy="Guardando">
              Dejar de ver
            </BusyLabel>
          </Button>
        );
      case "not-following":
        return (
          mode.canFollow && (
            <Button
              ref={mainButton}
              variant="primary"
              disabled={isDisabled || isAsking}
              onClick={props.onFollow}
            >
              Estoy viendo
            </Button>
          )
        );
      case "choosing": {
        const { eleccion } = mode;
        const { kind, plans } = eleccion;
        return (
          <>
            <Button variant="quiet" disabled={isSaving} onClick={onCancel}>
              Cancelar
            </Button>
            <ConfirmButton
              ref={mainButton}
              verb={kind === "follow" ? "Seguir" : "Guardar"}
              plans={plans}
              disabled={isDisabled}
              isSaving={isSaving}
              onConfirm={(start) => props.onConfirm(eleccion, start)}
            />
          </>
        );
      }
    }
  };

  return (
    <>
      {offline && <p>{offlineSeguimiento}</p>}
      {props.deVisto && mode.status !== "choosing" && <p>{props.deVisto}</p>}
      {change?.status === "failed" && (
        <p role="alert" className={styles.failure}>
          {changeFailures[change.kind]}
        </p>
      )}
      {mode.status === "unknown" && mode.failed && !offline && (
        <p role="alert">No pudimos comprobar si ya sigues este Anime.</p>
      )}
      {mode.status === "choosing" && (
        <StartOptions plans={mode.eleccion.plans} disabled={isSaving} onPick={props.onPickOption} />
      )}
      {/* Siempre está, aunque vacía: así los lectores de pantalla anuncian lo que cambie. */}
      <p role="status" className="visually-hidden">
        {isSaving && "Guardando"}
      </p>
      {mode.status !== "choosing" && closeButton}
      {/* Con su clave: si no, "Cancelar" se convertiría en "Dejar de ver" sin soltar el foco. */}
      <div key={status}>
        {sueltos && status !== "choosing" && (
          <Button
            ref={sueltosButton}
            variant="secondary"
            disabled={sueltos.disabled || isAsking}
            onClick={sueltos.onOpen}
          >
            Elegir sueltos
          </Button>
        )}
        {buttons()}
      </div>
    </>
  );
}
