import { isSpecial, nextEpisodio, type Seguimiento } from "@rice-anime/shared";
import { momentText } from "../dates.ts";
import { type EnEstaPc, enEstaPcByAnime, type Fuentes } from "../en-esta-pc.ts";
import { useNow } from "../useNow.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import { Casilla } from "./Casilla.tsx";
import { EmptyEpisodioGrid } from "./EpisodioGrid.tsx";
import styles from "./SeguimientoList.module.css";
import { Skeleton } from "./Skeleton.tsx";

interface SeguimientoListProps {
  seguimientos: Seguimiento[];
  descargas: Fuentes;
  /** Cuánto lleva la que baja, de 0 a 100, si se sabe. */
  percent: number | null;
  onOpen: (seguimiento: Seguimiento) => void;
}

/** Los Animes que el Usuario está viendo. Pulsar uno abre su detalle. */
export function SeguimientoList(props: SeguimientoListProps) {
  const { seguimientos, descargas, percent, onOpen } = props;
  const now = useNow();
  if (seguimientos.length === 0) return <NoSeguimientos />;
  const ofAnime = enEstaPcByAnime(descargas);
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
              <RecentEpisodios
                seguimiento={seguimiento}
                enPc={ofAnime(seguimiento.slug)}
                percent={percent}
              />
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

interface RecentEpisodiosProps {
  seguimiento: Seguimiento;
  enPc: ReadonlyMap<number, EnEstaPc>;
  percent: number | null;
}

/** Los últimos Episodios y el próximo. Es un dibujo: lo importante ya lo dice el texto. */
function RecentEpisodios({ seguimiento, enPc, percent }: RecentEpisodiosProps) {
  const { startEpisodio, lastEpisodio, recentEpisodios } = seguimiento;
  const next = nextEpisodio(lastEpisodio?.number ?? null);
  return (
    <span className={styles.cells} aria-hidden="true">
      {recentEpisodios.map((number) => (
        <Casilla
          key={number}
          number={number}
          state={enPc.get(number)?.state ?? (isSpecial(number) ? "special" : "off")}
          percent={percent}
          isStart={number === startEpisodio}
          className={isSpecial(number) ? styles.special : undefined}
        />
      ))}
      {/* Si es además el de inicio, es "solo nuevos". */}
      <Casilla number={next} state="upcoming" isStart={startEpisodio >= next} />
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
