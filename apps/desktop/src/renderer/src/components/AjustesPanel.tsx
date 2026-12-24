import type { Dispositivo } from "@rice-anime/shared";
import { useEffect, useRef } from "react";
import type { CarpetaChoice, CarpetaRaiz } from "../../../shared/ajustes.ts";
import { externalDiskHint, systemName } from "../../../shared/avisos-descargas.ts";
import { useAjustes, useBandeja } from "../ajustes.ts";
import { sinceText } from "../dates.ts";
import { carpetaRejection, choiceRejection, downloadsFailures } from "../messages.ts";
import { sizeText } from "../sizes.ts";
import { useNow } from "../useNow.ts";
import styles from "./AjustesPanel.module.css";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { Notice } from "./Notice.tsx";
import { SidePanel } from "./SidePanel.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface AjustesPanelProps {
  dispositivo: Dispositivo;
  /** Sin conexión con la API no se puede activar ni desactivar la descarga. */
  offline: boolean;
  /** Una Carpeta raíz que se acaba de elegir fuera de aquí, y no sirve. */
  rejected: CarpetaChoice | null;
  onClose: () => void;
}

/** Ajustes: si esta PC descarga, y en qué carpeta. */
export function AjustesPanel({ dispositivo, offline, rejected, onClose }: AjustesPanelProps) {
  const { carpeta, failure, choice, isSaving, choose, toggle, isDownloading } = useAjustes(
    dispositivo,
    rejected,
  );
  const { bandeja, dismissNotice } = useBandeja();
  const now = useNow();
  const switchButton = useRef<HTMLButtonElement>(null);

  // Mientras se guarda, el interruptor se desactiva y suelta el foco.
  useEffect(() => {
    if (!isSaving && document.activeElement === document.body) switchButton.current?.focus();
  }, [isSaving]);

  const downloadsText = () => {
    if (offline) return "Sin conexión con la API no se puede cambiar.";
    if (dispositivo.downloadsSince !== null) {
      const since = sinceText(new Date(dispositivo.downloadsSince), now);
      return `Baja lo que salga desde que lo activaste, ${since}. Si lo desactivas, la Descarga en curso se detiene, salvo que la pidieras a mano, y al volver a activarlo cuenta desde ese momento.`;
    }
    const folderHint = carpeta === null ? " Al activarlo te pedimos la carpeta." : "";
    return `Baja lo que salga desde que lo actives, no lo anterior.${folderHint}`;
  };

  return (
    <SidePanel label="Ajustes" onClose={onClose} footer={(closeButton) => closeButton}>
      <h2 className={styles.title}>Ajustes</h2>
      {failure && (
        <Notice
          failure
          title="No pudimos guardar el cambio"
          action={
            <Button variant="outline" disabled={offline || isSaving} onClick={toggle}>
              Reintentar
            </Button>
          }
        >
          {downloadsFailures[failure]}
        </Notice>
      )}
      {bandeja?.isNoticePending && (
        <Notice
          title="Tu escritorio no muestra iconos de bandeja"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                dismissNotice();
                // El botón desaparece y soltaría el foco.
                switchButton.current?.focus();
              }}
            >
              Entendido
            </Button>
          }
        >
          Al cerrar la ventana, la app se minimiza y sigue descargando. En GNOME puedes instalar la
          extensión AppIndicator para tener el icono.
        </Notice>
      )}
      <Card aria-labelledby="esta-pc-descarga">
        <div className={styles.row}>
          <h3 id="esta-pc-descarga">Esta PC descarga episodios</h3>
          <button
            ref={switchButton}
            type="button"
            role="switch"
            className={styles.switch}
            aria-checked={isDownloading}
            aria-labelledby="esta-pc-descarga"
            disabled={offline || isSaving}
            onClick={toggle}
          >
            {isSaving ? "Guardando" : isDownloading ? "Activado" : "Desactivado"}
            <span className={styles.cells} aria-hidden="true" />
          </button>
        </div>
        <p className={styles.text}>{downloadsText()}</p>
      </Card>
      <Card aria-labelledby="carpeta-raiz">
        <div className={styles.row}>
          <div>
            <h3 id="carpeta-raiz">Carpeta raíz</h3>
            <CarpetaText carpeta={carpeta} system={systemName(dispositivo.os)} />
          </div>
          <Button variant="secondary" onClick={choose}>
            {carpeta ? "Cambiar carpeta" : "Elegir carpeta"}
          </Button>
        </div>
        <ChoiceNotice choice={choice} current={carpeta} system={systemName(dispositivo.os)} />
        <p className={styles.text}>
          La app crea una carpeta por Anime y nombra cada archivo con su número. Solo escribe aquí
          dentro y nunca borra nada.
        </p>
        <pre className={styles.tree}>{treeText(carpeta?.path ?? "Tu carpeta")}</pre>
      </Card>
    </SidePanel>
  );
}

const treeText = (root: string) => `${root}
  Faro de Sal
    09.mp4
    10.mp4
  Kitsune Express Entregas de Medianoche
    01.mp4`;

interface CarpetaTextProps {
  /** `undefined` mientras se comprueba. */
  carpeta: CarpetaRaiz | null | undefined;
  system: string;
}

function CarpetaText({ carpeta, system }: CarpetaTextProps) {
  if (carpeta === undefined) return <Skeleton width={180} height={18} />;
  if (carpeta === null) return <p className={styles.folder}>Sin elegir</p>;
  const { path, problem, freeBytes } = carpeta;
  return (
    <>
      <p className={styles.folder}>{path}</p>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem === "missing"
            ? `No está. ${externalDiskHint}.`
            : carpetaRejection(problem, path, system)}
        </p>
      )}
      {freeBytes !== null && <p className={styles.text}>{sizeText(freeBytes)} libres</p>}
    </>
  );
}

interface ChoiceNoticeProps {
  choice: CarpetaChoice | null;
  current: CarpetaRaiz | null | undefined;
  system: string;
}

/** Cómo terminó el último cambio de carpeta, si hay algo que decir. */
function ChoiceNotice({ choice, current, system }: ChoiceNoticeProps) {
  if (choice?.status === "rejected") {
    const { title, text } = choiceRejection(choice, system);
    return (
      <Notice failure title={title}>
        {text}
        {current && ` Seguimos en ${current.path}.`}
      </Notice>
    );
  }
  if (choice?.status === "chosen" && choice.previous !== null) {
    return (
      <Notice title="Carpeta raíz cambiada">
        Lo que ya bajaste sigue en {choice.previous}: la app no mueve archivos. Esos Episodios
        saldrán como “No está en la carpeta” y no se bajarán solos otra vez.
      </Notice>
    );
  }
  return null;
}
