import type { DescargaEnCurso } from "../../../shared/descargas.ts";
import { enCursoInfo } from "../descarga-en-curso.ts";
import { Button } from "./Button.tsx";
import { Casilla } from "./Casilla.tsx";
import styles from "./DescargaEnCursoCard.module.css";

interface DescargaEnCursoCardProps {
  current: DescargaEnCurso;
  needsVerification: boolean;
}

/** La Descarga en curso, en grande. */
export function DescargaEnCursoCard({ current, needsVerification }: DescargaEnCursoCardProps) {
  const info = enCursoInfo(current, needsVerification);
  return (
    <section
      className={`${styles.card} ${info.warning ? styles.needs : ""}`}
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
        <h2>{current.title}</h2>
        {info.warning && <p className={styles.warning}>{info.warning}</p>}
        <p className={styles.stage}>{info.stage}</p>
        <p>{info.text}</p>
      </div>
      <span role="status" className="visually-hidden">
        {info.announcement}
      </span>
      {info.warning && (
        <Button variant="primary" onClick={() => window.riceAnime.openVerification()}>
          Pasar verificación
        </Button>
      )}
    </section>
  );
}
