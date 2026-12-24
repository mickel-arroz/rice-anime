import type { ReactNode } from "react";
import type { DescargaExitosa } from "../../../shared/descargas.ts";
import { momentText } from "../dates.ts";
import type { EnEstaPc } from "../en-esta-pc.ts";
import { falloInfo } from "../fallos.ts";
import { useNow } from "../useNow.ts";
import { casillaNames } from "./Casilla.tsx";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import styles from "./Inspection.module.css";

interface InspectionProps {
  title: string;
  /** El título avisa de un problema. */
  isWarning?: boolean;
  children?: ReactNode;
  /** Cómo va la que baja. */
  progress?: string | undefined;
  action?: ReactNode;
}

/** Qué es del Episodio elegido, bajo sus casillas. */
export function Inspection({ title, isWarning, children, progress, action }: InspectionProps) {
  return (
    <div className={styles.inspect}>
      <div>
        <p role="status">
          <strong className={isWarning ? styles.warning : undefined}>{title}</strong> {children}
        </p>
        {/* Fuera del aviso: los lectores de pantalla dirían cada porcentaje. */}
        {progress && <p>{progress}</p>}
      </div>
      {action}
    </div>
  );
}

interface EnEstaPcInspectionProps {
  slug: string;
  episodio: EnEstaPc;
  context: DescargasContext;
  /** Esta PC no descarga: se dice lo que hay, sin nada que hacer. */
  isReadOnly?: boolean;
  onAct: () => void;
}

/** Lo que hay de un Episodio en esta PC, con las mismas palabras en Descargas y en el Detalle. */
export function EnEstaPcInspection(props: EnEstaPcInspectionProps) {
  const { slug, episodio, context, isReadOnly = false, onAct } = props;
  const { number, state, descarga, fallida } = episodio;
  const fallo = fallida && falloInfo(fallida, context.system);
  const enCurso = state === "downloading" ? context.enCurso : null;
  const warning = enCurso?.warning ?? (state === "failed" ? fallo?.title : undefined);
  const text = () => {
    switch (state) {
      case "downloading":
        return null;
      case "queued":
        return "Baja en cuanto terminen los anteriores.";
      case "cancelled":
        return "La cancelaste. No se baja sola otra vez.";
      case "missing":
        return "Se borró o se movió. No se baja solo otra vez.";
      case "changed":
        return "Ya no pesa lo mismo que cuando lo bajamos.";
      case "failed":
        return fallo?.text;
      case "downloaded":
        return (
          <>
            {descarga && <Downloaded descarga={descarga} />}
            {fallo && ` Volver a descargarlo falló. ${fallo.title}.`}
          </>
        );
    }
  };
  const isProblem = state === "missing" || state === "changed";
  return (
    <Inspection
      title={`Episodio ${number}. ${warning ?? casillaNames[state]}`}
      isWarning={isProblem || (warning !== undefined && enCurso?.tone !== "action")}
      progress={enCurso?.stage}
      action={!isReadOnly && <DescargaButton {...{ slug, episodio, context, onAct }} />}
    >
      {text()}
    </Inspection>
  );
}

function Downloaded({ descarga }: { descarga: DescargaExitosa }) {
  const now = useNow();
  const moment = momentText(new Date(descarga.finishedAt), now);
  const text = descarga.alreadyOnDisk
    ? "Ya estaba en el disco"
    : `Bajó ${moment.charAt(0).toLowerCase()}${moment.slice(1)}`;
  return `${text}.${descarga.path ? ` ${descarga.path}` : ""}`;
}
