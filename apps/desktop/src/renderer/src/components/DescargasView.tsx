import type { ReactNode } from "react";
import type { AnimeEncontrado } from "../../../shared/jkanime.ts";
import { useCarpetaRaiz, useFolderChoice } from "../ajustes.ts";
import { agoText } from "../dates.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { isFallida } from "../en-esta-pc.ts";
import { askFailure, descargasFailure, downloadsOff } from "../messages.ts";
import { sizeText } from "../sizes.ts";
import { tableroRows } from "../tablero.ts";
import { useNow } from "../useNow.ts";
import { Button } from "./Button.tsx";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import { DescargaEnCursoCard } from "./DescargaEnCursoCard.tsx";
import { DescargasBoard } from "./DescargasBoard.tsx";
import styles from "./DescargasView.module.css";
import { FallidasList } from "./FallidasList.tsx";
import { Notice } from "./Notice.tsx";
import { PageTitle } from "./PageTitle.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface DescargasViewProps extends Descargas {
  /** Lo que se dice de la que está en curso. */
  enCurso: EnCursoInfo | null;
  /** Todavía se pregunta qué le toca a esta PC. */
  isColaPending: boolean;
  /** Esta PC descarga. */
  isDownloading: boolean;
  offline: boolean;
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
  const { isColaPending, isSyncing, sync, isDownloading, offline, onClose } = props;
  return (
    <>
      <div className={styles.head}>
        <PageTitle>Descargas</PageTitle>
        <div>
          {isDownloading && !isColaPending && (
            <Button variant="secondary" disabled={offline || isSyncing} onClick={sync}>
              {isSyncing ? "Actualizando" : "Actualizar"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Volver a Estoy viendo
          </Button>
        </div>
      </div>
      {isColaPending ? <DescargasLoading /> : <Content {...props} />}
    </>
  );
}

function Content(props: DescargasViewProps) {
  const { current, cola, terminadas, askFailed, enCurso } = props;
  const { isDownloading, offline, system, hasSeguimientos, onOpenAnime, onOpenAjustes } = props;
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
  const fallidas = terminadas.filter(isFallida);
  const isPending = cola !== null && cola.length > 0;
  const boardText = () => {
    if (!isPending) return "Pulsa un Episodio para ver qué pasó con él.";
    return enCurso?.isColaStopped
      ? "La cola espera a la Descarga en curso."
      : "La cola baja de uno en uno, del más antiguo al más nuevo.";
  };

  const context: DescargasContext = { ...props, chooseFolder };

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
      {askFailed && !offline && <Notice failure>{askFailure}</Notice>}
      {rejection && <Notice failure>{rejection}</Notice>}
      {current && enCurso && (
        <DescargaEnCursoCard
          current={current}
          info={enCurso}
          action={
            <DescargaButton
              slug={current.slug}
              episodio={{ number: current.number, state: "downloading" }}
              context={context}
            />
          }
        />
      )}
      {!current &&
        cola?.length === 0 &&
        fallidas.length === 0 &&
        (hasSeguimientos || terminadas.length > 0 ? (
          <Notice title="Al día">Esta PC tiene todos los Episodios que le tocan.</Notice>
        ) : (
          <Empty title="Todavía no hay nada que descargar">
            Busca un Anime y márcalo como “Estoy viendo”. Sus Episodios bajarán solos y los verás
            aquí.
          </Empty>
        ))}
      {fallidas.length > 0 && <FallidasList fallidas={fallidas} context={context} />}
      {rows.length > 0 && (
        <section className={styles.section} aria-labelledby="por-anime">
          <h2 id="por-anime">Por Anime</h2>
          <p>{boardText()}</p>
          <DescargasBoard rows={rows} context={context} onOpenAnime={onOpenAnime} />
        </section>
      )}
    </>
  );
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
