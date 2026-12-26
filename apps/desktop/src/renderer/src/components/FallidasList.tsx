import type { FichaRef } from "@rice-anime/shared";
import { keyOf } from "../../../shared/descargas.ts";
import type { TerminadaFallida } from "../en-esta-pc.ts";
import { falloInfo, nextTryText } from "../fallos.ts";
import { useRevision } from "../revision.ts";
import { useNow } from "../useNow.ts";
import { Casilla } from "./Casilla.tsx";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import { EpisodioLinks } from "./EpisodioLinks.tsx";
import styles from "./FallidasList.module.css";
import { ShortTitle } from "./ui/ShortTitle.tsx";

interface FallidasListProps {
  fallidas: TerminadaFallida[];
  /** Si el Usuario sigue ese Anime, o todavía no se sabe. */
  isFollowed: (ficha: FichaRef) => boolean;
  context: DescargasContext;
}

/** Las Descargas fallidas, con su motivo a la vista: es lo que puede pedir algo al Usuario. */
export function FallidasList({ fallidas, isFollowed, context }: FallidasListProps) {
  const revision = useRevision();
  const now = useNow();
  return (
    <section className={styles.section} aria-labelledby="fallidas">
      <h2 id="fallidas">Fallidas</h2>
      <p>{nextTryText(fallidas, isFollowed, revision, now)}</p>
      <ul>
        {fallidas.map((fallida) => {
          const { title, number, startEpisodio, last } = fallida;
          const info = falloInfo(last, context.system);
          return (
            <li key={keyOf(fallida)}>
              <Casilla
                number={number}
                state="failed"
                isStart={number === startEpisodio}
                className={styles.cell}
              />
              <div>
                <p>
                  <strong>
                    <ShortTitle>{title}</ShortTitle>
                  </strong>
                  <b>{info.title}.</b> {info.text}
                </p>
                <EpisodioLinks fichas={context.fichasDe(fallida, number)} number={number} />
              </div>
              <DescargaButton
                ficha={fallida}
                episodio={{ number, state: "failed", last }}
                context={context}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
