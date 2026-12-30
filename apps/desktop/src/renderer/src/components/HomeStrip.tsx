import type { Sitio } from "@rice-anime/shared";
import { useRef } from "react";
import type { DescargasDeEstaPc } from "../../../shared/descargas.ts";
import type { PasoState } from "../../../shared/emparejador.ts";
import type { SitiosState } from "../../../shared/sitios.ts";
import { useActualizaciones } from "../actualizaciones.ts";
import { momentText } from "../dates.ts";
import { revisarAhoraFor } from "../revisar-ahora.ts";
import { useReviseNow, useRevision } from "../revision.ts";
import { stripFor } from "../strip.ts";
import { useNow, useWakeAt } from "../useNow.ts";
import { RevisarAhora } from "./RevisarAhora.tsx";
import { StatusStrip, StripButton } from "./StatusStrip.tsx";
import { type DescargaQueSeDetiene, UpdateAction } from "./UpdateAction.tsx";

interface HomeStripProps {
  offline: boolean;
  sitios: SitiosState;
  /** Los que se usan, por prioridad. */
  activos: readonly Sitio[];
  descargas: DescargasDeEstaPc;
  paso: PasoState;
  seDetiene: DescargaQueSeDetiene;
}

/** El aviso más urgente y, siempre a la vista, cuándo fue la última Revisión y "Revisar ahora". */
export function HomeStrip(props: HomeStripProps) {
  const { offline, sitios, activos, descargas, paso, seDetiene } = props;
  const revision = useRevision();
  const { isStarting, startFailed, reviseNow } = useReviseNow(revision);
  const reviseButton = useRef<HTMLButtonElement>(null);
  const actualizacion = useActualizaciones()?.status ?? null;
  useNow();
  useWakeAt(revision?.manualAt ?? null);
  // La de ahora mismo: con la del último aviso, a una Revisión recién hecha le faltaría de más.
  const now = new Date();
  const { notice, action } = stripFor({
    offline,
    sitios,
    activos,
    descargas,
    revision,
    paso,
    startFailed,
    actualizacion,
    now,
  });
  const lastText = () => {
    if (!revision) return null;
    const { lastCompletedAt } = revision;
    if (!lastCompletedAt) return "Sin Revisiones todavía";
    return `Última Revisión: ${momentText(new Date(lastCompletedAt), now)}`;
  };
  const actionButton =
    action?.name === "verify" ? (
      <StripButton onClick={() => window.riceAnime.openVerification(action.sitio)}>
        Pasar verificación
      </StripButton>
    ) : (
      action && <UpdateAction name={action.name} seDetiene={seDetiene} button={StripButton} />
    );
  return (
    <StatusStrip
      notice={notice}
      action={action && { name: action.name, button: actionButton }}
      asideRef={reviseButton}
      aside={
        <RevisarAhora
          {...revisarAhoraFor({ offline, isStarting, sitios, activos, revision, now })}
          last={lastText()}
          buttonRef={reviseButton}
          onClick={reviseNow}
        />
      }
    />
  );
}
