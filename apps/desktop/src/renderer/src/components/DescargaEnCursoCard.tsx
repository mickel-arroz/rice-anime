import { type FichaRef, fichaKey } from "@rice-anime/shared";
import type { ReactNode } from "react";
import type { DescargaEnCurso } from "../../../shared/descargas.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import { Casilla } from "./Casilla.tsx";
import styles from "./DescargaEnCursoCard.module.css";
import { EpisodioLinks } from "./EpisodioLinks.tsx";
import { Button } from "./ui/Button.tsx";
import { ShortTitle } from "./ui/ShortTitle.tsx";

interface DescargaEnCursoCardProps {
  current: DescargaEnCurso;
  info: EnCursoInfo;
  /** Las Fichas de su Anime. */
  fichas: FichaRef[];
  action: ReactNode;
  onOpenAnime: (anime: DescargaEnCurso) => void;
}

/** La Descarga en curso, en grande. */
export function DescargaEnCursoCard(props: DescargaEnCursoCardProps) {
  const { current, info, fichas, action, onOpenAnime } = props;
  return (
    <section
      className={`${styles.card} ${info.isProblem ? styles.problem : ""}`}
      aria-label="Descarga en curso"
    >
      <Casilla
        number={current.number}
        state="downloading"
        percent={info.percent}
        isStart={current.number === current.startEpisodio}
        className={styles.cell}
      />
      <div className={styles.text}>
        <h2 className="plain-title">
          {/* Si pasa a ser el de otro Anime no conserva el foco: quien lo tenía no iba a abrir ese. */}
          <Button key={fichaKey(current)} variant="plain" onClick={() => onOpenAnime(current)}>
            <ShortTitle>{current.title}</ShortTitle>
          </Button>
        </h2>
        {info.warning && <p className={styles.warning}>{info.warning}</p>}
        <p className={styles.stage}>{info.stage}</p>
        <p>{info.text}</p>
        <EpisodioLinks fichas={fichas} number={current.number} />
      </div>
      <span role="status" className="visually-hidden">
        {info.announcement}
      </span>
      <div className={styles.actions}>{action}</div>
    </section>
  );
}
