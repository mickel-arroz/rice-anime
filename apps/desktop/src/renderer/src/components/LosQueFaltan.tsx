import type { FichaRef } from "@rice-anime/shared";
import { useCarpetaRaiz } from "../ajustes.ts";
import { episodiosText, numbersSentence } from "../numeros.ts";
import { type ValidacionDeAnime, validacionAhora, validacionInfo } from "../validacion.ts";
import type { DescargasContext } from "./DescargaButton.tsx";
import styles from "./LosQueFaltan.module.css";
import { Icon } from "./ui/Icon.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface LosQueFaltanProps {
  ficha: FichaRef;
  /** De menor a mayor. */
  numbers: number[];
  /** El Episodio de inicio. */
  start: number;
  deValidar: ValidacionDeAnime;
  context: DescargasContext;
}

/**
 * Cuántos Episodios le faltan a esta PC de un Anime que sigue, cuáles, y los botones para buscarlos en el disco
 * o pedirlos. Al Validar, lo que encontró.
 */
export function LosQueFaltan(props: LosQueFaltanProps) {
  const { ficha, numbers, start, context } = props;
  const { offline, isAsking, system, askFaltan, chooseFolder } = context;
  const { validacion, validar, forget } = props.deValidar;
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
      ? validacionInfo(validacionAhora(validacion, ficha, start, context), system)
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
          onClick={() => validar()}
        >
          <Icon name="validar" size={16} />
          {status ? "Validar otra vez" : "Validar"}
        </SteadyButton>
        {isFolderProblem && (
          <SteadyButton
            variant="secondary"
            disabled={disabled}
            onClick={async () => {
              if (await chooseFolder()) await validar({ isFolderJustChosen: true });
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
  const which = numbersSentence(numbers);
  return {
    title: `A esta PC ${length === 1 ? "le falta" : "le faltan"} ${episodiosText(length)}`,
    text: `${which}, desde tu Episodio de inicio.`,
  };
}
