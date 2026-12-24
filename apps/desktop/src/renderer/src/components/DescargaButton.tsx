import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import type { EnEstaPc } from "../en-esta-pc.ts";
import { falloInfo } from "../fallos.ts";
import { Button } from "./Button.tsx";

/** Con qué se dice qué es de cada Episodio, y qué se puede hacer con él. */
export interface DescargasContext extends Pick<Descargas, "isAsking" | "ask" | "askFaltan"> {
  /** Lo que se dice de la Descarga en curso. */
  enCurso: EnCursoInfo | null;
  offline: boolean;
  /** El nombre del sistema: "Windows". */
  system: string;
  /** Devuelve si quedó elegida otra Carpeta raíz. */
  chooseFolder: () => Promise<boolean>;
}

interface DescargaButtonProps {
  slug: string;
  episodio: EnEstaPc;
  context: DescargasContext;
  /** Antes de hacer nada, porque después el Episodio pasa a otro estado. */
  onAct?: (() => void) | undefined;
}

/** Lo que se puede hacer con un Episodio en esta PC, si se puede algo. */
export function DescargaButton({ slug, episodio, context, onAct }: DescargaButtonProps) {
  const { number } = episodio;
  const { enCurso, offline, system, isAsking, ask, chooseFolder } = context;
  const askButton = (text: string, onClick: () => void) => (
    <Button
      variant="secondary"
      disabled={offline || isAsking}
      onClick={() => {
        onAct?.();
        onClick();
      }}
    >
      {text}
    </Button>
  );
  const retry = () => ask({ slug, number }, "retry");
  /** Según en qué va. */
  const enCursoButton = () => {
    switch (enCurso?.action) {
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
          <Button variant="secondary" onClick={chooseFolder}>
            Cambiar carpeta
          </Button>
        );
      case "cancel": {
        const cancel = () => {
          onAct?.();
          window.riceAnime.cancelDescarga(slug, number);
        };
        return (
          <Button variant="secondary" onClick={cancel}>
            Cancelar
          </Button>
        );
      }
      default:
        return null;
    }
  };
  switch (episodio.state) {
    case "queued":
      return null;
    case "downloading":
      return enCursoButton();
    case "failed": {
      const { action } = falloInfo(episodio.last, system);
      if (action === "retry") return askButton("Reintentar", retry);
      if (action !== "change-folder") return null;
      return askButton("Cambiar carpeta", async () => {
        if (await chooseFolder()) await retry();
      });
    }
    case "cancelled":
      return askButton("Reintentar", retry);
    default:
      return askButton("Volver a descargar", () => ask({ slug, number }, "redownload"));
  }
}
