import type { Dispositivo, Seguimiento } from "@rice-anime/shared";
import { useRef } from "react";
import type { CarpetaChoice, CarpetaRaiz } from "../../../shared/ajustes.ts";
import { systemName } from "../../../shared/avisos-descargas.ts";
import { bandejaName } from "../../../shared/bandeja.ts";
import type { DescargasDeEstaPc } from "../../../shared/descargas.ts";
import { sizeText } from "../../../shared/sizes.ts";
import { useAjustes, useAutostart, useAvisosDeAnimesNuevos, useBandeja } from "../ajustes.ts";
import { sinceText } from "../dates.ts";
import { useFocusAfter } from "../focus.ts";
import {
  autostartFailure,
  carpetaTrouble,
  choiceRejection,
  downloadsFailures,
} from "../messages.ts";
import { useNow } from "../useNow.ts";
import { useValidarTodos } from "../validar-todos.ts";
import { ActualizacionesCard } from "./ActualizacionesCard.tsx";
import styles from "./AjustesPanel.module.css";
import { PetalosCard } from "./PetalosCard.tsx";
import type { DescargaQueSeDetiene } from "./UpdateAction.tsx";
import { Button } from "./ui/Button.tsx";
import { Card } from "./ui/Card.tsx";
import { Notice } from "./ui/Notice.tsx";
import { SidePanel, SidePanelContent } from "./ui/SidePanel.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { Switch } from "./ui/Switch.tsx";
import { ValidarTodosCard } from "./ValidarTodosCard.tsx";

interface AjustesPanelProps {
  dispositivo: Dispositivo;
  /** Sin conexión con la API no se puede activar ni desactivar la descarga. */
  offline: boolean;
  /** Una Carpeta raíz que se acaba de elegir fuera de aquí, y no sirve. */
  rejected: CarpetaChoice | null;
  seDetiene: DescargaQueSeDetiene;
  /** Lo que sigue, o `null` si no se sabe, y qué hay de ello en esta PC. */
  seguimientos: Seguimiento[] | null;
  descargas: DescargasDeEstaPc;
  onClose: () => void;
}

/**
 * Ajustes: en qué carpeta descarga, qué hay ya en ella, si esta PC descarga, si la app arranca sola, si avisa de
 * los Animes nuevos, cómo son los pétalos del fondo y su versión.
 */
