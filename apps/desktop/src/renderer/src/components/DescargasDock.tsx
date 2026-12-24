import type { DescargasState } from "../../../shared/descargas.ts";
import { descargasFailure, downloadsOff } from "../messages.ts";
import { Button } from "./Button.tsx";
import { Casilla } from "./Casilla.tsx";
import styles from "./DescargasDock.module.css";
import { Skeleton } from "./Skeleton.tsx";

interface DescargasDockProps extends DescargasState {
  offline: boolean;
  onOpen: () => void;
}

/** El pie de Descargas, siempre a la vista: qué sigue, y cuánto hay en cola. */
export function DescargasDock({ cola, failed, offline, onOpen }: DescargasDockProps) {
  if (!cola && !failed && !offline) return <DescargasDockLoading />;
  const next = cola?.[0];
  const count = cola?.reduce((sum, { episodios }) => sum + episodios.length, 0) ?? 0;
  const [number] = next?.episodios ?? [];
  return (
    <section className={styles.dock} aria-label="Descargas">
      {next && number !== undefined ? (
        <>
          <Casilla
            number={number}
            state="queued"
            isStart={number === next.startEpisodio}
            className={styles.cell}
          />
          <p>
            <strong>{next.title}</strong>
            <span className={styles.stage}>En cola</span>
          </p>
          <span className={styles.count}>{count} en cola</span>
        </>
      ) : (
        <>
          <span className={styles.empty} aria-hidden="true" />
          {cola ? (
            <p>
              <strong>Al día</strong> Los Episodios nuevos de lo que sigues bajarán solos.
            </p>
          ) : (
            <p>{descargasFailure}</p>
          )}
        </>
      )}
      <Button variant="secondary" onClick={onOpen}>
        Ver Descargas
      </Button>
    </section>
  );
}

/** El hueco del pie mientras carga. */
export function DescargasDockLoading() {
  return (
    <div className={styles.dock} aria-hidden="true">
      <Skeleton width={48} height={48} borderRadius={4} />
      <Skeleton width={200} height={16} />
    </div>
  );
}

/** El pie de Descargas cuando esta PC no descarga. */
export function DescargasOffDock({ onOpenAjustes }: { onOpenAjustes: () => void }) {
  return (
    <section className={styles.dock} aria-label="Descargas">
      <span className={styles.empty} aria-hidden="true" />
      <p>
        <strong>{downloadsOff}</strong> Actívalo y los Episodios nuevos bajarán solos.
      </p>
      <Button variant="outline" onClick={onOpenAjustes}>
        Activar
      </Button>
    </section>
  );
}
