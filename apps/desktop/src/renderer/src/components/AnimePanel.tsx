import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { AnimeDetail, AnimeVisto } from "../../../shared/jkanime.ts";
import { planStart, type StartChoice } from "../episodio-inicio.ts";
import { useAnimeDetail } from "../jkanime.ts";
import { savedAnimeNotice } from "../messages.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./AnimePanel.module.css";
import { Button } from "./Button.tsx";
import { EpisodioPanel, EpisodioPanelLoading } from "./EpisodioPanel.tsx";
import { JkanimeNotice } from "./JkanimeNotice.tsx";
import { Notice } from "./Notice.tsx";
import { type FollowMode, SeguimientoActions } from "./SeguimientoActions.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface AnimePanelProps {
  slug: string;
  /** El que ya se conocía, para nombrar el panel mientras carga. */
  title: string;
  needsVerification: boolean;
  seguimientos: Seguimientos;
  /** Sin conexión con la API no se puede seguir ni dejar de ver. */
  offline: boolean;
  onClose: () => void;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel(props: AnimePanelProps) {
  const { slug, title, needsVerification, seguimientos, offline, onClose } = props;
  const { detail, retry } = useAnimeDetail(slug);
  const { anime = null, progress = null, reading = "pending" } = detail ?? {};
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && needsVerification ? "verification" : reading;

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

  const content = () => {
    if (anime?.complete) {
      return (
        <>
          <Header {...anime} />
          <SavedNotice problem={problem} />
          {plan && plan.last !== null && (
            <p className={styles.question}>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</p>
          )}
          <EpisodioPanel
            // Al empezar a elegir vuelve al último tramo, donde está el sugerido.
            key={plan ? "choosing" : "viewing"}
            episodios={anime.episodios}
            isUpdating={problem === "pending"}
            start={plan ? plan.start : seguimiento?.startEpisodio}
            onPick={plan ? setChoice : undefined}
          />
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
          {anime && <EpisodioPanel episodios={anime.episodios} isPartial />}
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
function SavedNotice({ problem }: { problem: AnimeDetail["reading"] | "verification" }) {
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
      <Skeleton height={180} borderRadius={12} />
      <Skeleton width="70%" height={28} />
      <Skeleton height={14} />
      <Skeleton height={260} borderRadius={12} />
    </div>
  );
}

interface SidePanelProps {
  label: string;
  onClose: () => void;
  /** El pie, que coloca el botón "Cerrar". */
  footer: (closeButton: ReactNode) => ReactNode;
  children: ReactNode;
}

/**
 * Panel a la derecha, con lo demás detrás de un velo. Se cierra con "Cerrar", con Escape o pulsando
 * fuera. El `<dialog>` modal retiene el foco y, al cerrarse, lo devuelve a donde estaba.
 */
function SidePanel({ label, onClose, footer, children }: SidePanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // Si no, el foco inicial depende de si el contenido se puede desplazar.
    closeButton.current?.focus();
    // Al quitarlo de la página sin cerrarlo, el foco se perdería.
    return () => element?.close();
  }, []);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: con el teclado se cierra con Escape.
    <dialog
      ref={dialog}
      className={styles.panel}
      aria-label={label}
      onClose={(event) => {
        // En desarrollo, React lo cierra y lo vuelve a abrir al montarlo.
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        // El contenido cubre todo el panel: un clic en el propio `dialog` es en el velo.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className={styles.content}>
        <div className={styles.body}>{children}</div>
        {footer(
          <Button ref={closeButton} variant="quiet" onClick={() => dialog.current?.close()}>
            Cerrar
          </Button>,
        )}
      </div>
    </dialog>
  );
}
