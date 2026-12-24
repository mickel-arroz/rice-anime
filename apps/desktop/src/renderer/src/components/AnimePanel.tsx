import { useState } from "react";
import type { AnimeDetail, AnimeVisto } from "../../../shared/jkanime.ts";
import { useFolderChoice } from "../ajustes.ts";
import { type Descargas, useAnimeDescargas, useEnCursoInfo } from "../descargas.ts";
import { enEstaPc } from "../en-esta-pc.ts";
import { planStart, type StartChoice } from "../episodio-inicio.ts";
import { useAnimeDetail } from "../jkanime.ts";
import { askFailure, downloadsOff, savedAnimeNotice } from "../messages.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./AnimePanel.module.css";
import { Button } from "./Button.tsx";
import { EpisodioPanel, EpisodioPanelLoading, StartPanel } from "./EpisodioPanel.tsx";
import { JkanimeNotice } from "./JkanimeNotice.tsx";
import { Notice } from "./Notice.tsx";
import { type FollowMode, SeguimientoActions } from "./SeguimientoActions.tsx";
import { SidePanel } from "./SidePanel.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface AnimePanelProps {
  slug: string;
  /** El que ya se conocía, para nombrar el panel mientras carga. */
  title: string;
  needsVerification: boolean;
  seguimientos: Seguimientos;
  /** Sin conexión con la API no se puede seguir ni dejar de ver. */
  offline: boolean;
  /** Esta PC es un Dispositivo descargador. */
  isDownloading: boolean;
  descargas: Descargas;
  /** El nombre del sistema: "Windows". */
  system: string;
  onOpenAjustes: () => void;
  onClose: () => void;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel(props: AnimePanelProps) {
  const { slug, title, needsVerification, seguimientos, offline, onClose } = props;
  const { descargas, isDownloading, system } = props;
  const { detail, retry } = useAnimeDetail(slug);
  const { anime = null, progress = null, reading = "pending" } = detail ?? {};
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && needsVerification ? "verification" : reading;

  const { current, cola, failed, version, askFailed } = descargas;
  const terminadas = useAnimeDescargas(slug, title, version);
  const enCurso = useEnCursoInfo(current, props);
  const { rejection, chooseFolder } = useFolderChoice(system);
  const isColaPending = isDownloading && !cola && !failed && !offline;
  const seguimiento = seguimientos.find(slug);
  /** Lo elegido mientras se pregunta el Episodio de inicio; `null` si no se está preguntando. */
  const [choice, setChoice] = useState<StartChoice | null>(null);
  /** De una lista incompleta no se sabe ni el último Episodio ni los demás: aún no se elige. */
  const canFollow = anime?.complete === true;
  const isUpToDate = reading === "read" || reading === "missing";
  const plan =
    canFollow && !seguimiento && choice !== null
      ? planStart(anime.episodios, isUpToDate, choice)
      : null;

  const followMode = (): FollowMode => {
    if (!seguimientos.seguimientos) return { status: "unknown", failed: seguimientos.failed };
    if (seguimiento) return { status: "following" };
    if (plan) return { status: "choosing", plan };
    return { status: "not-following", canFollow };
  };

  /** Los Episodios y qué es de cada uno en esta PC. */
  const episodioPanel = ({ episodios }: AnimeVisto, state: object) => (
    <EpisodioPanel
      {...state}
      slug={slug}
      episodios={episodios}
      start={seguimiento?.startEpisodio}
      enPc={
        terminadas && !isColaPending
          ? enEstaPc(slug, {
              current,
              cola,
              // Las del estado, que llegan antes.
              exitosas: [...descargas.exitosas, ...terminadas.exitosas],
              fallidas: [...descargas.fallidas, ...terminadas.fallidas],
              canceladas: [...descargas.canceladas, ...terminadas.canceladas],
            })
          : null
      }
      isDownloading={isDownloading}
      isColaKnown={cola !== null}
      context={{ ...descargas, enCurso, offline, system, chooseFolder }}
    />
  );

  const content = () => {
    if (anime?.complete) {
      return (
        <>
          <Header {...anime} />
          <SavedNotice problem={problem} />
          {!isDownloading && (
            <Notice
              title={downloadsOff}
              action={
                <Button variant="outline" onClick={props.onOpenAjustes}>
                  Activar
                </Button>
              }
            >
              Lo que sigues bajará en tus otros Dispositivos que sí descargan.
            </Notice>
          )}
          {plan && plan.last !== null && (
            <p className={styles.question}>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</p>
          )}
          {askFailed === slug && !offline && <Notice failure>{askFailure}</Notice>}
          {rejection && <Notice failure>{rejection}</Notice>}
          {plan ? (
            <StartPanel
              episodios={anime.episodios}
              isUpdating={problem === "pending"}
              start={plan.start}
              onPick={setChoice}
            />
          ) : (
            episodioPanel(anime, { isUpdating: problem === "pending" })
          )}
        </>
      );
    }
    if (problem !== "pending" && problem !== "read") {
      return (
        <>
          {anime && <Header {...anime} />}
          {problem === "missing" ? (
            <Notice>jkanime ya no tiene este Anime.</Notice>
          ) : (
            <JkanimeNotice problem={problem} onRetry={retry} />
          )}
          {anime && episodioPanel(anime, { isPartial: true })}
        </>
      );
    }
    if (!progress) return <LoadingAnime />;
    return (
      <>
        <Header {...progress} />
        <EpisodioPanelLoading read={progress.read} total={progress.total} />
      </>
    );
  };

  return (
    <SidePanel
      label={anime?.title ?? title}
      onClose={onClose}
      footer={(closeButton) => (
        <SeguimientoActions
          mode={followMode()}
          change={seguimientos.changeOf(slug)}
          offline={offline}
          closeButton={closeButton}
          onChoose={setChoice}
          onCancel={() => setChoice(null)}
          onFollow={async (start) => {
            // Si falla, sigue a la vista lo que había elegido.
            if (await seguimientos.follow(slug, anime?.title ?? title, start)) setChoice(null);
          }}
          onUnfollow={() => {
            // Si lo vuelve a seguir, se pregunta desde cero.
            setChoice(null);
            seguimientos.unfollow(slug, anime?.title ?? title);
          }}
          onRetry={seguimientos.retry}
        />
      )}
    >
      {content()}
    </SidePanel>
  );
}

