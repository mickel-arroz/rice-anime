import type { Sitio } from "@rice-anime/shared";
import type { NoDisponible } from "../../../shared/sitios.ts";
import { sitioProblems } from "../messages.ts";
import styles from "./SitioNotice.module.css";
import { Button } from "./ui/Button.tsx";

interface SitioNoticeProps {
  sitio: Sitio;
  problem: NoDisponible;
  /** Repite lo que falló. Solo se ofrece si el Sitio no respondió. */
  onRetry: () => void;
}

/** Ocupa el lugar de lo que no se pudo leer en vivo de un Sitio: una búsqueda o un detalle. */
export function SitioNotice({ sitio, problem, onRetry }: SitioNoticeProps) {
  const { title, text } = sitioProblems(sitio.name)[problem];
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
        <Button variant="primary" onClick={() => window.riceAnime.openVerification(sitio.id)}>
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
