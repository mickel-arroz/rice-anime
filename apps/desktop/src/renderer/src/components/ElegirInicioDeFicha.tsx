import { type FichaRef, sitioOf } from "@rice-anime/shared";
import { type ReactNode, useEffect, useRef } from "react";
import type { AnimeVisto } from "../../../shared/sitios.ts";
import type { Inicio, StartChoice, StartPlans } from "../episodio-inicio.ts";
import { focusIfLost } from "../focus.ts";
import { offlineSeguimiento } from "../messages.ts";
import { AnimeHeader, StartQuestion } from "./AnimeHeader.tsx";
import { ConfirmButton, StartOptions } from "./DesdeCuando.tsx";
import { countText } from "./EpisodiosBox.tsx";
import { StartPanel } from "./StartPanel.tsx";
import { Button } from "./ui/Button.tsx";
import { SidePanelContent } from "./ui/SidePanel.tsx";

interface ElegirInicioDeFichaProps {
  /** La Ficha elegida, y lo que se leyó de ella. */
  ficha: FichaRef;
  anime: AnimeVisto;
  plans: StartPlans;
  /** El que tiene hasta ahora. */
  inicio: Inicio;
  /** El aviso de que no se guardó, si lo hay. */
  failure: ReactNode;
  isDownloading: boolean;
  isSaving: boolean;
  offline: boolean;
  onChoose: (choice: Partial<StartChoice>) => void;
  onBack: () => void;
  onSave: (start: number) => void;
}

/** La Ficha elegida no llega al Episodio de inicio: antes de guardarla se elige otra vez. */
export function ElegirInicioDeFicha(props: ElegirInicioDeFichaProps) {
  const { ficha, anime, plans, inicio, isSaving, offline, onChoose, onBack, onSave } = props;
  const { name } = sitioOf(ficha.sitio);
  const back = useRef<HTMLButtonElement>(null);
  // El foco va a las casillas, si las hay.
  useEffect(() => focusIfLost(back), []);
  const last = anime.episodios.at(-1)?.number;
  const reach = last === undefined ? "todavía no tiene Episodios" : `llega al Episodio ${last}`;
  const current = inicio.isSoloNuevos
    ? "sigues solo los nuevos"
    : `empiezas en el ${inicio.number}`;

  const footer = () => (
    <>
      {offline && <p>{offlineSeguimiento}</p>}
      <p role="status" className="visually-hidden">
        {isSaving && "Guardando"}
      </p>
      <StartOptions plans={plans} disabled={isSaving} onPick={(option) => onChoose({ option })} />
      <div>
        <Button ref={back} variant="quiet" disabled={isSaving} onClick={onBack}>
          Volver
        </Button>
        <ConfirmButton
          verb="Guardar"
          plans={plans}
          disabled={offline || isSaving}
          isSaving={isSaving}
          onConfirm={onSave}
        />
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
      {plans.from.last !== null && (
        <StartQuestion>¿Desde qué Episodio lo descargamos ahora? Pulsa su casilla.</StartQuestion>
      )}
      <StartPanel
        ficha={ficha}
        episodios={anime.episodios}
        summary={`${countText(anime.episodios.length)} en ${name}`}
        isDownloading={props.isDownloading}
        plan={plans[plans.option]}
        onPick={(from) => onChoose({ option: "from", from })}
      />
    </SidePanelContent>
  );
}
