import type { ElegirSueltos } from "../elegir-sueltos.ts";
import { offlineSeguimiento } from "../messages.ts";
import { elegidosText } from "../sueltos.ts";
import styles from "./SueltosActions.module.css";
import { Button } from "./ui/Button.tsx";

interface SueltosActionsProps {
  sueltos: ElegirSueltos;
  /** Por qué no se pudieron pedir. */
  failure: string | null;
  offline: boolean;
  isAsking: boolean;
}

/** El pie del Detalle mientras se eligen Episodios sueltos: cuántos van, cuáles son, y pedirlos. */
export function SueltosActions({ sueltos, failure, offline, isAsking }: SueltosActionsProps) {
  const { elegidos } = sueltos;
  const isEmpty = elegidos.length === 0;
  const { count, which, confirm } = elegidosText(elegidos);
  return (
    <>
      {offline && <p>{offlineSeguimiento}</p>}
      {failure && (
        <p role="alert" className={styles.failure}>
          {failure}
        </p>
      )}
      <p role="status" className={styles.elegidos}>
        {isEmpty ? (
          "Ninguno elegido todavía."
        ) : (
          <>
            <strong>{count}</strong> {which}
          </>
        )}
      </p>
      <div>
        <Button variant="quiet" disabled={isAsking} onClick={sueltos.cancel}>
          Cancelar
        </Button>
        <Button
          variant="primary"
          disabled={isEmpty || offline || isAsking}
          onClick={sueltos.confirm}
        >
          {isEmpty ? "Elige algún Episodio" : confirm}
        </Button>
      </div>
    </>
  );
}
