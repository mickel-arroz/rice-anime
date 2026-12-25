import type { ActualizacionesState } from "../../../shared/actualizaciones.ts";
import { actualizacionText, releasePageLabel, useActualizaciones } from "../actualizaciones.ts";
import { useNow } from "../useNow.ts";
import styles from "./ActualizacionesCard.module.css";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { type EnCursoAhora, RestartToUpdate } from "./RestartToUpdate.tsx";
import { Skeleton } from "./Skeleton.tsx";
import { SteadyButton } from "./SteadyButton.tsx";

/** En Ajustes: la versión de la app, "Buscar actualizaciones" y en qué va la siguiente. */
export function ActualizacionesCard({ enCurso }: { enCurso: EnCursoAhora }) {
  const state = useActualizaciones();
  const status = state?.status.name;
  const isBusy =
    !status || ["checking", "downloading", "restarting", "unsupported"].includes(status);

  return (
    <Card aria-labelledby="actualizaciones">
      <div className={styles.head}>
        <div>
          <h3 id="actualizaciones">Actualizaciones</h3>
          {state ? (
            <p className={styles.version}>
              {status === "unsupported" ? "Versión de desarrollo" : `Versión ${state.version}`}
            </p>
          ) : (
            <Skeleton width={120} height={18} />
          )}
        </div>
        <Button
          variant="secondary"
          disabled={isBusy}
          onClick={() => window.riceAnime.checkActualizaciones()}
        >
          Buscar actualizaciones
        </Button>
      </div>
      {state && <Status state={state} />}
      {status === "ready" && <RestartToUpdate enCurso={enCurso} button={CardButton} />}
      {status === "available" && (
        <CardButton onClick={() => window.riceAnime.openReleasePage()}>
          {releasePageLabel}
        </CardButton>
      )}
    </Card>
  );
}

function Status({ state }: { state: ActualizacionesState }) {
  const now = useNow();
  const { status } = state;
  // La de ahora mismo: "ahora mismo" no puede ir por detrás de la búsqueda que acaba de terminar.
  const { title, text } = actualizacionText(state, status.name === "up-to-date" ? new Date() : now);
  const isFailure = status.name === "check-failed" || status.name === "download-failed";
  return (
    <>
      <p
        role={isFailure ? "alert" : "status"}
        className={`${styles.status} ${isFailure ? styles.failure : ""}`}
      >
        {title}
      </p>
      {status.name === "downloading" && (
        <span
          role="progressbar"
          className={styles.bar}
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={status.percent}
        >
          <span style={{ width: `${status.percent}%` }} />
        </span>
      )}
      <p className={styles.text}>{text}</p>
    </>
  );
}

/** Los de la tarjeta: a lo ancho de su texto, y el foco no se pierde si desaparecen. */
function CardButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <div className={styles.actions}>
      <SteadyButton variant="outline" onClick={onClick}>
        {children}
      </SteadyButton>
    </div>
  );
}
