import { alliText, isDownloadedIn, type OtroDispositivo } from "../otros-dispositivos.ts";
import { useNow } from "../useNow.ts";
import { Marca } from "./Casilla.tsx";
import styles from "./OtrosDispositivos.module.css";
import { Skeleton } from "./ui/Skeleton.tsx";

const names = new Intl.ListFormat("es");

/** En qué otros Dispositivos está un Episodio: "Laptop y PC del cuarto". Vacío si en ninguno. */
export const otrosNames = (otros: OtroDispositivo[], number: number) =>
  names.format(otros.filter((otro) => isDownloadedIn(otro, number)).map(({ name }) => name));

/** Qué marca de las casillas es de cada Dispositivo. */
export function MarcasLegend({ otros }: { otros: OtroDispositivo[] }) {
  return (
    <p className={styles.legend} aria-hidden="true">
      {otros.map(({ id, name }) => (
        <span key={id}>
          <span className={styles.sample}>
            {otros.map((otro) => (
              <Marca key={otro.id} isFilled={otro.id === id} />
            ))}
          </span>
          Descargado en {name}
        </span>
      ))}
    </p>
  );
}

/** Qué pasó con un Episodio en cada otro Dispositivo. */
export function OtrosDispositivosList(props: { otros: OtroDispositivo[]; number: number }) {
  const { otros, number } = props;
  const now = useNow();
  return (
    <ul className={styles.list} aria-label="En tus otros Dispositivos">
      {otros.map((otro) => {
        const { text, isFailed } = alliText(otro, number, now);
        return (
          <li key={otro.id}>
            <strong>{otro.name}</strong>
            {otro.episodios.status === "loading" ? (
              <Skeleton width={160} height={14} />
            ) : (
              <span className={isFailed ? styles.failed : undefined}>{text}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