function Header({ title, imageUrl, description }: Omit<AnimeVisto, "episodios" | "complete">) {
  return (
    <div className={styles.head}>
      <span className={styles.cover}>
        <AnimeImage url={imageUrl} />
      </span>
      <div className={styles.headText}>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
    </div>
  );
}

/** Lo guardado está a la vista, pero no se pudo comprobar en jkanime. */
function SavedNotice({ problem }: { problem: AnimeDetail["reading"] }) {
  if (problem === "pending" || problem === "read") return null;
  if (problem === "missing") {
    return <Notice>Ves los Episodios guardados. jkanime ya no tiene este Anime.</Notice>;
  }
  // La franja, que tiene el mismo botón, queda detrás del panel.
  const action = problem === "verification" && (
    <Button variant="outline" onClick={() => window.riceAnime.openVerification()}>
      Pasar verificación
    </Button>
  );
  return (
    <Notice failure action={action}>
      {savedAnimeNotice}
    </Notice>
  );
}

function LoadingAnime() {
  return (
    <div className={styles.loading} aria-busy="true">
      <p role="status" className="visually-hidden">
        Leyendo el Anime en jkanime
      </p>
      <div className={styles.head}>
        <Skeleton width={104} height={148} borderRadius={8} />
        <div className={styles.headLoading}>
          <Skeleton width="70%" height={26} />
          <Skeleton height={14} />
          <Skeleton width="90%" height={14} />
        </div>
      </div>
      <Skeleton height={260} borderRadius={12} />
    </div>
  );
}
