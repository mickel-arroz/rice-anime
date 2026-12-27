import type { DescargasState } from "../../../shared/descargas.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import { isFallida, lastDownloaded, stateCountText } from "../en-esta-pc.ts";
import { descargasFailure, downloadsOff } from "../messages.ts";
import { isWaiting, useEspera } from "../useEspera.ts";
import { Casilla } from "./Casilla.tsx";
import styles from "./DescargasDock.module.css";
import { Button } from "./ui/Button.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

interface DescargasDockProps extends DescargasState {
  /** Lo que se dice de la que está en curso. */
  enCurso: EnCursoInfo | null;
  /** Todavía se pregunta qué le toca a esta PC. */
  isColaPending: boolean;
  onOpen: () => void;
}

/** El pie de Descargas, siempre a la vista: qué baja o qué sigue, y cuánto hay en cola. */
export function DescargasDock(props: DescargasDockProps) {
  const { current, cola, apartados, terminadas, enCurso: info, isColaPending, onOpen } = props;
  const queued = cola?.flatMap(({ episodios, ...anime }) =>
    episodios.map((episodio) => ({ ...anime, ...episodio })),
  );
  // Uno que acaba de salir deja pasar a los demás.
  const next = queued?.find(({ readyAt }) => !isWaiting(readyAt)) ?? queued?.[0];
  const startsAt = useEspera(next?.readyAt);
  if (isColaPending) return <DescargasDockLoading />;
  const last = lastDownloaded(terminadas);
  const failedCount = terminadas.filter(isFallida).length;
  const count = queued?.length ?? 0;
  const [apartado] = apartados;
  /** Ya lo dice el pie entero. */
  const isOnlyApartados = !current && !next && apartado !== undefined;
  return (
    <section
      className={`${styles.dock} ${info?.isProblem ? styles.problem : ""}`}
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
            {info.isProblem && info.isColaStopped ? (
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
      ) : next ? (
        <>
          <Casilla
            number={next.number}
            state="queued"
            isStart={next.number === next.startEpisodio}
            className={styles.cell}
          />
          <p>
            <strong>{next.title}</strong>
            <span className={styles.stage}>
              {startsAt ? `Acaba de salir. Bajará a partir de las ${startsAt}` : "En cola"}
            </span>
          </p>
        </>
      ) : apartado ? (
        <>
          <Casilla
            number={apartado.number}
            state="apart"
            isStart={apartado.number === apartado.startEpisodio}
            className={styles.cell}
          />
          <p>
            <strong>
              {apartados.length === 1
                ? "1 Episodio te espera"
                : `${apartados.length} Episodios te esperan`}
            </strong>
            <span className={styles.stage}>No hay nada más en cola.</span>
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
      {count > 0 && <span className={styles.count}>{stateCountText("queued", count)}</span>}
      {apartado && !isOnlyApartados && (
        <span className={styles.apart}>{stateCountText("apart", apartados.length)}</span>
      )}
      {failedCount > 0 && (
        <span className={styles.failed}>{stateCountText("failed", failedCount)}</span>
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
      <Skeleton width={48} height={48} borderRadius={6} />
      <Skeleton width={200} height={16} />
    </div>
  );
}

interface DescargasOffDockProps {
  /** Lo que se le pidió a mano, o le quedaba, y no se pudo bajar. */
  failedCount: number;
  onOpen: () => void;
  onOpenAjustes: () => void;
}

/** El pie de Descargas cuando esta PC no descarga sola y no tiene nada pedido a mano. */
export function DescargasOffDock({ failedCount, onOpen, onOpenAjustes }: DescargasOffDockProps) {
  return (
    <section className={styles.dock} aria-label="Descargas">
      <span className={styles.empty} aria-hidden="true" />
      <p>
        <strong>{downloadsOff}</strong> Actívalo y los Episodios nuevos bajarán solos.
      </p>
      {failedCount > 0 && (
        <>
          <span className={styles.failed}>{stateCountText("failed", failedCount)}</span>
          <Button variant="secondary" onClick={onOpen}>
            Ver Descargas
          </Button>
        </>
      )}
      <Button variant="outline" onClick={onOpenAjustes}>
        Activar
      </Button>
    </section>
  );
}
