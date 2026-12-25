import type { ApartadoAction } from "../apartados.ts";
import { SteadyButton } from "./ui/SteadyButton.tsx";

/** Lo que hace falta para que sigan los Episodios que esperan al Usuario. Al hacerlo, desaparece. */
export function ApartadoButton({ action }: { action: ApartadoAction }) {
  switch (action) {
    case "verify":
      return (
        <SteadyButton variant="outline" onClick={() => window.riceAnime.openVerification()}>
          Pasar verificación
        </SteadyButton>
      );
  }
}
