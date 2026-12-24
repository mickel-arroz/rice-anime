import type { ReactNode } from "react";
import type { DescargaFallida } from "../../../shared/descargas.ts";
import { durationText } from "../dates.ts";
import { falloInfo } from "../fallos.ts";
import { useRevision } from "../revision.ts";
import { useNow } from "../useNow.ts";
import { Casilla } from "./Casilla.tsx";
import styles from "./FallidasList.module.css";

interface FallidasListProps {
  fallidas: DescargaFallida[];
  system: string;
  /** El botón de cada una, si hay algo que hacer. */
  actionOf: (fallida: DescargaFallida) => ReactNode;
}

/** Las Descargas fallidas, con su motivo a la vista: es lo que puede pedir algo al Usuario. */
export function FallidasList({ fallidas, system, actionOf }: FallidasListProps) {
  return (
    <section className={styles.section} aria-labelledby="fallidas">
      <h2 id="fallidas">Fallidas</h2>
      <p>{useNextTry()}</p>
      <ul>
        {fallidas.map((fallida) => {
          const { slug, title, number, startEpisodio } = fallida;
          const info = falloInfo(fallida, system);
          return (
            <li key={`${slug}/${number}`}>
              <Casilla
                number={number}
                state="failed"
                isStart={number === startEpisodio}
                className={styles.cell}
              />
              <p>
                <strong>{title}</strong>
                <b>{info.title}.</b> {info.text}
              </p>
              {actionOf(fallida)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Cuándo se intentan otra vez. */
function useNextTry() {
  const revision = useRevision();
  const now = useNow();
  const again = "Se intentan otra vez después de la próxima Revisión";
  if (!revision) return `${again}.`;
  const left = revision.nextAt ? Date.parse(revision.nextAt) - now.getTime() : 0;
  return left > 0 ? `${again}, en ${durationText(left)}.` : `${again}, que ya toca.`;
}
