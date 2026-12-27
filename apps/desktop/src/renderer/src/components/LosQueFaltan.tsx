import type { FichaRef } from "@rice-anime/shared";
import { useCarpetaRaiz } from "../ajustes.ts";
import { numbersText, useValidacion, validacionInfo } from "../validacion.ts";
import type { DescargasContext } from "./DescargaButton.tsx";
import styles from "./LosQueFaltan.module.css";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface LosQueFaltanProps {
  ficha: FichaRef;
  /** De menor a mayor. */
  numbers: number[];
  context: DescargasContext;
}

/**
 * Cuántos Episodios le faltan a esta PC de un Anime que sigue, cuáles, y los botones para buscarlos en el disco
 * o pedirlos. Al Validar, lo que encontró.
 */
export function LosQueFaltan({ ficha, numbers, context }: LosQueFaltanProps) {
  const { offline, isAsking, system, askFaltan, chooseFolder } = context;
  const { validacion, validar, forget } = useValidacion(ficha);
  const carpeta = useCarpetaRaiz();
  if (numbers.length === 0 && !validacion) return null;
  const isSearching = validacion === "searching";
  const status = isSearching ? undefined : validacion?.status;
  const isProblem = status !== undefined && status !== "done";
  const isFolderProblem = status === "no-folder" || status === "unreadable";
  const disabled = offline || isAsking || isSearching;
  const { title, text } = isSearching
    ? { title: "Buscando en tu carpeta", text: carpeta?.path }
    : validacion
      ? validacionInfo(validacion, numbers, system)
      : faltanInfo(numbers);
  return (
    <div className={styles.faltan}>
      <p role={isProblem ? "alert" : validacion ? "status" : undefined}>
        <strong className={isProblem ? styles.problem : undefined}>{title}</strong> {text}
      </p>
      <div className={styles.buttons}>
        <SteadyButton
          variant={status === "done" ? "quiet" : "secondary"}
          title="Busca en tu carpeta los que ya tengas. No descarga nada."
          disabled={disabled}
          onClick={validar}
        >
          <ScanIcon />
          {status ? "Validar otra vez" : "Validar"}
        </SteadyButton>
        {isFolderProblem && (
          <SteadyButton
            variant="secondary"
            disabled={disabled}
            onClick={async () => {
              if (await chooseFolder()) await validar();
            }}
          >
            {carpeta ? "Cambiar carpeta" : "Elegir carpeta"}
          </SteadyButton>
        )}
        {numbers.length > 0 && (
          <SteadyButton
            variant="secondary"
            disabled={disabled}
            onClick={() => {
              forget();
              askFaltan(ficha);
            }}
          >
            Descargar los que faltan aquí
          </SteadyButton>
        )}
      </div>
    </div>
  );
}

function faltanInfo(numbers: number[]) {
  const { length } = numbers;
  const which = numbersText(numbers).replace(/^./, (first) => first.toUpperCase());
  return {
    title: `A esta PC ${length === 1 ? "le falta 1 Episodio" : `le faltan ${length} Episodios`}`,
    text: `${which}, desde tu Episodio de inicio.`,
  };
}

/** Un visor con una marca. */
function ScanIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" className={styles.icon}>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8.5 12l2.5 2.5 4.5-5" />
    </svg>
  );
}
