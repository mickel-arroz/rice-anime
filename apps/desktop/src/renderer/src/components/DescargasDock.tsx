import { downloadsOff } from "../messages.ts";
import { Button } from "./Button.tsx";
import styles from "./DescargasDock.module.css";

/** El pie de Descargas cuando esta PC no descarga. */
export function DescargasOffDock({ onOpenAjustes }: { onOpenAjustes: () => void }) {
  return (
    <section className={styles.dock} aria-label="Descargas">
      <span className={styles.empty} aria-hidden="true" />
      <p>
        <strong>{downloadsOff}</strong> Actívalo y los Episodios nuevos bajarán solos.
      </p>
      <Button variant="outline" onClick={onOpenAjustes}>
        Activar
      </Button>
    </section>
  );
}
