import { sitioPrincipal } from "@rice-anime/shared";
import { apartadoInfo } from "../apartados.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import type { EnEstaPc } from "../en-esta-pc.ts";
import { falloInfo } from "../fallos.ts";
import { ApartadoButton } from "./ApartadoButton.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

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
    <SteadyButton
      variant="secondary"
      disabled={offline || isAsking}
      onClick={() => {
        onAct?.();
        onClick();
      }}
    >
      {text}
    </SteadyButton>
  );
  const retry = () => ask({ slug, number }, "retry");
  /** Según en qué va. */
  const enCursoButton = () => {
    switch (enCurso?.action) {
      case "recheck":
        return (
          <SteadyButton variant="secondary" onClick={() => window.riceAnime.resumeDescargas()}>
            Comprobar de nuevo
          </SteadyButton>
        );
      case "change-folder":
        return (
          <SteadyButton variant="secondary" onClick={chooseFolder}>
            Cambiar carpeta
          </SteadyButton>
        );
      case "cancel": {
        const cancel = () => {
          onAct?.();
          window.riceAnime.cancelDescarga(slug, number);
        };
        return (
          <SteadyButton variant="secondary" onClick={cancel}>
            Cancelar
          </SteadyButton>
        );
      }
      default:
        return null;
    }
  };
  switch (episodio.state) {
    case "queued":
      return null;
    case "apart":
      return <ApartadoButton action={apartadoInfo(episodio.cause, sitioPrincipal.name).action} />;
    case "downloading":
      return enCursoButton();
    case "failed": {
      const { action } = falloInfo(episodio.last, { system, sitio: sitioPrincipal.name });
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
