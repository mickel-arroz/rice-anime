import type { EnCursoAction } from "../descarga-en-curso.ts";
import { Button } from "./Button.tsx";

interface EnCursoButtonProps {
  action: EnCursoAction | null;
  onCancel: () => void;
  onChangeFolder: () => void;
}

/** Lo que se puede hacer con la Descarga en curso, según en qué va. */
export function EnCursoButton({ action, onCancel, onChangeFolder }: EnCursoButtonProps) {
  switch (action) {
    case null:
      return null;
    case "verify":
      return (
        <Button variant="primary" onClick={() => window.riceAnime.openVerification()}>
          Pasar verificación
        </Button>
      );
    case "recheck":
      return (
        <Button variant="secondary" onClick={() => window.riceAnime.resumeDescargas()}>
          Comprobar de nuevo
        </Button>
      );
    case "change-folder":
      return (
        <Button variant="secondary" onClick={onChangeFolder}>
          Cambiar carpeta
        </Button>
      );
    case "cancel":
      return (
        <Button variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      );
  }
}
