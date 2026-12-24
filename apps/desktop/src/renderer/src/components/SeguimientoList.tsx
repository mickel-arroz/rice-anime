import { isSpecial, nextEpisodio, type Seguimiento } from "@rice-anime/shared";
import { momentText } from "../dates.ts";
import { episodioLabel } from "../episodios.ts";
import { useNow } from "../useNow.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import { EmptyEpisodioGrid } from "./EpisodioGrid.tsx";
import styles from "./SeguimientoList.module.css";
import { Skeleton } from "./Skeleton.tsx";

interface SeguimientoListProps {
  seguimientos: Seguimiento[];
  onOpen: (seguimiento: Seguimiento) => void;
}

/** Los Animes que el Usuario está viendo. Pulsar uno abre su detalle. */
export function SeguimientoList({ seguimientos, onOpen }: SeguimientoListProps) {
  const now = useNow();
  if (seguimientos.length === 0) return <NoSeguimientos />;
  return (
    <ul className={styles.list}>
      {seguimientos.map((seguimiento) => (
        <li key={seguimiento.slug}>
          <button type="button" className={styles.row} onClick={() => onOpen(seguimiento)}>
            <span className={styles.cover}>
              <AnimeImage url={seguimiento.imageUrl} />
            </span>
            <span className={styles.text}>
              <strong>{seguimiento.title}</strong>
              <small>
                Desde el {seguimiento.startEpisodio}. {lastText(seguimiento, now)}
              </small>
              <RecentEpisodios {...seguimiento} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function lastText({ lastEpisodio }: Seguimiento, now: Date) {
  if (!lastEpisodio) return "Todavía no tiene Episodios";
  const detected = momentText(new Date(lastEpisodio.detectedAt), now).toLowerCase();
  return `Último conocido: ${lastEpisodio.number}, ${detected}`;
}

/** Los últimos Episodios y el próximo. Es un dibujo: lo importante ya lo dice el texto. */
function RecentEpisodios({ startEpisodio, lastEpisodio, recentEpisodios }: Seguimiento) {
  const next = nextEpisodio(lastEpisodio?.number ?? null);
  return (
    <span className={styles.cells} aria-hidden="true">
      {recentEpisodios.map((number) => {
        const classes = [
          isSpecial(number) && styles.special,
          number >= startEpisodio && styles.included,
          number === startEpisodio && styles.start,
        ];
        return (
          <span key={number} className={classes.filter(Boolean).join(" ")}>
            {episodioLabel(number)}
          </span>
        );
      })}
      <span className={`${styles.upcoming} ${startEpisodio >= next ? styles.startNext : ""}`}>
        {episodioLabel(next)}
      </span>
    </span>
  );
}

function NoSeguimientos() {
  return (
    <div className={styles.empty}>
      <EmptyEpisodioGrid />
      <h2>Todavía no sigues ningún Anime</h2>
      <p>Escribe un nombre en el buscador de arriba, ábrelo y márcalo como “Estoy viendo”.</p>
    </div>
  );
}

const skeletons = Array.from({ length: 5 }, (_, index) => index);

/** El hueco de la lista mientras carga. Quien lo usa anuncia la carga. */
export function SeguimientoListLoading() {
  return (
    <div className={styles.list}>
      {skeletons.map((index) => (
        <div key={index} className={styles.row}>
          <Skeleton width={76} height={104} />
          <span className={styles.text}>
            <Skeleton width="55%" height={18} />
            <Skeleton width="35%" height={13} />
            <Skeleton height={34} />
          </span>
        </div>
      ))}
    </div>
  );
}
