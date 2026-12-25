import {
  type FichaElegida,
  type FichaRef,
  type FichasDeAnime,
  isSameFicha,
  type Sitio,
  type SitioId,
  sitioOf,
  sitioRespaldo,
} from "@rice-anime/shared";
import { useEffect, useEffectEvent, useState } from "react";
import type { DispositivosState } from "../../../shared/dispositivos.ts";
import type { AnimeConTitulo, AnimeDetail, SitiosState } from "../../../shared/sitios.ts";
import { useFolderChoice } from "../ajustes.ts";
import { atrasoNotice } from "../atraso.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { enEstaPc, faltanEnEstaPc } from "../en-esta-pc.ts";
import { planStart, type StartChoice } from "../episodio-inicio.ts";
import { availableIn, episodiosDeAnime, quitadasOffer } from "../fichas.ts";
import { useFichasDeAnime } from "../fichas-de-anime.ts";
import { savedAnimeNotice } from "../messages.ts";
import { useOtrosDispositivos } from "../otros-dispositivos.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { useAnimeDetail } from "../sitio.ts";
import { isSoloEnRespaldoSeguido, soloEnRespaldo } from "../solo-en-respaldo.ts";
import { useNow } from "../useNow.ts";
import { AnimeHeader, StartQuestion } from "./AnimeHeader.tsx";
import styles from "./AnimePanel.module.css";
import { ElegirFicha } from "./ElegirFicha.tsx";
import { EpisodioPanel, EpisodioPanelLoading, StartPanel } from "./EpisodioPanel.tsx";
import { FichasSection } from "./FichasSection.tsx";
import { QuitadasNotice } from "./QuitadasNotice.tsx";
import { type FollowMode, SeguimientoActions } from "./SeguimientoActions.tsx";
import { SitioNotice } from "./SitioNotice.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { SidePanel, SidePanelContent } from "./ui/SidePanel.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

