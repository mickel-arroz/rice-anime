import styles from "./LosQueFaltan.module.css";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface LosQueFaltanProps {
  /** De menor a mayor. */
  numbers: number[];
  disabled: boolean;
  onAsk: () => void;
}

/** Cuántos Episodios le faltan a esta PC, cuáles, y el botón para pedirlos. */
export function LosQueFaltan({ numbers, disabled, onAsk }: LosQueFaltanProps) {
  const [first, last] = [numbers.at(0), numbers.at(-1)];
  if (first === undefined) return null;
  const isOne = numbers.length === 1;
  return (
    <div className={styles.faltan}>
      <p>
        <strong>
          {isOne
            ? "A esta PC le falta 1 Episodio"
            : `A esta PC le faltan ${numbers.length} Episodios`}
        </strong>{" "}
        {isOne ? `El ${first}` : `Del ${first} al ${last}`}, desde tu Episodio de inicio.
      </p>
      <SteadyButton variant="secondary" disabled={disabled} onClick={onAsk}>
        Descargar los que faltan aquí
      </SteadyButton>
    </div>
  );
}
