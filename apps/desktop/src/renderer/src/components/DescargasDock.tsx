import type { DescargasState } from "../../../shared/descargas.ts";
import { useEnCursoInfo } from "../descargas.ts";
import { countText, isFallida, lastDownloaded } from "../en-esta-pc.ts";
import { descargasFailure, downloadsOff } from "../messages.ts";
import { Button } from "./Button.tsx";
import { Casilla } from "./Casilla.tsx";
import styles from "./DescargasDock.module.css";
import { Skeleton } from "./Skeleton.tsx";

interface DescargasDockProps extends DescargasState {
  offline: boolean;
  /** jkanime pide la Verificación anti-bots. */
  needsVerification: boolean;
  /** El nombre del sistema: "Windows". */
  system: string;
  onOpen: () => void;
}

/** El pie de Descargas, siempre a la vista: qué baja o qué sigue, y cuánto hay en cola. */
export function DescargasDock(props: DescargasDockProps) {
  const { current, cola, terminadas, failed, offline, onOpen } = props;
  const info = useEnCursoInfo(current, props);
  if (!current && !cola && !failed && !offline) return <DescargasDockLoading />;
  const next = cola?.[0];
  const last = lastDownloaded(terminadas);
  const failedCount = terminadas.filter(isFallida).length;
  const count = cola?.reduce((sum, { episodios }) => sum + episodios.length, 0) ?? 0;
  const [number] = next?.episodios ?? [];
  return (
    <section
      className={`${styles.dock} ${info?.tone === "problem" ? styles.problem : ""}`}
      aria-label="Descargas"
    >
      {current && info ? (
        <>
          <Casilla
            number={current.number}
            state="downloading"
            percent={info.percent}
            isStart={current.number === current.startEpisodio}
            className={styles.cell}
          />
          <p>
            {info.tone === "problem" && info.isColaStopped ? (
              <>
                <strong>{info.warning}</strong> {info.stage}
              </>
            ) : (
              <>
                <strong>{current.title}</strong>
                <span className={styles.stage}>{info.short}</span>
              </>
            )}
          </p>
          <span role="status" className="visually-hidden">
            {info.announcement}
          </span>
        </>
      ) : next && number !== undefined ? (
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
        </>
      ) : (
        <>
          {cola && last ? (
            <Casilla number={last.number} state="downloaded" className={styles.cell} />
          ) : (
            <span className={styles.empty} aria-hidden="true" />
          )}
          {cola ? (
            <p>
              <strong>Al día</strong>{" "}
              {last
                ? `Lo último: ${last.title}, Episodio ${last.number}`
                : "Los Episodios nuevos de lo que sigues bajarán solos."}
            </p>
          ) : (
            <p>{descargasFailure}</p>
          )}
        </>
      )}
      {count > 0 && <span className={styles.count}>{countText("queued", count)}</span>}
      {failedCount > 0 && <span className={styles.failed}>{countText("failed", failedCount)}</span>}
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
