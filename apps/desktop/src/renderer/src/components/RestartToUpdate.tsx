import { type ComponentType, useState } from "react";
import type { DescargaEnCurso } from "../../../shared/descargas.ts";
import { restartText } from "../actualizaciones.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

/** La Descarga en curso, si la hay, y cuánto lleva, si se sabe. */
export interface EnCursoAhora {
  current: DescargaEnCurso | null;
  percent: number | null;
}

interface RestartToUpdateProps {
  enCurso: EnCursoAhora;
  /** El botón del sitio donde está. */
  button: ComponentType<{ children: string; onClick: () => void }>;
}

/**
 * "Reiniciar para actualizar". Pulsarlo ya es dar permiso; con una Descarga en curso se explica antes
 * qué le pasa, y hay que confirmarlo.
 */
export function RestartToUpdate({ enCurso, button: ActionButton }: RestartToUpdateProps) {
  const [isAsking, setAsking] = useState(false);
  const restart = () => {
    setAsking(false);
    window.riceAnime.restartToUpdate();
  };
  return (
    <>
      <ActionButton onClick={enCurso.current ? () => setAsking(true) : restart}>
        Reiniciar para actualizar
      </ActionButton>
      {isAsking && (
        <ConfirmDialog
          title="¿Reiniciar ahora?"
          cancel="Ahora no"
          confirm="Reiniciar ahora"
          onClose={() => setAsking(false)}
          onConfirm={restart}
        >
          <p>{restartText(enCurso.current, enCurso.percent)}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
