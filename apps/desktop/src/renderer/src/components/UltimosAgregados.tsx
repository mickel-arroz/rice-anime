import type { Sitio, UltimoAgregado } from "@rice-anime/shared";
import { keyOf } from "../../../shared/descargas.ts";
import type { SitiosState } from "../../../shared/sitios.ts";
import type { UltimosAgregadosState } from "../../../shared/ultimos-agregados.ts";
import { episodioLabel } from "../episodios.ts";
import { deRespaldoText } from "../ultimos-de-respaldo.ts";
import styles from "./UltimosAgregados.module.css";
import { AnimeCard, AnimeCardSkeleton } from "./ui/AnimeCard.tsx";
import { Button } from "./ui/Button.tsx";

interface UltimosAgregadosProps extends UltimosAgregadosState {
  /** Sin conexión con la API se ve lo último que cargó. */
  offline: boolean;
  sitios: SitiosState;
  /** Los que se usan, por prioridad. */
  activos: readonly Sitio[];
  onRetry: () => void;
  onOpen: (ultimo: UltimoAgregado) => void;
}

/** Los Episodios recientes del Sitio, como los dejó la última Revisión. Pulsar uno abre su Anime. */
export function UltimosAgregados(props: UltimosAgregadosProps) {
  const { ultimos, failed, offline, sitios, activos, onRetry, onOpen } = props;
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
  const deRespaldo = deRespaldoText(ultimos, sitios, activos);
  return (
    <div className={styles.column}>
      <Heading />
      {deRespaldo && <p>{deRespaldo}</p>}
      {ultimos.length === 0 ? (
        <p>Esta lista se llena con la primera Revisión, que empieza en unos minutos.</p>
      ) : (
        <ol aria-label="Últimos agregados">
          {ultimos.map((ultimo) => (
            <li key={keyOf(ultimo)}>
              <AnimeCard
                layout="compact"
                title={ultimo.title}
                imageUrl={ultimo.imageUrl}
                onOpen={() => onOpen(ultimo)}
              >
                <strong>
                  <span className="visually-hidden">, Episodio </span>
                  {episodioLabel(ultimo.number)}
                </strong>
              </AnimeCard>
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
          <li key={index}>
            <AnimeCardSkeleton layout="compact" />
          </li>
        ))}
      </ol>
    </div>
  );
}
