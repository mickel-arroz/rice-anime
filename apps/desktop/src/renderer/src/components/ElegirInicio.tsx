import { type FichaRef, sitioOf } from "@rice-anime/shared";
import { type ReactNode, useEffect, useRef } from "react";
import type { AnimeVisto } from "../../../shared/sitios.ts";
import { isOnlyNew, restartText, type StartChoice, type StartPlan } from "../episodio-inicio.ts";
import { focusIfLost } from "../focus.ts";
import { offlineSeguimiento } from "../messages.ts";
import { AnimeHeader, StartQuestion } from "./AnimeHeader.tsx";
import { countText, StartPanel } from "./EpisodioPanel.tsx";
import { Button } from "./ui/Button.tsx";
import { SidePanelContent } from "./ui/SidePanel.tsx";

interface ElegirInicioProps {
  /** La Ficha elegida, y lo que se leyó de ella. */
  ficha: FichaRef;
  anime: AnimeVisto;
  plan: StartPlan;
  /** El que tiene hasta ahora. */
  start: number;
  /** Ese no existe, ni se espera: sigue solo los nuevos de un Anime finalizado. */
  isSoloNuevos: boolean;
  /** El aviso de que no se guardó, si lo hay. */
  failure: ReactNode;
  isDownloading: boolean;
  isSaving: boolean;
  offline: boolean;
  onChoose: (choice: StartChoice) => void;
  onBack: () => void;
  onSave: (start: number) => void;
}

/** La Ficha elegida no llega al Episodio de inicio: antes de guardarla se elige otra vez. */
export function ElegirInicio(props: ElegirInicioProps) {
  const { ficha, anime, plan, isSaving, offline, onChoose, onBack, onSave } = props;
  const { name } = sitioOf(ficha.sitio);
  const back = useRef<HTMLButtonElement>(null);
  // El foco va a las casillas, si las hay.
  useEffect(() => focusIfLost(back), []);
  const last = anime.episodios.at(-1)?.number;
  const reach = last === undefined ? "todavía no tiene Episodios" : `llega al Episodio ${last}`;
  const onlyNew = isOnlyNew(plan);
  const save =
    onlyNew && plan.isFinished ? "Guardar solo los nuevos" : `Guardar desde el ${plan.start}`;
  const current = props.isSoloNuevos ? "sigues solo los nuevos" : `empiezas en el ${props.start}`;

  const footer = () => (
    <>
      {offline && <p>{offlineSeguimiento}</p>}
      <p role="status">{restartText(plan)}</p>
      <div>
        <Button ref={back} variant="quiet" disabled={isSaving} onClick={onBack}>
          Volver
        </Button>
        {plan.last !== null && (
          <Button
            variant="outline"
            disabled={isSaving}
            onClick={() => onChoose(onlyNew ? "last" : "new")}
          >
            {onlyNew ? "Desde el último" : "Solo nuevos"}
          </Button>
        )}
        <Button
          variant="primary"
          disabled={offline || isSaving || plan.start === null}
          onClick={() => plan.start !== null && onSave(plan.start)}
        >
          {isSaving ? "Guardando" : save}
        </Button>
      </div>
    </>
  );

  return (
    <SidePanelContent footer={footer}>
      <AnimeHeader
        title={anime.title}
        imageUrl={anime.imageUrl}
        description={`La Ficha de ${name} ${reach}, y tú ${current}. Nada cambia hasta que guardes.`}
      />
      {props.failure}
      {plan.last !== null && (
        <StartQuestion>¿Desde qué Episodio lo descargamos ahora? Pulsa su casilla.</StartQuestion>
      )}
      <StartPanel
        ficha={ficha}
        episodios={anime.episodios}
        summary={`${countText(anime.episodios.length)} en ${name}`}
        isDownloading={props.isDownloading}
        start={plan.start}
        onPick={onChoose}
      />
    </SidePanelContent>
  );
}
