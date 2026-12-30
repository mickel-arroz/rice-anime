import type { SitioId } from "@rice-anime/shared";
import { type SinSitio, sinSitioText } from "../../../shared/sin-sitio.ts";
import styles from "./SinSitioText.module.css";
import { Button } from "./ui/Button.tsx";

interface SinSitioTextProps {
  sinSitio: SinSitio;
  /** Dónde se puede emparejar a mano. `null` si ya tiene su Ficha en todos. */
  en: SitioId | null;
  offline: boolean;
  onElegir: (sitio: SitioId) => void;
}

/** Por qué no se puede descargar más de un Anime por ahora, y qué se puede hacer. */
export const SinSitioText = ({ sinSitio, en, offline, onElegir }: SinSitioTextProps) => (
  <p className={styles.text}>
    <span className={styles.alert}>No se puede descargar más por ahora.</span>{" "}
    {sinSitioText(sinSitio)}
    {en && (
      <>
        {" "}
        <Button variant="link" disabled={offline} onClick={() => onElegir(en)}>
          Emparejar a mano
        </Button>
      </>
    )}
  </p>
);
