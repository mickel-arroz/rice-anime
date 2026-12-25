import { type FichaRef, isSameFicha, type Sitio, sitioOf } from "@rice-anime/shared";
import { useEffect, useState } from "react";
import type { DispositivosState } from "../../../shared/dispositivos.ts";
import type { AnimeDetail, AnimeVisto } from "../../../shared/sitios.ts";
import { useFolderChoice } from "../ajustes.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { enEstaPc, faltanEnEstaPc } from "../en-esta-pc.ts";
import { planStart, type StartChoice } from "../episodio-inicio.ts";
import { savedAnimeNotice } from "../messages.ts";
import { useOtrosDispositivos } from "../otros-dispositivos.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { useAnimeDetail } from "../sitio.ts";
import { isSoloEnRespaldoSeguido, soloEnRespaldo } from "../solo-en-respaldo.ts";
import styles from "./AnimePanel.module.css";
import { EpisodioPanel, EpisodioPanelLoading, StartPanel } from "./EpisodioPanel.tsx";
import { type FollowMode, SeguimientoActions } from "./SeguimientoActions.tsx";
import { SitioNotice } from "./SitioNotice.tsx";
import { AnimeImage } from "./ui/AnimeImage.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { SidePanel } from "./ui/SidePanel.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { Tag } from "./ui/Tag.tsx";

interface AnimePanelProps {
  ficha: FichaRef;
  /** El que ya se conocía, para nombrar el panel mientras carga. */
  title: string;
  /** La búsqueda dijo que no está en AnimeAV1. */
  isSoloEnRespaldo: boolean;
  /** Su Sitio pide la verificación. */
  needsVerification: boolean;
  seguimientos: Seguimientos;
  /** Sin conexión con la API no se puede seguir ni dejar de ver. */
  offline: boolean;
  /** Esta PC es un Dispositivo descargador. */
  isDownloading: boolean;
  descargas: Descargas;
  /** Lo que se dice de la que está en curso. */
  enCurso: EnCursoInfo | null;
  /** Todavía se pregunta qué le toca a esta PC. */
  isColaPending: boolean;
  /** El nombre del sistema: "Windows". */
  system: string;
  dispositivos: DispositivosState;
  onClose: () => void;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel(props: AnimePanelProps) {
  const { title, needsVerification, seguimientos, offline, onClose } = props;
  const { sitio, slug } = props.ficha;
  const ficha = { sitio, slug };
  const { name: sitioName } = sitioOf(sitio);
  const { descargas, enCurso, isColaPending, isDownloading, system } = props;
  const { detail, retry } = useAnimeDetail(ficha);
  const { anime = null, progress = null, reading = "pending" } = detail ?? {};
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && needsVerification ? "verification" : reading;

  const { cola, askFailed } = descargas;
  useEffect(() => {
    // Si falla, se ve lo que ya se sabía.
    window.riceAnime.checkAnimeDescargas({ sitio, slug }, title).catch(() => {});
  }, [sitio, slug, title]);
  const otros = useOtrosDispositivos(ficha, props.dispositivos);
  const { rejection, chooseFolder } = useFolderChoice(system);
  const seguimiento = seguimientos.find(ficha);
  const tag = isSoloEnRespaldoSeguido(seguimiento, props.isSoloEnRespaldo) ? soloEnRespaldo : null;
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

  /** Los Episodios y qué es de cada uno. */
  const episodioPanel = ({ episodios }: AnimeVisto, state: object) => (
    <EpisodioPanel
      {...state}
      ficha={ficha}
      episodios={episodios}
      start={seguimiento?.startEpisodio}
      enPc={isColaPending ? null : enEstaPc(ficha, descargas)}
      isDownloading={isDownloading}
      isColaKnown={cola !== null}
      faltan={faltanEnEstaPc(
        ficha,
        episodios.map(({ number }) => number),
        seguimiento?.startEpisodio,
        descargas,
      )}
      otros={otros}
      context={{ ...descargas, enCurso, offline, system, chooseFolder }}
    />
  );

  const content = () => {
    if (anime?.complete) {
      return (
        <>
          <Header {...anime} tag={tag} />
          <SavedNotice sitio={sitioOf(sitio)} problem={problem} />
          {plan && plan.last !== null && (
            <p className={styles.question}>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</p>
          )}
          {askFailed && isSameFicha(askFailed.ficha, ficha) && !offline && (
            <Notice failure>{askFailed.text}</Notice>
          )}
          {rejection && <Notice failure>{rejection}</Notice>}
          {plan ? (
            <StartPanel
              ficha={ficha}
              episodios={anime.episodios}
              isUpdating={problem === "pending"}
              isDownloading={isDownloading}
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
          {anime && <Header {...anime} tag={tag} />}
          {problem === "missing" ? (
            <Notice>{sitioName} ya no tiene este Anime.</Notice>
          ) : (
            <SitioNotice sitio={sitioOf(sitio)} problem={problem} onRetry={retry} />
          )}
          {anime && episodioPanel(anime, { isPartial: true })}
        </>
      );
    }
    if (!progress) return <LoadingAnime sitio={sitioName} />;
    return (
      <>
        <Header {...progress} tag={tag} />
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
          sitio={sitioName}
          mode={followMode()}
          change={seguimientos.changeOf(ficha)}
          offline={offline}
          closeButton={closeButton}
          onChoose={setChoice}
          onCancel={() => setChoice(null)}
          onFollow={async (start) => {
            // Si falla, sigue a la vista lo que había elegido.
            if (await seguimientos.follow(ficha, anime?.title ?? title, start)) setChoice(null);
          }}
          onUnfollow={() => {
            // Si lo vuelve a seguir, se pregunta desde cero.
            setChoice(null);
            seguimientos.unfollow(ficha, anime?.title ?? title);
          }}
          onRetry={seguimientos.retry}
        />
      )}
    >
      {content()}
    </SidePanel>
  );
}

interface HeaderProps extends Omit<AnimeVisto, "episodios" | "complete"> {
  tag: string | null;
}

function Header({ title, imageUrl, description, tag }: HeaderProps) {
  return (
    <div className={styles.head}>
      <span className={styles.cover}>
        <AnimeImage url={imageUrl} />
      </span>
      <div className={styles.headText}>
        <h2>{title}</h2>
        {tag && <Tag>{tag}</Tag>}
        {description && <p>{description}</p>}
      </div>
    </div>
  );
}

/** Lo guardado está a la vista, pero no se pudo comprobar en su Sitio. */
function SavedNotice({ sitio, problem }: { sitio: Sitio; problem: AnimeDetail["reading"] }) {
  if (problem === "pending" || problem === "read") return null;
  if (problem === "missing") {
    return <Notice>Ves los Episodios guardados. {sitio.name} ya no tiene este Anime.</Notice>;
  }
  // La franja, que tiene el mismo botón, queda detrás del panel.
  const action = problem === "verification" && (
    <Button variant="outline" onClick={() => window.riceAnime.openVerification(sitio.id)}>
      Pasar verificación
    </Button>
  );
  return (
    <Notice failure action={action}>
      {savedAnimeNotice(sitio.name)}
    </Notice>
  );
}

function LoadingAnime({ sitio }: { sitio: string }) {
  return (
    <div className={styles.loading} aria-busy="true">
      <p role="status" className="visually-hidden">
        Leyendo el Anime en {sitio}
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
