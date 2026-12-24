import type { AnimeEnCola } from "@rice-anime/shared";
import { useState } from "react";
import { CasillaButton, CasillaLegend } from "./Casilla.tsx";
import styles from "./DescargasBoard.module.css";

interface DescargasBoardProps {
  cola: AnimeEnCola[];
  onOpenAnime: (anime: AnimeEnCola) => void;
}

/** El tablero: una fila por Anime. Pulsar una casilla dice, bajo su fila, qué es de ese Episodio. */
export function DescargasBoard({ cola, onOpenAnime }: DescargasBoardProps) {
  const [selected, setSelected] = useState<{ slug: string; number: number } | null>(null);
  return (
    <div className={styles.board}>
      <ul>
        {cola.map((anime) => {
          const { slug, title, startEpisodio, episodios } = anime;
          // Puede salir de la cola mientras está elegido.
          const number =
            selected?.slug === slug && episodios.includes(selected.number) ? selected.number : null;
          return (
            <li key={slug} className={styles.row}>
              <div>
                <h3>
                  <button type="button" onClick={() => onOpenAnime(anime)}>
                    {title}
                  </button>
                </h3>
                {episodios.length} en cola
              </div>
              <div className={styles.cells}>
                {episodios.map((episodio) => (
                  <CasillaButton
                    key={episodio}
                    number={episodio}
                    state="queued"
                    isStart={episodio === startEpisodio}
                    isSelected={episodio === number}
                    onSelect={() => setSelected({ slug, number: episodio })}
                  />
                ))}
              </div>
              {number !== null && (
                <p className={styles.inspect} role="status">
                  <strong>Episodio {number}. En cola</strong> Baja en cuanto terminen los
                  anteriores.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <CasillaLegend states={["queued"]} />
    </div>
  );
}
