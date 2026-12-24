import { type ReactNode, useLayoutEffect, useRef } from "react";
import type { AnimeVisto } from "../../../shared/jkanime.ts";
import { useAnimeDetail } from "../jkanime.ts";
import { savedAnimeNotice } from "../messages.ts";
import { AnimeImage } from "./AnimeImage.tsx";
import styles from "./AnimePanel.module.css";
import { Button } from "./Button.tsx";
import { EpisodioPanel, EpisodioPanelLoading } from "./EpisodioPanel.tsx";
import { JkanimeNotice } from "./JkanimeNotice.tsx";
import { Notice } from "./Notice.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface AnimePanelProps {
  slug: string;
  /** El que ya se conocía, para nombrar el panel mientras carga. */
  title: string;
  needsVerification: boolean;
  onClose: () => void;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel({ slug, title, needsVerification, onClose }: AnimePanelProps) {
  const { detail, retry } = useAnimeDetail(slug);
  const { anime = null, progress = null, reading = "pending" } = detail ?? {};
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && needsVerification ? "verification" : reading;

  const content = () => {
    if (anime) {
      return (
        <>
          <Header {...anime} />
          <SavedNotice problem={problem} />
          <EpisodioPanel episodios={anime.episodios} isUpdating={problem === "pending"} />
        </>
      );
    }
    if (problem === "missing") return <Notice>jkanime ya no tiene este Anime.</Notice>;
    if (problem !== "pending" && problem !== "read") {
      return <JkanimeNotice problem={problem} onRetry={retry} />;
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
    <SidePanel label={anime?.title ?? title} onClose={onClose}>
      {content()}
    </SidePanel>
  );
}

function Header({ title, imageUrl, description }: Omit<AnimeVisto, "episodios">) {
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
function SavedNotice({ problem }: { problem: string }) {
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
  return <Notice action={action}>{savedAnimeNotice}</Notice>;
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
  children: ReactNode;
}

/**
 * Panel a la derecha, con lo demás detrás de un velo. Se cierra con "Cerrar", con Escape o pulsando
 * fuera. El `<dialog>` modal retiene el foco y, al cerrarse, lo devuelve a donde estaba.
 */
function SidePanel({ label, onClose, children }: SidePanelProps) {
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
        <footer className={styles.foot}>
          <Button ref={closeButton} variant="quiet" onClick={() => dialog.current?.close()}>
            Cerrar
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
