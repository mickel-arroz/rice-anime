import { type FichaRef, isSpecial, type Sitio } from "@rice-anime/shared";
import type { ReactNode } from "react";
import type { Exitosa } from "../../../shared/descargas.ts";
import { apartadoInfo } from "../apartados.ts";
import { type CasillaState, casillaNames, type Familia, familiaOf } from "../casillas.ts";
import { momentInline } from "../dates.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import { type EnEstaPc, noDisponibleInfo, sinDescargaInfo } from "../en-esta-pc.ts";
import type { Inicio } from "../episodio-inicio.ts";
import { falloInfo } from "../fallos.ts";
import { origenText } from "../origen.ts";
import { useEspera } from "../useEspera.ts";
import { useNow } from "../useNow.ts";
import { familiaIcons } from "./Casilla.tsx";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import { EpisodioLinks } from "./EpisodioLinks.tsx";
import styles from "./Inspection.module.css";
import { Button } from "./ui/Button.tsx";
import { Icon, type IconName } from "./ui/Icon.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface InspectionProps {
  number: number;
  /** En qué está, en pocas palabras. */
  title: string;
  /** De ella salen el color y el icono, los mismos de su casilla. */
  familia: Familia;
  children?: ReactNode;
  /** Cómo va la que baja. */
  progress?: string | undefined;
  /** Su carpeta, y a dónde ir a verlo. */
  data: ReactNode;
  action?: ReactNode;
}

/** Qué es del Episodio elegido, bajo sus casillas. */
export function Inspection(props: InspectionProps) {
  const { number, title, familia, children, progress, data, action } = props;
  return (
    <div className={styles.inspect}>
      <div className={`${styles.sheet} ${styles[familia]}`}>
        <span className={styles.mark}>
          <Icon name={familiaIcons[familia]} size={20} strokeWidth={2.6} />
        </span>
        <div className={styles.text}>
          <p role="status">
            <strong>
              Episodio {number}
              <span className="visually-hidden">. </span>
              <span className={styles.state}>{title}</span>
            </strong>{" "}
            {children}
          </p>
          {/* Fuera del aviso: los lectores de pantalla dirían cada porcentaje. */}
          {progress && <p>{progress}</p>}
        </div>
        <div className={styles.actions}>{action}</div>
        <div className={styles.data}>{data}</div>
      </div>
    </div>
  );
}

/** Un dato, detrás de su icono. */
const Dato = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <div>
    <Icon name={icon} size={16} />
    {children}
  </div>
);

interface EnlacesProps {
  ficha: FichaRef;
  number: number;
  context: DescargasContext;
}

/** A dónde ir a verlo, si queda algún Sitio activo que lo tenga. */
function Enlaces({ ficha, number, context }: EnlacesProps) {
  const fichas = context.fichasDe(ficha, number);
  if (fichas.length === 0) return null;
  return (
    <Dato icon="external">
      <EpisodioLinks fichas={fichas} number={number} />
    </Dato>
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
  const enCurso = state === "downloading" ? context.enCurso : null;
  const apartado = state === "apart" ? apartadoInfo(episodio.apartado, context.activos) : null;
  const warning =
    enCurso?.warning ?? (state === "failed" ? falloInfo(episodio.last, context).title : undefined);
  const text = () => {
    switch (episodio.state) {
      case "downloading":
        return null;
      case "apart":
        return apartado?.text;
      case "queued":
        return <Queued readyAt={episodio.readyAt} />;
      case "paused":
        return "No baja hasta que lo reanudes. Sigue donde iba, si su Servidor de video lo permite.";
      case "no-sitio":
        return "Ningún sitio puede darlo ahora. Bajará solo cuando alguno lo tenga.";
      case "cancelled":
        return "La cancelaste. No se baja sola otra vez.";
      case "missing":
        return "Se borró o se movió. No se baja solo otra vez.";
      case "changed":
        return "Ya no pesa lo mismo que cuando lo bajamos.";
      case "failed":
        return falloInfo(episodio.last, context).text;
      case "downloaded": {
        const { exitosa, last } = episodio;
        return (
          <>
            <Downloaded exitosa={exitosa} activos={context.activos} />
            {last?.status === "failed" &&
              ` Volver a descargarlo falló. ${falloInfo(last, context).title}.`}
          </>
        );
      }
    }
  };
  return (
    <Inspection
      number={number}
      title={warning ?? apartado?.title ?? casillaNames[state]}
      familia={warning === undefined ? familiaOf(state) : "attention"}
      progress={enCurso ? progressText(enCurso) : undefined}
      data={
        <>
          {episodio.state === "downloaded" && episodio.exitosa.path && (
            <Dato icon="folder">
              <Button
                variant="link"
                aria-label={`Abrir la carpeta del Episodio ${number}: ${episodio.exitosa.path}`}
                onClick={() =>
                  window.riceAnime.showVideo({ sitio: ficha.sitio, slug: ficha.slug, number })
                }
              >
                {episodio.exitosa.path}
              </Button>
            </Dato>
          )}
          <Enlaces {...{ ficha, number, context }} />
        </>
      }
      action={<DescargaButton {...{ ficha, episodio, context, onAct }} canGoFirst />}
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

function Downloaded({ exitosa, activos }: { exitosa: Exitosa; activos: readonly Sitio[] }) {
  const now = useNow();
  return exitosa.alreadyOnDisk
    ? "Ya estaba en el disco."
    : `Bajó ${momentInline(new Date(exitosa.finishedAt), now)}${origenText(exitosa.origen, activos)}.`;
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
  const state: CasillaState = isSpecial(number) ? "special" : "off";
  const canAsk = context.canAsk(number);
  const info = canAsk
    ? sinDescargaInfo(number, { inicio, isDownloading, isColaKnown })
    : noDisponibleInfo;
  const { title, text, ask } = isElsewhere
    ? {
        title: "No está en esta PC",
        text: "Se descargó en otro Dispositivo.",
        ask: "Descargar también aquí",
      }
    : { ...info, ask: "Descargar solo este" };
  return (
    <Inspection
      number={number}
      title={title}
      familia={familiaOf(state)}
      data={<Enlaces {...{ ficha, number, context }} />}
      action={
        canAsk && (
          <SteadyButton
            variant="secondary"
            disabled={context.offline || context.isAsking}
            onClick={props.onAsk}
          >
            {ask}
          </SteadyButton>
        )
      }
    >
      {text}
    </Inspection>
  );
}
