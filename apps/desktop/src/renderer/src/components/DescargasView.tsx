import { episodioGraceMs, type FichaRef, minuteMs } from "@rice-anime/shared";
import { type RefObject, useRef } from "react";
import {
  type DescargasDeEstaPc,
  type FichaPorElegir,
  fichasIn,
} from "../../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../../shared/sitios.ts";
import { sizeText } from "../../../shared/sizes.ts";
import { useCarpetaRaiz, useFolderChoice } from "../ajustes.ts";
import { agoText } from "../dates.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { hasPendientes, isFallida } from "../en-esta-pc.ts";
import { descargasFailure, downloadsOff } from "../messages.ts";
import { tableroRows } from "../tablero.ts";
import { isWaiting } from "../useEspera.ts";
import { useNow } from "../useNow.ts";
import { ApartadosList } from "./ApartadosList.tsx";
import { DescargaButton, type DescargasContext } from "./DescargaButton.tsx";
import { DescargaEnCursoCard } from "./DescargaEnCursoCard.tsx";
import { DescargasBoard } from "./DescargasBoard.tsx";
import styles from "./DescargasView.module.css";
import { Empty } from "./Empty.tsx";
import { FallidasList } from "./FallidasList.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { QuietLoading } from "./ui/QuietLoading.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { ViewHead } from "./ViewHead.tsx";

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
  /** Sigue ese Anime, o todavía no se sabe. */
  isFollowed: (ficha: FichaRef) => boolean;
  onOpenAnime: (anime: AnimeConTitulo) => void;
  /** Abre la elección de la Ficha de ese Anime. */
  onChooseFicha: (anime: FichaPorElegir) => void;
  onOpenAjustes: () => void;
  onClose: () => void;
}

/** Descargas, en el lugar de "Estoy viendo". */
export function DescargasView(props: DescargasViewProps) {
  const { isColaPending, isSyncing, sync, offline, onClose } = props;
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <ViewHead title="Descargas" titleRef={title} onClose={onClose}>
        {(props.isDownloading || hasDescargas(props)) && !isColaPending && (
          <Button variant="secondary" disabled={offline || isSyncing} onClick={sync}>
            {isSyncing ? "Actualizando" : "Actualizar"}
          </Button>
        )}
      </ViewHead>
      {isColaPending ? <DescargasLoading /> : <Content {...props} viewTitle={title} />}
    </>
  );
}

/** Hay algo que mostrar aunque esta PC no descargue sola. */
const hasDescargas = (fuentes: DescargasDeEstaPc) =>
  hasPendientes(fuentes) || fuentes.terminadas.length > 0;

interface ContentProps extends DescargasViewProps {
  viewTitle: RefObject<HTMLHeadingElement | null>;
}

function Content(props: ContentProps) {
  const { current, cola, apartados, terminadas, askFailed, enCurso } = props;
  const { isDownloading, offline, system, hasSeguimientos, onOpenAnime, onOpenAjustes } = props;
  const { rejection, chooseFolder } = useFolderChoice(system);
  const activate = (
    <Button variant="primary" onClick={onOpenAjustes}>
      Activar en Ajustes
    </Button>
  );
  if (!isDownloading && !hasDescargas(props)) {
    return (
      <Empty title={downloadsOff} action={activate}>
        Elige una carpeta, actívalo y los Episodios nuevos de lo que sigues bajarán solos a esta
        computadora.
      </Empty>
    );
  }
  const rows = tableroRows(props);
  const fallidas = terminadas.filter(isFallida);
  const isPending = cola !== null && cola.length > 0;
  /** No queda nada por hacer. */
  const isIdle = !current && cola?.length === 0 && apartados.length === 0;
  const boardText = () => {
    if (!isPending) return "Pulsa un Episodio para ver qué pasó con él.";
    if (enCurso?.isColaStopped) return "La cola espera a la Descarga en curso.";
    if (
      !current &&
      cola?.every(({ episodios }) => episodios.every((one) => isWaiting(one.readyAt)))
    )
      return `Lo que acaba de salir espera ${episodioGraceMs / minuteMs} minutos, para dar tiempo a que estén todos sus reproductores.`;
    const order = "La cola baja de uno en uno, del más antiguo al más nuevo.";
    return apartados.length > 0 ? `${order} Los que te esperan no la detienen.` : order;
  };

  const fichasDe = (ficha: FichaRef) => fichasIn(props.emparejados, ficha);
  const context: DescargasContext = { ...props, chooseFolder, fichasDe };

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
      {askFailed && !offline && <Notice failure>{askFailed.text}</Notice>}
      {rejection && <Notice failure>{rejection}</Notice>}
      {current && enCurso && (
        <DescargaEnCursoCard
          current={current}
          info={enCurso}
          fichas={fichasDe(current)}
          action={
            <DescargaButton
              ficha={current}
              episodio={{ number: current.number, state: "downloading" }}
              context={context}
            />
          }
        />
      )}
      {!isDownloading && isIdle && (
        <Notice title={downloadsOff} action={activate}>
          Actívalo y los Episodios nuevos de lo que sigues bajarán solos.
        </Notice>
      )}
      {isDownloading &&
        isIdle &&
        fallidas.length === 0 &&
        (hasSeguimientos || terminadas.length > 0 ? (
          <Notice title="Al día">Esta PC tiene todos los Episodios que le tocan.</Notice>
        ) : (
          <Empty title="Todavía no hay nada que descargar">
            Busca un Anime y márcalo como “Estoy viendo”. Sus Episodios bajarán solos y los verás
            aquí.
          </Empty>
        ))}
      {apartados.length > 0 && (
        <ApartadosList
          apartados={apartados}
          hasMore={current !== null || isPending}
          viewTitle={props.viewTitle}
          onOpenAnime={onOpenAnime}
          onChoose={props.onChooseFicha}
        />
      )}
      {fallidas.length > 0 && (
        <FallidasList fallidas={fallidas} isFollowed={props.isFollowed} context={context} />
      )}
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
    if (offline || failed || !syncedAt) return "No sabemos si hay Episodios nuevos";
    return `Actualizado ${agoText(new Date(syncedAt), now)}`;
  };
  return (
    <p className={styles.summary}>
      {carpeta && `En ${carpeta.path}`}
      {carpeta && carpeta.freeBytes !== null && `, ${sizeText(carpeta.freeBytes)} libres`}
      {carpeta && ". "}
      <span role="status">
        <QuietLoading loading={isSyncing && "Buscando qué le toca a esta PC"}>
          {syncText()}
        </QuietLoading>
      </span>
      .{" "}
      <Button variant="link" onClick={onOpenAjustes}>
        Ajustes
      </Button>
    </p>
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
