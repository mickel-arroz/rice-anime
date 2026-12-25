import { type ReactNode, useEffect, useRef } from "react";
import { isOnlyNew, type StartChoice, type StartPlan, startText } from "../episodio-inicio.ts";
import { focusIfLost } from "../focus.ts";
import { changeFailures, offlineSeguimiento } from "../messages.ts";
import type { SeguimientoChange } from "../seguimientos.ts";
import styles from "./SeguimientoActions.module.css";
import { Button } from "./ui/Button.tsx";

export type FollowMode =
  /** Todavía no se sabe si el Usuario lo sigue. */
  | { status: "unknown"; failed: boolean }
  | { status: "following" }
  /** `canFollow`: ya se ven sus Episodios, así que se puede elegir el de inicio. */
  | { status: "not-following"; canFollow: boolean }
  | { status: "choosing"; plan: StartPlan };

interface SeguimientoActionsProps {
  /** El nombre del Sitio de esa Ficha. */
  sitio: string;
  mode: FollowMode;
  /** El cambio que se está guardando, o que no se pudo guardar. */
  change: SeguimientoChange | undefined;
  offline: boolean;
  closeButton: ReactNode;
  onChoose: (choice: StartChoice) => void;
  onCancel: () => void;
  onFollow: (startEpisodio: number) => void;
  onUnfollow: () => void;
  onRetry: () => void;
}

/** El pie del Detalle: seguir el Anime, confirmar el Episodio de inicio o dejar de verlo. */
export function SeguimientoActions(props: SeguimientoActionsProps) {
  const { sitio, mode, change, offline, closeButton, onChoose, onCancel } = props;
  const mainButton = useRef<HTMLButtonElement>(null);
  const isSaving = change?.status === "saving";
  const isDisabled = offline || isSaving;
  const { status } = mode;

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
            Dejar de ver
          </Button>
        );
      case "not-following":
        return (
          mode.canFollow && (
            <Button
              ref={mainButton}
              variant="primary"
              disabled={isDisabled}
              onClick={() => onChoose("last")}
            >
              Estoy viendo
            </Button>
          )
        );
      case "choosing": {
        const { plan } = mode;
        const { start } = plan;
        const onlyNew = isOnlyNew(plan);
        const follow =
          onlyNew && plan.isFinished ? "Seguir solo los nuevos" : `Seguir desde el ${start}`;
        return (
          <>
            {plan.last !== null && (
              <Button
                variant="outline"
                disabled={isSaving || !plan.isComplete}
                onClick={() => onChoose(onlyNew ? "last" : "new")}
              >
                {onlyNew ? "Desde el último" : "Solo nuevos"}
              </Button>
            )}
            <Button
              ref={mainButton}
              variant="primary"
              disabled={isDisabled || start === null}
              onClick={() => start !== null && props.onFollow(start)}
            >
              {start === null ? "Elige un Episodio" : follow}
            </Button>
          </>
        );
      }
    }
  };

  return (
    <>
      {offline && <p>{offlineSeguimiento}</p>}
      {change?.status === "failed" && (
        <p role="alert" className={styles.failure}>
          {changeFailures[change.kind]}
        </p>
      )}
      {mode.status === "unknown" && mode.failed && !offline && (
        <p role="alert">No pudimos comprobar si ya sigues este Anime.</p>
      )}
      {/* Siempre está, aunque vacía: así los lectores de pantalla anuncian lo que cambie. */}
      <p role="status" className={styles.status}>
        {isSaving ? "Guardando…" : mode.status === "choosing" && startText(mode.plan, sitio)}
      </p>
      {mode.status !== "choosing" && closeButton}
      <div>
        {mode.status === "choosing" && (
          <Button variant="quiet" disabled={isSaving} onClick={onCancel}>
            Cancelar
          </Button>
        )}
        {buttons()}
      </div>
    </>
  );
}
