import type { FichaRef } from "@rice-anime/shared";
import type { ReactNode } from "react";
import type { Exitosa } from "../../../shared/descargas.ts";
import { apartadoInfo } from "../apartados.ts";
import { casillaNames, familiaOf } from "../casillas.ts";
import { momentInline } from "../dates.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import { type EnEstaPc, sinDescargaInfo } from "../en-esta-pc.ts";
import type { Inicio } from "../episodio-inicio.ts";
import { falloInfo } from "../fallos.ts";
import { origenText } from "../origen.ts";
import { useEspera } from "../useEspera.ts";
import { useNow } from "../useNow.ts";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import { EpisodioLinks } from "./EpisodioLinks.tsx";
import styles from "./Inspection.module.css";
import { Button } from "./ui/Button.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface InspectionProps {
  title: string;
  /** El título avisa de un problema, o de que espera algo del Usuario. */
  needsAttention?: boolean;
  children?: ReactNode;
  /** Cómo va la que baja. */
  progress?: string | undefined;
  /** A dónde ir a verlo. */
  links?: ReactNode;
  action?: ReactNode;
}

/** Qué es del Episodio elegido, bajo sus casillas. */
export function Inspection(props: InspectionProps) {
  const { title, needsAttention, children, progress, links, action } = props;
  return (
    <div className={styles.inspect}>
      <div>
        <p role="status">
          <strong className={needsAttention ? styles.attention : undefined}>{title}</strong>{" "}
          {children}
        </p>
        {/* Fuera del aviso: los lectores de pantalla dirían cada porcentaje. */}
        {progress && <p>{progress}</p>}
        {links}
      </div>
      {action}
    </div>
  );
}

interface EnEstaPcInspectionProps {
  ficha: FichaRef;
  episodio: EnEstaPc;
  context: DescargasContext;
  onAct: () => void;
}

/** Lo que hay de un Episodio en esta PC, con las mismas palabras en Descargas y en el Detalle. */
export function EnEstaPcInspection(props: EnEstaPcInspectionProps) {
  const { ficha, episodio, context, onAct } = props;
  const { number, state } = episodio;
  const { system } = context;
  const enCurso = state === "downloading" ? context.enCurso : null;
  const apartado = state === "apart" ? apartadoInfo(episodio.apartado) : null;
  const warning =
    enCurso?.warning ?? (state === "failed" ? falloInfo(episodio.last, system).title : undefined);
  const text = () => {
    switch (episodio.state) {
      case "downloading":
        return null;
      case "apart":
        return apartado?.text;
      case "queued":
        return <Queued readyAt={episodio.readyAt} />;
      case "cancelled":
        return "La cancelaste. No se baja sola otra vez.";
      case "missing":
        return "Se borró o se movió. No se baja solo otra vez.";
      case "changed":
        return "Ya no pesa lo mismo que cuando lo bajamos.";
      case "failed":
        return falloInfo(episodio.last, system).text;
      case "downloaded": {
        const { exitosa, last } = episodio;
        return (
          <>
            <Downloaded exitosa={exitosa} />
            {last?.status === "failed" &&
              ` Volver a descargarlo falló. ${falloInfo(last, system).title}.`}
          </>
        );
      }
    }
  };
  return (
    <Inspection
      title={`Episodio ${number}. ${warning ?? apartado?.title ?? casillaNames[state]}`}
      needsAttention={familiaOf(state) === "attention" || warning !== undefined}
      progress={enCurso ? progressText(enCurso) : undefined}
      links={
        <>
          {episodio.state === "downloaded" && episodio.exitosa.path && (
            <p>
              <Button
                variant="link"
                aria-label={`Abrir la carpeta del Episodio ${number}: ${episodio.exitosa.path}`}
                onClick={() =>
                  window.riceAnime.showVideo({ sitio: ficha.sitio, slug: ficha.slug, number })
                }
              >
                {episodio.exitosa.path}
              </Button>
            </p>
          )}
          <EpisodioLinks fichas={context.fichasDe(ficha, number)} number={number} />
        </>
      }
      action={<DescargaButton {...{ ficha, episodio, context, onAct }} />}
    >
      {text()}
    </Inspection>
  );
}

/** Con un problema, también qué se sabe de él: en el Detalle no se ve en otra parte. */
const progressText = ({ stage, text, isProblem }: EnCursoInfo) =>
  isProblem ? `${stage}. ${text}` : stage;

function Queued({ readyAt }: { readyAt: string | null }) {
  const at = useEspera(readyAt);
  return at
    ? `Acaba de salir. Bajará solo a partir de las ${at}, para dar tiempo a que estén todos sus reproductores.`
    : "Baja en cuanto terminen los anteriores.";
}

function Downloaded({ exitosa }: { exitosa: Exitosa }) {
  const now = useNow();
  return exitosa.alreadyOnDisk
    ? "Ya estaba en el disco."
    : `Bajó ${momentInline(new Date(exitosa.finishedAt), now)}, ${origenText(exitosa.origen)}.`;
}

interface SinDescargaInspectionProps {
  ficha: FichaRef;
  number: number;
  /** Se descargó en otro Dispositivo. */
  isElsewhere: boolean;
  /** Si el Usuario sigue el Anime. */
  inicio: Inicio | undefined;
  isDownloading: boolean;
  isColaKnown: boolean;
  context: DescargasContext;
  /** Pide solo ese. */
  onAsk: () => void;
}

/** De uno que no está en esta PC ni en su cola: por qué, y pedirlo. */
export function SinDescargaInspection(props: SinDescargaInspectionProps) {
  const { ficha, number, isElsewhere, inicio, isDownloading, isColaKnown, context } = props;
  const { title, text, ask } = isElsewhere
    ? {
        title: "No está en esta PC",
        text: "Se descargó en otro Dispositivo.",
        ask: "Descargar también aquí",
      }
    : {
        ...sinDescargaInfo(number, { inicio, isDownloading, isColaKnown }),
        ask: "Descargar solo este",
      };
  return (
    <Inspection
      title={`Episodio ${number}. ${title}`}
      links={<EpisodioLinks fichas={context.fichasDe(ficha, number)} number={number} />}
      action={
        <SteadyButton
          variant="secondary"
          disabled={context.offline || context.isAsking}
          onClick={props.onAsk}
        >
          {ask}
        </SteadyButton>
      }
    >
      {text}
    </Inspection>
  );
}
