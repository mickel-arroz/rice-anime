import { sitioPrincipal } from "@rice-anime/shared";
import type { TerminadaFallida } from "../en-esta-pc.ts";
import { falloInfo, nextTryText } from "../fallos.ts";
import { useRevision } from "../revision.ts";
import { useNow } from "../useNow.ts";
import { Casilla } from "./Casilla.tsx";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import styles from "./FallidasList.module.css";

interface FallidasListProps {
  fallidas: TerminadaFallida[];
  /** Si el Usuario sigue ese Anime, o todavía no se sabe. */
  isFollowed: (slug: string) => boolean;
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
          const { slug, title, number, startEpisodio, last } = fallida;
          const info = falloInfo(last, { system: context.system, sitio: sitioPrincipal.name });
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
              <DescargaButton
                slug={slug}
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
