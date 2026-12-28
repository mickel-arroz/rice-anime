import {
  type ActualizacionesState,
  isUpdating,
  versionNueva,
} from "../../../shared/actualizaciones.ts";
import { actualizacionText, useActualizaciones } from "../actualizaciones.ts";
import { useNow } from "../useNow.ts";
import { useSettled } from "../useSettled.ts";
import styles from "./ActualizacionesCard.module.css";
import { type DescargaQueSeDetiene, UpdateAction } from "./UpdateAction.tsx";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Button } from "./ui/Button.tsx";
import { Card } from "./ui/Card.tsx";
import { QuietLoading } from "./ui/QuietLoading.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

/** En Ajustes: la versión de la app, "Buscar actualizaciones" y en qué va la siguiente. */
export function ActualizacionesCard({ seDetiene }: { seDetiene: DescargaQueSeDetiene }) {
  const state = useActualizaciones();
  const isUnsupported = state?.status.name === "unsupported";
  const canSearch = state && !isUnsupported && !isUpdating(state.status);
  const isChecking = state?.status.name === "checking";
  // Mientras se busca otra vez, lo de la última sigue a la vista.
  const shown = useSettled(state, isChecking) ?? state;
  const news = shown && versionNueva(shown.status)?.name;

  return (
    <Card aria-labelledby="actualizaciones">
      <div className={styles.head}>
        <div>
          <h3 id="actualizaciones">Actualizaciones</h3>
          {state ? (
            <p className={styles.version}>
              {isUnsupported ? "Versión de desarrollo" : `Versión ${state.version}`}
            </p>
          ) : (
            <Skeleton width={120} height={18} />
          )}
        </div>
        <Button
          variant="secondary"
          disabled={!canSearch}
          onClick={() => window.riceAnime.checkActualizaciones()}
        >
          <BusyLabel isBusy={isChecking} busy="Buscando">
            Buscar actualizaciones
          </BusyLabel>
        </Button>
      </div>
      {shown && <Status state={shown} isChecking={isChecking} />}
      {news && <UpdateAction name={news} seDetiene={seDetiene} button={CardButton} />}
    </Card>
  );
}

function Status({ state, isChecking }: { state: ActualizacionesState; isChecking: boolean }) {
  useNow();
  // La de ahora mismo: la del último aviso puede ir por detrás de la búsqueda que acaba de terminar.
  const { title, text, isFailure, warning } = actualizacionText(state, new Date());
  const { status } = state;
  return (
    <>
      <p
        role={isFailure && !isChecking ? "alert" : "status"}
        className={`${styles.status} ${isFailure ? styles.failure : ""}`}
      >
        <QuietLoading loading={isChecking && "Buscando actualizaciones"}>{title}</QuietLoading>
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
      {warning && (
        <p role="alert" className={`${styles.text} ${styles.failure}`}>
          {warning}
        </p>
      )}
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
