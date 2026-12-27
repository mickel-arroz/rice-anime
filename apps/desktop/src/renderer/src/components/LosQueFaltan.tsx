import type { FichaRef } from "@rice-anime/shared";
import { useCarpetaRaiz } from "../ajustes.ts";
import { episodiosText, numbersSentence } from "../numeros.ts";
import { type ValidacionDeAnime, validacionAhora, validacionInfo } from "../validacion.ts";
import type { DescargasContext } from "./DescargaButton.tsx";
import styles from "./LosQueFaltan.module.css";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Icon } from "./ui/Icon.tsx";
import { QuietLoading } from "./ui/QuietLoading.tsx";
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
 * o pedirlos. Al Validar, lo que encontró; mientras busca, sigue lo que había y solo lo dice el botón.
 */
export function LosQueFaltan(props: LosQueFaltanProps) {
  const { ficha, numbers, start, context } = props;
  const { offline, isAsking, system, askFaltan, chooseFolder } = context;
  const { validacion, isSearching, validar, forget } = props.deValidar;
  const carpeta = useCarpetaRaiz();
  const searching = isSearching && "Buscando en tu carpeta";
  if (numbers.length === 0 && !validacion) {
    return (
      searching && (
        <p role="status" className="visually-hidden">
          {searching}
        </p>
      )
    );
  }
  const status = validacion?.status;
  const isProblem = status !== undefined && status !== "done";
  const isFolderProblem = status === "no-folder" || status === "unreadable";
  const disabled = offline || isAsking || isSearching;
  const { title, text } = validacion
    ? validacionInfo(validacionAhora(validacion, ficha, start, context), system)
    : faltanInfo(numbers);
  const role = isProblem ? "alert" : validacion ? "status" : undefined;
  return (
    <div className={styles.faltan}>
      <p role={isSearching ? "status" : role}>
        <QuietLoading loading={searching}>
          <strong className={isProblem ? styles.problem : undefined}>{title}</strong> {text}
        </QuietLoading>
      </p>
      <div className={styles.buttons}>
        <SteadyButton
          variant={status === "done" ? "quiet" : "secondary"}
          title="Busca en tu carpeta los que ya tengas. No descarga nada."
          disabled={disabled}
          onClick={() => validar()}
        >
          <Icon name="validar" size={16} />
          <BusyLabel isBusy={isSearching} busy="Buscando">
            {status ? "Validar otra vez" : "Validar"}
          </BusyLabel>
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