export function AjustesPanel(props: AjustesPanelProps) {
  const { dispositivo, offline, rejected, seDetiene, seguimientos, descargas, onClose } = props;
  const { carpeta, failure, choice, isSaving, choose, toggle, isDownloading } = useAjustes(
    dispositivo,
    rejected,
  );
  const validarTodos = useValidarTodos();
  const { bandeja, dismissNotice } = useBandeja();
  const autostart = useAutostart();
  const avisosDeAnimesNuevos = useAvisosDeAnimesNuevos();
  const system = systemName(dispositivo.os);
  const now = useNow();
  const switchButton = useRef<HTMLButtonElement>(null);
  // "Reintentar" desaparece con su aviso.
  useFocusAfter(failure !== null, switchButton);

  /** Falta elegir dónde: hasta entonces no se puede activar la descarga. */
  const isFolderPending = carpeta === null && !isDownloading;

  const downloadsText = () => {
    if (offline) return "Sin conexión con la API no se puede cambiar.";
    if (dispositivo.downloadsSince !== null) {
      const since = sinceText(new Date(dispositivo.downloadsSince), now);
      return `Baja lo que salga desde que lo activaste, ${since}. Si lo desactivas, la Descarga en curso se detiene, salvo que la pidieras a mano, y al volver a activarlo cuenta desde ese momento.`;
    }
    if (isFolderPending) return "Para activarlo, elige antes la Carpeta raíz.";
    return "Baja lo que salga desde que lo actives, no lo anterior.";
  };

  return (
    <SidePanel label="Ajustes" onClose={onClose}>
      <SidePanelContent footer={(closeButton) => closeButton}>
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
        {autostart.problem && (
          <Notice failure title="No pudimos cambiar el inicio con el sistema">
            {autostartFailure(autostart.problem, system)}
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
            Al cerrar la ventana, la app se minimiza y sigue descargando. En GNOME puedes instalar
            la extensión AppIndicator para tener el icono.
          </Notice>
        )}
        <Card aria-labelledby="carpeta-raiz">
          <div className={styles.row}>
            <div>
              <h3 id="carpeta-raiz">Carpeta raíz</h3>
              <CarpetaText carpeta={carpeta} system={system} />
            </div>
            <Button variant={isFolderPending ? "primary" : "secondary"} onClick={choose}>
              {carpeta ? "Cambiar carpeta" : "Elegir carpeta"}
            </Button>
          </div>
          <ChoiceNotice
            choice={choice}
            current={carpeta}
            system={system}
            isValidated={validarTodos.status !== "offline"}
          />
          <p className={styles.text}>
            La app crea una carpeta por Anime y nombra cada archivo con su número. Solo escribe aquí
            dentro y nunca borra nada.
          </p>
          <pre className={styles.tree}>{treeText(carpeta?.path ?? "Tu carpeta")}</pre>
        </Card>
        <ValidarTodosCard
          state={validarTodos}
          {...{ offline, carpeta, seguimientos, descargas, system }}
        />
        <Card aria-labelledby="esta-pc-descarga">
          <div className={styles.row}>
            <h3 id="esta-pc-descarga">Esta PC descarga episodios</h3>
            <Switch
              ref={switchButton}
              labelledBy="esta-pc-descarga"
              isOn={isDownloading}
              isSaving={isSaving}
              disabled={offline || isFolderPending}
              onToggle={toggle}
            />
          </div>
          <p className={styles.text}>{downloadsText()}</p>
        </Card>
        <SwitchCard id="iniciar-con-el-sistema" title="Iniciar con el sistema" {...autostart}>
          {bandeja &&
            (bandeja.isSupported
              ? `rice-anime arranca sola al encender la computadora, sin abrir la ventana. La encuentras en ${bandejaName(system)}.`
              : "rice-anime arranca con la ventana minimizada al encender la computadora.")}
        </SwitchCard>
        <SwitchCard
          id="avisar-de-animes-nuevos"
          title="Avisar de Animes nuevos"
          {...avisosDeAnimesNuevos}
        >
          {avisosDeAnimesNuevos.isEnabled === null
            ? null
            : avisosDeAnimesNuevos.isEnabled
              ? "Cuando salga alguno y la app esté en segundo plano, te lo dice una notificación. Solo vale para esta PC."
              : "Los sigues viendo en el Inicio. Si lo activas, avisará de los que salgan desde ese momento."}
        </SwitchCard>
        <PetalosCard />
        <ActualizacionesCard seDetiene={seDetiene} />
      </SidePanelContent>
    </SidePanel>
  );
}

interface SwitchCardProps {
  id: string;
  title: string;
  /** `null` mientras no se sabe. */
  isEnabled: boolean | null;
  isSaving?: boolean;
  toggle: () => void;
  /** Qué hace. `null` mientras no se sabe. */
  children: string | null;
}

/** Algo de esta PC que se enciende o se apaga, aunque no haya conexión. */
function SwitchCard({ id, title, isEnabled, isSaving = false, toggle, children }: SwitchCardProps) {
  return (
    <Card aria-labelledby={id}>
      <div className={styles.row}>
        <h3 id={id}>{title}</h3>
        {isEnabled === null ? (
          <Skeleton width={150} height={30} />
        ) : (
          <Switch labelledBy={id} isOn={isEnabled} isSaving={isSaving} onToggle={toggle} />
        )}
      </div>
      {children === null ? <Skeleton height={18} /> : <p className={styles.text}>{children}</p>}
    </Card>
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
  const trouble = carpetaTrouble(carpeta, system);
  const { path, freeBytes } = carpeta;
  return (
    <>
      <p className={styles.folder}>{path}</p>
      {trouble && (
        <p role="alert" className={styles.problem}>
          {trouble}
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
  /** Al cambiarla se buscó en ella. Sin conexión no se puede. */
  isValidated: boolean;
}

/** Cómo terminó el último cambio de carpeta, si hay algo que decir. */
function ChoiceNotice({ choice, current, system, isValidated }: ChoiceNoticeProps) {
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
        Lo que ya bajaste sigue en {choice.previous}: la app no mueve archivos.
        {isValidated && " Buscamos en la nueva los Episodios de lo que sigues."} Los que no estén en
        la nueva saldrán como “No está en la carpeta” y no se bajarán solos otra vez.
      </Notice>
    );
  }
  return null;
}
