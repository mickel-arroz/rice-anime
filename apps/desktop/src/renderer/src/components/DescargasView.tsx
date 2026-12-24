import { type ReactNode, useState } from "react";
import type { CarpetaChoice } from "../../../shared/ajustes.ts";
import type { EpisodioDescarga } from "../../../shared/descargas.ts";
import type { AnimeEncontrado } from "../../../shared/jkanime.ts";
import { useCarpetaRaiz } from "../ajustes.ts";
import { agoText } from "../dates.ts";
import { type Descargas, useEnCursoInfo } from "../descargas.ts";
import { falloInfo } from "../fallos.ts";
import { carpetaRejection, descargasFailure, downloadsOff, retryFailure } from "../messages.ts";
import { sizeText } from "../sizes.ts";
import { type TableroCell, type TableroRow, tableroRows } from "../tablero.ts";
import { useNow } from "../useNow.ts";
import { Button } from "./Button.tsx";
import { DescargaEnCursoCard } from "./DescargaEnCursoCard.tsx";
import { DescargasBoard } from "./DescargasBoard.tsx";
import styles from "./DescargasView.module.css";
import { EnCursoButton } from "./EnCursoButton.tsx";
import { FallidasList } from "./FallidasList.tsx";
import { Notice } from "./Notice.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface DescargasViewProps extends Descargas {
  /** Esta PC descarga. */
  isDownloading: boolean;
  offline: boolean;
  /** jkanime pide la Verificación anti-bots. */
  needsVerification: boolean;
  /** El nombre del sistema: "Windows". */
  system: string;
  /** El Usuario sigue algún Anime, o todavía no se sabe. */
  hasSeguimientos: boolean;
  onOpenAnime: (anime: Pick<AnimeEncontrado, "slug" | "title">) => void;
  onOpenAjustes: () => void;
  onClose: () => void;
}

