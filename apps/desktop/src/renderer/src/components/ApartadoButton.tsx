import type { FichaPorElegir } from "../../../shared/descargas.ts";
import type { ApartadoAction } from "../apartados.ts";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface ApartadoButtonProps {
  action: ApartadoAction;
  /** Abre la elección de la Ficha de ese Anime. */
  onChoose: (anime: FichaPorElegir) => void;
}

/** Lo que hace falta para que sigan los Episodios que esperan al Usuario. Al hacerlo, desaparece. */
export function ApartadoButton({ action, onChoose }: ApartadoButtonProps) {
  switch (action.name) {
    case "verify":
      return (
        <SteadyButton
          variant="outline"
          onClick={() => window.riceAnime.openVerification(action.sitio)}
        >
          Pasar verificación
        </SteadyButton>
      );
    case "choose":
      return (
        <SteadyButton
          variant="outline"
          aria-label={`Elegir Ficha de ${action.anime.title}`}
          onClick={() => onChoose(action.anime)}
        >
          Elegir Ficha
        </SteadyButton>
      );
  }
}
