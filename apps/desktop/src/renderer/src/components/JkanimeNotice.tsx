import { type JkanimeProblem, jkanimeProblems } from "../messages.ts";
import styles from "./JkanimeNotice.module.css";
import { Button } from "./ui/Button.tsx";

interface JkanimeNoticeProps {
  problem: JkanimeProblem;
  /** Repite lo que falló. Solo se ofrece si jkanime no respondió. */
  onRetry: () => void;
}

/** Ocupa el lugar de lo que no se pudo leer en vivo de jkanime: una búsqueda o un detalle. */
export function JkanimeNotice({ problem, onRetry }: JkanimeNoticeProps) {
  const { title, text } = jkanimeProblems[problem];
  const needsAction = problem === "verification";
  return (
    <section
      className={`${styles.notice} ${needsAction ? styles.needsAction : ""}`}
      role="alert"
      aria-label={title}
    >
      <h2>{title}</h2>
      <p>{text}</p>
      {needsAction && (
        <Button variant="primary" onClick={() => window.riceAnime.openVerification()}>
          Pasar verificación
        </Button>
      )}
      {problem === "unresponsive" && (
        <Button variant="outline" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </section>
  );
}