/** Descargas, en el lugar de "Estoy viendo". */
export function DescargasView(props: DescargasViewProps) {
  const { current, cola, failed, isSyncing, sync, isDownloading, offline, onClose } = props;
  const isLoading = isDownloading && !current && !cola && !failed && !offline;
  return (
    <>
      <div className={styles.head}>
        <PageTitle>Descargas</PageTitle>
        <div>
          {isDownloading && !isLoading && (
            <Button variant="secondary" disabled={offline || isSyncing} onClick={sync}>
              {isSyncing ? "Actualizando" : "Actualizar"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Volver a Estoy viendo
          </Button>
        </div>
      </div>
      {isLoading ? <DescargasLoading /> : <Content {...props} />}
    </>
  );
}

function Content(props: DescargasViewProps) {
  const { current, cola, recent, fallidas, canceladas, retry, isRetrying, retryFailed } = props;
  const { isDownloading, offline, system, hasSeguimientos, onOpenAnime, onOpenAjustes } = props;
  const info = useEnCursoInfo(current, props);
  const { rejection, chooseFolder } = useFolderChoice(system);
  if (!isDownloading) {
    const action = (
      <Button variant="primary" onClick={onOpenAjustes}>
        Activar en Ajustes
      </Button>
    );
    return (
      <Empty title={downloadsOff} action={action}>
        Actívalo, elige una carpeta y los Episodios nuevos de lo que sigues bajarán solos a esta
        computadora.
      </Empty>
    );
  }
  const rows = tableroRows(props);
  const isPending = cola !== null && cola.length > 0;
  const boardText = () => {
    if (!isPending) return "Pulsa un Episodio para ver qué pasó con él.";
    return info?.isColaStopped
      ? "La cola espera a la Descarga en curso."
      : "La cola baja de uno en uno, del más antiguo al más nuevo.";
  };

  const enCursoButton = current && info && (
    <EnCursoButton
      action={info.action}
      onCancel={() => window.riceAnime.cancelDescarga(current.slug, current.number)}
      onChangeFolder={chooseFolder}
    />
  );
  const retryButton = (episodio: Pick<EpisodioDescarga, "slug" | "number">) => (
    <Button variant="secondary" disabled={offline || isRetrying} onClick={() => retry(episodio)}>
      Reintentar
    </Button>
  );
  const fallidaButton = (fallida: (typeof fallidas)[number]) => {
    const { action } = falloInfo(fallida, system);
    if (action !== "change-folder") return action && retryButton(fallida);
    const change = async () => {
      if (await chooseFolder()) await retry(fallida);
    };
    return (
      <Button variant="secondary" disabled={offline || isRetrying} onClick={change}>
        Cambiar carpeta
      </Button>
    );
  };
  const cellButton = ({ slug }: TableroRow, { number, state, fallida }: TableroCell) => {
    if (state === "downloading") return enCursoButton;
    if (fallida) return fallidaButton(fallida);
    return state === "cancelled" && retryButton({ slug, number });
  };

  return (
    <>
      <Summary {...props} />
      {offline && (
        <Notice>
          {(current || isPending) && "Lo que ya está en cola sigue bajando. "}
          “Reintentar” y “Volver a descargar” vuelven cuando haya conexión con la API.
        </Notice>
      )}
      {!cola && !offline && <Notice failure>{descargasFailure}</Notice>}
      {retryFailed && !offline && <Notice failure>{retryFailure}</Notice>}
      {rejection && <Notice failure>{rejection}</Notice>}
      {current && info && (
        <DescargaEnCursoCard current={current} info={info} action={enCursoButton} />
      )}
      {!current &&
        cola?.length === 0 &&
        fallidas.length === 0 &&
        (hasSeguimientos || recent.length > 0 || canceladas.length > 0 ? (
          <Notice title="Al día">Esta PC tiene todos los Episodios que le tocan.</Notice>
        ) : (
          <Empty title="Todavía no hay nada que descargar">
            Busca un Anime y márcalo como “Estoy viendo”. Sus Episodios bajarán solos y los verás
            aquí.
          </Empty>
        ))}
      {fallidas.length > 0 && (
        <FallidasList fallidas={fallidas} system={system} actionOf={fallidaButton} />
      )}
      {rows.length > 0 && (
        <section className={styles.section} aria-labelledby="por-anime">
          <h2 id="por-anime">Por Anime</h2>
          <p>{boardText()}</p>
          <DescargasBoard
            rows={rows}
            enCurso={info}
            system={system}
            actionOf={cellButton}
            onOpenAnime={onOpenAnime}
          />
        </section>
      )}
    </>
  );
}

/** "Cambiar carpeta", y por qué no sirve la que se eligió. */
function useFolderChoice(system: string) {
  const [choice, setChoice] = useState<CarpetaChoice | null>(null);
  return {
    rejection:
      choice?.status === "rejected" &&
      `No se puede usar ${choice.path}. ${carpetaRejection(choice.problem, choice.path, system)}`,
    /** Devuelve si quedó elegida otra. */
    async chooseFolder() {
      const next = await window.riceAnime.chooseCarpetaRaiz();
      setChoice(next);
      return next.status === "chosen";
    },
  };
}

/** Dónde se guarda, y cuándo fue la última Sincronización. */
function Summary({ syncedAt, failed, isSyncing, offline, onOpenAjustes }: DescargasViewProps) {
  const carpeta = useCarpetaRaiz();
  const now = useNow();
  const syncText = () => {
    if (isSyncing) return "Buscando qué le toca a esta PC";
    if (offline || failed || !syncedAt) return "No sabemos si hay Episodios nuevos";
    return `Actualizado ${agoText(new Date(syncedAt), now)}`;
  };
  return (
    <p className={styles.summary}>
      {carpeta && `En ${carpeta.path}`}
      {carpeta && carpeta.freeBytes !== null && `, ${sizeText(carpeta.freeBytes)} libres`}
      {carpeta && ". "}
      <span role="status">{syncText()}</span>.{" "}
      <button type="button" onClick={onOpenAjustes}>
        Ajustes
      </button>
    </p>
  );
}

interface EmptyProps {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

function Empty({ title, children, action }: EmptyProps) {
  return (
    <div className={styles.empty}>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}

function DescargasLoading() {
  return (
    <div className={styles.loading} aria-busy="true">
      <p role="status" className="visually-hidden">
        Cargando las Descargas
      </p>
      <Skeleton width="60%" height={14} />
      <Skeleton height={138} borderRadius={12} />
      <div className={styles.section}>
        <h2>Por Anime</h2>
        <Skeleton width="60%" height={13} />
        <Skeleton height={220} borderRadius={12} />
      </div>
    </div>
  );
}
