import type { Dispositivo } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import { dayText, momentText } from "../dates.ts";
import { Card } from "./Card.tsx";
import styles from "./DispositivoCard.module.css";

/** "Este Dispositivo": la computadora en la que corre la app. */
export function DispositivoCard({ dispositivo }: { dispositivo: Dispositivo }) {
  const now = useNow();

  return (
    <Card aria-labelledby="este-dispositivo">
      <h2 id="este-dispositivo" className={styles.title}>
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
    </Card>
  );
}

/** La hora actual, al día mientras la ventana sigue abierta. */
function useNow() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  return now;
}
