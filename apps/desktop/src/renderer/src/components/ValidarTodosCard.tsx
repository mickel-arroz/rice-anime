import { fichaKey, type Seguimiento } from "@rice-anime/shared";
import type { CarpetaRaiz } from "../../../shared/ajustes.ts";
import type { DescargasDeEstaPc } from "../../../shared/descargas.ts";
import {
  type AnimeValidado,
  noValidarTodos,
  type ValidarTodosState,
} from "../../../shared/validar.ts";
import { useSettled } from "../useSettled.ts";
import { validacionInfo } from "../validacion.ts";
import { animeInfo, canValidarTodos, faltanAhora, todosInfo } from "../validar-todos.ts";
import { FichaCover } from "./FichaCover.tsx";
import { BusyLabel } from "./ui/BusyLabel.tsx";
import { Button } from "./ui/Button.tsx";
import { Card } from "./ui/Card.tsx";
import { Icon } from "./ui/Icon.tsx";
import styles from "./ValidarTodosCard.module.css";

interface ValidarTodosCardProps {
  state: ValidarTodosState;
  offline: boolean;
  carpeta: CarpetaRaiz | null | undefined;
  /** `null` si no se conocen. */
  seguimientos: Seguimiento[] | null;
  /** Lo que hay ahora en esta PC, para no dar por perdido lo que ya se pidió. */
  descargas: DescargasDeEstaPc;
  system: string;
}

/** "Validar todos": busca en la Carpeta raíz lo que ya se tiene de cada Anime que se sigue. */
export function ValidarTodosCard(props: ValidarTodosCardProps) {
  const { state, offline, carpeta, seguimientos, descargas, system } = props;
  const seguidos = seguimientos?.length ?? null;
  const { canValidar, reason } = canValidarTodos({ offline, carpeta, seguidos });
  const isSearching = state.status === "searching";
  const total = (isSearching ? state.total : null) ?? seguidos ?? 0;
  // Mientras busca otra vez, lo de la última sigue a la vista.
  const shown = useSettled(state, isSearching) ?? noValidarTodos;
  return (
    <Card aria-labelledby="validar-todos">
      <div className={styles.row}>
        <h3 id="validar-todos">Validar lo que ya tienes</h3>
        <Button
          variant="secondary"
          disabled={isSearching || !canValidar}
          aria-describedby={reason ? "validar-todos-no" : undefined}
          onClick={() => window.riceAnime.validarTodos()}
        >
          <Icon name="validar" size={16} />
          <BusyLabel
            isBusy={isSearching}
            busy={isSearching && avanceText(state)}
            widest={`Buscando ${total} de ${total}`}
          >
            {shown.status === "done" ? "Validar otra vez" : "Validar todos"}
          </BusyLabel>
        </Button>
      </div>
      <p className={styles.text}>
        Busca en tu carpeta los Episodios de lo que sigues y los marca como descargados. No descarga
        ni borra nada.
      </p>
      {reason && !isSearching && (
        <p id="validar-todos-no" className={styles.text}>
          {reason}
        </p>
      )}
      {isSearching && (
        <p role="status" className="visually-hidden">
          {state.total === null ? "Buscando" : `Buscando: ${state.done} de ${state.total} Animes`}
        </p>
      )}
      <div className={styles.shown} aria-hidden={isSearching}>
        {shown.status === "done" ? (
          <Resultado
            {...shown}
            animes={shown.animes.map((anime) => faltanAhora(anime, seguimientos, descargas))}
            system={system}
          />
        ) : (
          <Estado status={shown.status} />
        )}
      </div>
    </Card>
  );
}

/** Cuántos van, en el botón. */
const avanceText = ({ done, total }: Extract<ValidarTodosState, { status: "searching" }>) =>
  total === null ? "Buscando" : `Buscando ${done} de ${total}`;

/** Por qué no se validó. */
function Estado({ status }: { status: Exclude<ValidarTodosState["status"], "done"> }) {
  switch (status) {
    case "idle":
    case "searching":
      return null;
    case "failed":
      return (
        <p role="alert" className={styles.problem}>
          No pudimos comprobar qué Animes sigues. Inténtalo de nuevo.
        </p>
      );
    case "offline":
      return (
        <p role="status" className={styles.text}>
          No buscamos en la carpeta que elegiste porque no había conexión. Cuando la haya, pulsa
          “Validar todos”.
        </p>
      );
  }
}

type ResultadoProps = Extract<ValidarTodosState, { status: "done" }> & { system: string };

function Resultado({ animes, total, problem, system }: ResultadoProps) {
  const stopped = problem && validacionInfo(problem, system);
  return (
    <>
      {stopped && (
        <p role="alert" className={styles.text}>
          <strong className={styles.problem}>{stopped.title}</strong> {stopped.text} Miramos{" "}
          {animes.length} de {total} Animes.
        </p>
      )}
      {animes.length > 0 && (
        <>
          <p role="status" className={styles.status}>
            {todosInfo(animes)}
          </p>
          <ul className={styles.animes} aria-label="Lo que encontramos">
            {animes.map((anime) => (
              <AnimeRow key={fichaKey(anime)} anime={anime} system={system} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function AnimeRow({ anime, system }: { anime: AnimeValidado; system: string }) {
  const { title, validacion } = anime;
  const { text, left } = animeInfo(validacion, system);
  return (
    <li className={styles.anime}>
      <FichaCover ficha={anime} />
      <div>
        <strong>{title}</strong>
        <p className={validacion.status === "done" ? undefined : styles.problem}>{text}</p>
      </div>
      {left && <span className={styles.left}>{left}</span>}
    </li>
  );
}