interface AnimePanelProps {
  ficha: FichaRef;
  /** El que ya se conocía, para nombrar el panel mientras carga. */
  title: string;
  /** La búsqueda dijo que no está en AnimeAV1. */
  isSoloEnRespaldo: boolean;
  /** Qué Sitios piden la verificación. */
  sitios: SitiosState;
  /** Se abre eligiendo su Ficha en ese Sitio. */
  elegirEn?: SitioId | null;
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
  /** Al corregir sus Fichas, la principal pasó a ser otra: es la que se ve desde entonces. */
  onFichaChange: (ficha: AnimeConTitulo) => void;
  onClose: () => void;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel(props: AnimePanelProps) {
  const { title, sitios, seguimientos, offline, onClose } = props;
  const { sitio, slug } = props.ficha;
  const ficha = { sitio, slug };
  const { name: sitioName } = sitioOf(sitio);
  const { descargas, enCurso, isColaPending, isDownloading, system } = props;
  const { detail, retry } = useAnimeDetail(ficha);
  const { anime = null, progress = null, reading = "pending" } = detail ?? {};
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && sitios[sitio].isBlocked ? "verification" : reading;

  const { cola, askFailed } = descargas;
  useEffect(() => {
    // Si falla, se ve lo que ya se sabía.
    window.riceAnime.checkAnimeDescargas({ sitio, slug }, title).catch(() => {});
  }, [sitio, slug, title]);
  const otros = useOtrosDispositivos(ficha, props.dispositivos);
  const { rejection, chooseFolder } = useFolderChoice(system);
  const seguimiento = seguimientos.find(ficha);
  const tag = isSoloEnRespaldoSeguido(seguimiento, props.isSoloEnRespaldo) ? soloEnRespaldo : null;
  const deAnime = useFichasDeAnime(ficha, {
    known: anime && `${anime.complete} ${anime.episodios.length}`,
    offline,
    followed: seguimiento?.fichas,
  });
  const { fichas } = deAnime;
  const now = useNow();
  /** El Sitio en el que se está eligiendo la Ficha. */
  const [elegirEn, setElegirEn] = useState<SitioId | null>(props.elegirEn ?? null);
  /** A dónde vuelve el foco después. */
  const [focusOn, setFocusOn] = useState<SitioId | "title" | null>(null);
  const closeElegir = (next: SitioId | "title") => {
    setFocusOn(next);
    setElegirEn(null);
  };
  /** El Anime se ve siempre por su Ficha principal. Devuelve si tiene alguna. */
  const showPrincipal = ({ sitios }: FichasDeAnime) => {
    const principal = sitios.find((one) => one.ficha);
    if (!principal?.ficha) return false;
    const next = { sitio: principal.sitio, slug: principal.ficha.slug };
    if (!isSameFicha(next, ficha)) props.onFichaChange({ ...next, title: principal.ficha.title });
    return true;
  };
  // Se pudo abrir por otra: por ejemplo, desde un resultado de jkanime de un Anime que no sigue.
  const fichasFound = useEffectEvent(showPrincipal);
  useEffect(() => {
    if (fichas) fichasFound(fichas);
  }, [fichas]);
  /** Guarda cuál es la Ficha en un Sitio. Devuelve si se pudo. */
  const chooseFicha = async (en: SitioId, elegida: FichaElegida) => {
    const saved = await deAnime.choose(en, elegida);
    return saved !== null && showPrincipal(saved);
  };

  /** Lo elegido mientras se pregunta el Episodio de inicio; `null` si no se está preguntando. */
  const [choice, setChoice] = useState<StartChoice | null>(null);
  /** De una lista incompleta no se sabe ni el último Episodio ni los demás: aún no se elige. */
  const canFollow = anime?.complete === true;
  /** Los de todas sus Fichas: el último puede tenerlo solo la que no se está viendo. */
  const episodios = episodiosDeAnime(anime?.episodios ?? [], fichas);
  const isUpToDate =
    (reading === "read" || reading === "missing") && (fichas !== null || deAnime.failed);
  const plan =
    canFollow && !seguimiento && choice !== null ? planStart(episodios, isUpToDate, choice) : null;

  const followMode = (): FollowMode => {
    if (!seguimientos.seguimientos) return { status: "unknown", failed: seguimientos.failed };
    if (seguimiento) return { status: "following" };
    if (plan) return { status: "choosing", plan };
    return { status: "not-following", canFollow };
  };

  /** Los Episodios y qué es de cada uno. */
  const episodioPanel = (state: object) => {
    const isAvailable = availableIn(anime?.episodios ?? [], fichas);
    const offer = quitadasOffer(ficha, isAvailable, descargas);
    const atraso = fichas && atrasoNotice(fichas, isAvailable, now);
    return (
      <div className={styles.episodios} tabIndex={-1}>
        {atraso && (
          <Notice
            title={atraso.title}
            action={
              atraso.canChoose && (
                <Button
                  variant="outline"
                  disabled={offline}
                  onClick={() => setElegirEn(sitioRespaldo.id)}
                >
                  Elegir Ficha
                </Button>
              )
            }
          >
            {atraso.text}
          </Notice>
        )}
        {offer && (
          <QuitadasNotice
            offer={offer}
            cannotAsk={offline || descargas.isAsking}
            onKeep={() => descargas.keepQuitadas(ficha)}
            onRedownload={(numbers) => descargas.redownloadQuitadas(ficha, numbers)}
          />
        )}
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
          context={{
            ...descargas,
            ...{ enCurso, offline, system, chooseFolder },
            onChooseFicha: ({ en }) => setElegirEn(en),
          }}
        />
      </div>
    );
  };

  const content = () => {
    if (anime?.complete) {
      return (
        <>
          <AnimeHeader {...anime} tag={tag} />
          <SavedNotice sitio={sitioOf(sitio)} problem={problem} />
          {plan && plan.last !== null && (
            <StartQuestion>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</StartQuestion>
          )}
          {askFailed && isSameFicha(askFailed.ficha, ficha) && !offline && (
            <Notice failure>{askFailed.text}</Notice>
          )}
          {rejection && <Notice failure>{rejection}</Notice>}
          {plan ? (
            <StartPanel
              ficha={ficha}
              episodios={episodios}
              isUpdating={problem === "pending"}
              isDownloading={isDownloading}
              start={plan.start}
              onPick={setChoice}
            />
          ) : (
            episodioPanel({ isUpdating: problem === "pending" })
          )}
        </>
      );
    }
    if (problem !== "pending" && problem !== "read") {
      return (
        <>
          {anime && <AnimeHeader {...anime} tag={tag} />}
          {problem === "missing" ? (
            <Notice>{sitioName} ya no tiene este Anime.</Notice>
          ) : (
            <SitioNotice sitio={sitioOf(sitio)} problem={problem} onRetry={retry} />
          )}
          {anime && episodioPanel({ isPartial: true })}
        </>
      );
    }
    if (!progress) return <LoadingAnime sitio={sitioName} />;
    return (
      <>
        <AnimeHeader {...progress} tag={tag} />
        <EpisodioPanelLoading read={progress.read} total={progress.total} />
      </>
    );
  };

  if (elegirEn) {
    const elegido = sitioOf(elegirEn);
    return (
      <SidePanel label={`Elegir la Ficha de ${elegido.name}`} onClose={onClose}>
        <ElegirFicha
          key={elegirEn}
          ficha={ficha}
          title={anime?.title ?? title}
          sitio={elegido}
          conocida={fichas?.sitios.find((one) => one.sitio !== elegirEn && one.ficha) ?? null}
          isBlocked={sitios[elegirEn].isBlocked}
          offline={offline}
          isDownloading={isDownloading}
          seguimientoOf={seguimientos.find}
          onSave={async (elegida) => {
            const isSaved = await chooseFicha(elegirEn, elegida);
            if (isSaved) closeElegir("title");
            return isSaved;
          }}
          onBack={() => closeElegir(elegirEn)}
        />
      </SidePanel>
    );
  }

  /** Mientras se elige el inicio solo se pregunta eso; de uno que no se pudo leer nunca no se sabe nada. */
  const hasFichas = !plan && (anime !== null || problem === "pending" || problem === "read");
  return (
    <SidePanel label={anime?.title ?? title} onClose={onClose}>
      <SidePanelContent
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
        {hasFichas && (
          <FichasSection
            title={anime?.title ?? title}
            fichas={fichas}
            failed={deAnime.failed}
            offline={offline}
            focusOn={focusOn}
            onRetry={deAnime.retry}
            onChoose={setElegirEn}
            onRemove={(en) => chooseFicha(en, { slug: null })}
          />
        )}
      </SidePanelContent>
    </SidePanel>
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
