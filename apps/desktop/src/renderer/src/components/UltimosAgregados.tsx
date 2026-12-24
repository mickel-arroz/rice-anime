import type { UltimoAgregado } from "@rice-anime/shared";
import type { UltimosAgregadosState } from "../../../shared/ultimos-agregados.ts";
import { episodioLabel } from "../episodios.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import { Button } from "./Button.tsx";
import { Skeleton } from "./Skeleton.tsx";
import styles from "./UltimosAgregados.module.css";

interface UltimosAgregadosProps extends UltimosAgregadosState {
  /** Sin conexión con la API se ve lo último que cargó. */
  offline: boolean;
  onRetry: () => void;
  onOpen: (ultimo: UltimoAgregado) => void;
}

/** Los Episodios recientes de jkanime, como los dejó la última Revisión. Pulsar uno abre su Anime. */
export function UltimosAgregados(props: UltimosAgregadosProps) {
  const { ultimos, failed, offline, onRetry, onOpen } = props;
  if (!ultimos) {
    if (!failed && !offline) {
      return (
        <div aria-busy="true">
          <p role="status" className="visually-hidden">
            Cargando los Últimos agregados
          </p>
          <UltimosAgregadosLoading />
        </div>
      );
    }
    return (
      <div className={styles.column}>
        <Heading />
        <p role="alert">No pudimos cargar los Últimos agregados.</p>
        <Button variant="outline" onClick={onRetry}>
          Reintentar
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.column}>
      <Heading />
      {ultimos.length === 0 ? (
        <p>Esta lista se llena con la primera Revisión de jkanime, que empieza en unos minutos.</p>
      ) : (
        <ol aria-label="Últimos agregados">
          {ultimos.map((ultimo) => (
            <li key={`${ultimo.slug}/${ultimo.number}`}>
              <button type="button" className={styles.item} onClick={() => onOpen(ultimo)}>
                <span className={styles.thumb}>
                  <AnimeImage url={ultimo.imageUrl} />
                </span>
                <span className={styles.title}>{ultimo.title}</span>
                <strong>
                  <span className="visually-hidden">, Episodio </span>
                  {episodioLabel(ultimo.number)}
                </strong>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const Heading = () => <h2>Últimos agregados</h2>;

const skeletons = Array.from({ length: 5 }, (_, index) => index);

/** El hueco de la lista mientras carga. Quien lo pinta anuncia la carga. */
export function UltimosAgregadosLoading() {
  return (
    <div className={styles.column}>
      <Heading />
      <ol aria-hidden="true">
        {skeletons.map((index) => (
          <li key={index} className={styles.item}>
            <Skeleton width={72} height={44} />
            <Skeleton width={130} height={14} />
          </li>
        ))}
      </ol>
    </div>
  );
}
