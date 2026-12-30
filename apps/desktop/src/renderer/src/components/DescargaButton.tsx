import type { FichaRef, Sitio } from "@rice-anime/shared";
import type { DescargasDeEstaPc, FichaPorElegir } from "../../../shared/descargas.ts";
import { apartadoInfo } from "../apartados.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { type EnEstaPc, hasPendientes } from "../en-esta-pc.ts";
import { falloInfo } from "../fallos.ts";
import { ApartadoButton } from "./ApartadoButton.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

/** Con qué se dice qué es de cada Episodio, y qué se puede hacer con él. */
export interface DescargasContext
  extends DescargasDeEstaPc,
    Pick<Descargas, "isTodoEnPausa" | "isAsking" | "ask" | "askFaltan"> {
  /** Lo que se dice de la Descarga en curso. */
  enCurso: EnCursoInfo | null;
  offline: boolean;
  /** El nombre del sistema: "Windows". */
  system: string;
  /** Los Sitios que se usan, por prioridad. */
  activos: readonly Sitio[];
  /** Devuelve si quedó elegida otra Carpeta raíz. */
  chooseFolder: () => Promise<boolean>;
  /** Las Fichas del Anime de esa donde puede estar ese Episodio, con la principal primero. */
  fichasDe: (ficha: FichaRef, number: number) => FichaRef[];
  /** Si algún Sitio puede dar ese Episodio, por lo que se sabe. */
  canAsk: (number: number) => boolean;
  /** Abre la elección de la Ficha de ese Anime. */
  onChooseFicha: (anime: FichaPorElegir) => void;
}

interface DescargaButtonProps {
  ficha: FichaRef;
  episodio: EnEstaPc;
  context: DescargasContext;
  /** Antes de hacer nada, porque después el Episodio pasa a otro estado. */
  onAct?: (() => void) | undefined;
  /** Ofrece también adelantar uno que no está en la cola. */
  canGoFirst?: boolean;
}

/** Lo que se puede hacer con un Episodio en esta PC, si se puede algo: un botón, o dos. */
export function DescargaButton(props: DescargaButtonProps) {
  const { ficha, episodio, context, onAct, canGoFirst = false } = props;
  const { sitio, slug } = ficha;
  const asked = { sitio, slug, number: episodio.number };
  const { enCurso, offline, isAsking, ask, chooseFolder } = context;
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
  const canAsk = context.canAsk(episodio.number);
  const retry = () => ask(asked, "retry");
  const nowButton = (onClick: () => unknown, disabled = false) => (
    <SteadyButton
      key="ahora"
      variant="outline"
      disabled={disabled}
      onClick={() => {
        onAct?.();
        onClick();
      }}
    >
      Descargar ahora
    </SteadyButton>
  );
  // El mismo botón al pausar y al reanudar: así conserva el foco.
  const pausaButton = (isPaused: boolean) => (
    <SteadyButton
      key="pausa"
      variant="secondary"
      onClick={() => {
        onAct?.();
        window.riceAnime.setPausa(asked, !isPaused);
      }}
    >
      {isPaused ? "Reanudar" : "Pausar"}
    </SteadyButton>
  );
  const downloadNow = () => window.riceAnime.downloadNow(asked);
  /** Antes hay que devolverlo a la cola. Sin nada más en ella, "Reintentar" ya empieza enseguida. */
  const retryButtons = () => (
    <>
      {canGoFirst &&
        (hasPendientes(context) || context.isTodoEnPausa) &&
        nowButton(async () => {
          if (await retry()) await downloadNow();
        }, offline || isAsking)}
      {askButton("Reintentar", retry)}
    </>
  );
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
          window.riceAnime.cancelDescarga(asked);
        };
        return (
          <>
            {pausaButton(false)}
            <SteadyButton variant="secondary" onClick={cancel}>
              Cancelar
            </SteadyButton>
          </>
        );
      }
      default:
        return null;
    }
  };
  switch (episodio.state) {
    case "queued":
    case "paused":
      return (
        <>
          {nowButton(downloadNow)}
          {/* Con todo en pausa, reanudar uno es descargarlo ahora. */}
          {!context.isTodoEnPausa && pausaButton(episodio.state === "paused")}
        </>
      );
    case "apart":
      return (
        <ApartadoButton
          action={apartadoInfo(episodio.apartado, context.activos).action}
          onChoose={context.onChooseFicha}
        />
      );
    case "no-sitio":
      return null;
    case "downloading":
      return enCursoButton();
    case "failed": {
      if (!canAsk) return null;
      const { action } = falloInfo(episodio.last, context);
      if (action === "retry") return retryButtons();
      if (action !== "change-folder") return null;
      return askButton("Cambiar carpeta", async () => {
        if (await chooseFolder()) await retry();
      });
    }
    case "cancelled":
      return canAsk ? retryButtons() : null;
    default:
      return canAsk && askButton("Volver a descargar", () => ask(asked, "redownload"));
  }
}
