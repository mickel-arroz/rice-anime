import type { Dispositivo } from "@rice-anime/shared";
import { useCarpetaRaiz } from "../ajustes.ts";
import { dayText, momentText } from "../dates.ts";
import { useNow } from "../useNow.ts";
import styles from "./DispositivoCard.module.css";
import { Button } from "./ui/Button.tsx";
import { Card } from "./ui/Card.tsx";

interface DispositivoCardProps {
  dispositivo: Dispositivo;
  onOpenAjustes: () => void;
  onOpenDispositivos: () => void;
}

/** "Este Dispositivo": la computadora en la que corre la app. */
export function DispositivoCard(props: DispositivoCardProps) {
  const { dispositivo, onOpenAjustes, onOpenDispositivos } = props;
  const now = useNow();
  const carpeta = useCarpetaRaiz();
  const downloadsText = () => {
    if (dispositivo.downloadsSince === null) return "No descarga episodios";
    return carpeta ? `Descarga en ${carpeta.path}` : "Descarga episodios";
  };

  return (
    <Card aria-labelledby="este-dispositivo">
      <h2 id="este-dispositivo" className={`plain-title ${styles.title}`}>
        Este Dispositivo
      </h2>
      <p className={styles.name}>{dispositivo.name}</p>
      <dl className={styles.details}>
        <dt>Sistema</dt>
        <dd>{dispositivo.os}</dd>
        <dt>Vinculado</dt>
        <dd>{dayText(new Date(dispositivo.linkedAt), now)}</dd>
        <dt>Última vez visto</dt>
        <dd>{momentText(new Date(dispositivo.lastSeenAt), now)}</dd>
      </dl>
      <p className={styles.downloads}>{downloadsText()}</p>
      <Button variant="secondary" onClick={onOpenAjustes}>
        Ajustes
      </Button>
      <Button variant="secondary" onClick={onOpenDispositivos}>
        Dispositivos
      </Button>
    </Card>
  );
}
