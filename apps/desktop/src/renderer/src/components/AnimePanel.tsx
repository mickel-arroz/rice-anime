import { type FichaRef, isSameFicha, type Sitio, type SitioId, sitioOf } from "@rice-anime/shared";
import { useEffect, useRef } from "react";
import type { DispositivosState } from "../../../shared/dispositivos.ts";
import type { AnimeConTitulo, AnimeDetail, SitiosState } from "../../../shared/sitios.ts";
import { useFolderChoice } from "../ajustes.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { type Eleccion, useElegirInicio } from "../elegir-inicio.ts";
import { useElegirSueltos } from "../elegir-sueltos.ts";
import { enEstaPc } from "../en-esta-pc.ts";
import { inicioOf } from "../episodio-inicio.ts";
import { episodiosDeAnime, estadoDeAnime } from "../fichas.ts";
import { useElegirFicha } from "../fichas-de-anime.ts";
import { savedAnimeNotice } from "../messages.ts";
import { useOtrosDispositivos } from "../otros-dispositivos.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { useAnimeDetail } from "../sitio.ts";
import { isSoloEnRespaldoSeguido, soloEnRespaldo } from "../solo-en-respaldo.ts";
import { preguntaText } from "../sueltos.ts";
import { AnimeEpisodios } from "./AnimeEpisodios.tsx";
import { AnimeHeader, StartQuestion } from "./AnimeHeader.tsx";
import styles from "./AnimePanel.module.css";
import { ElegirFicha } from "./ElegirFicha.tsx";
import { EpisodioPanelLoading, StartPanel } from "./EpisodioPanel.tsx";
import { FichasSection } from "./FichasSection.tsx";
import { Relacionados } from "./Relacionados.tsx";
import { type FollowMode, SeguimientoActions } from "./SeguimientoActions.tsx";
import { SitioNotice } from "./SitioNotice.tsx";
import { SueltosActions } from "./SueltosActions.tsx";
import { Button } from "./ui/Button.tsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.tsx";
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
  /** Desde cuándo descarga sola esta PC, o `null` si no lo hace. */
  downloadsSince: string | null;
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
  /** Abre el Detalle de un relacionado, en lugar de este. */
  onOpen: (anime: AnimeConTitulo) => void;
  onClose: () => void;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel(props: AnimePanelProps) {
  const { title, sitios, seguimientos, offline, onClose } = props;
  const { sitio, slug } = props.ficha;
  const ficha = { sitio, slug };
  const { name: sitioName } = sitioOf(sitio);
  const { descargas, enCurso, isColaPending, downloadsSince, system } = props;
  const isDownloading = downloadsSince !== null;
  const { detail, retry } = useAnimeDetail(ficha);
  const { anime = null, progress = null, reading = "pending", relacionados = null } = detail ?? {};
  const foot = useRef<HTMLElement>(null);
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && sitios[sitio].isBlocked ? "verification" : reading;

  const { askFailed } = descargas;
  useEffect(() => {
    // Si falla, se ve lo que ya se sabía.
    window.riceAnime.checkAnimeDescargas({ sitio, slug }, title).catch(() => {});
  }, [sitio, slug, title]);
  const otros = useOtrosDispositivos(ficha, props.dispositivos);
  const { rejection, chooseFolder } = useFolderChoice(system);
  const seguimiento = seguimientos.find(ficha);
  const tag = isSoloEnRespaldoSeguido(seguimiento, props.isSoloEnRespaldo) ? soloEnRespaldo : null;
  const elegir = useElegirFicha(ficha, {
    ...{ anime, offline, followed: seguimiento?.fichas },
    elegirEn: props.elegirEn ?? null,
    onFichaChange: props.onFichaChange,
  });
  const { fichas, elegirEn } = elegir;

  /** De una lista incompleta no se sabe ni el último Episodio ni los demás: aún no se elige. */
  const canFollow = anime?.complete === true;
  /** Los de todas sus Fichas: el último puede tenerlo solo la que no se está viendo. */
  const episodios = episodiosDeAnime(anime?.episodios ?? [], fichas);
  const isUpToDate =
    (reading === "read" || reading === "missing") && (fichas !== null || elegir.failed);
  const elegirInicio = useElegirInicio({
    anime: {
      ...{ ficha, episodios, isComplete: isUpToDate },
      estado: estadoDeAnime(sitio, anime?.estado, fichas),
    },
    ...{ canChoose: canFollow, seguimiento, downloadsSince, descargas },
  });
  const { eleccion } = elegirInicio;
  const enPc = isColaPending ? null : enEstaPc(ficha, descargas);
  const isUnfollowed = seguimientos.seguimientos !== null && !seguimiento;
  const sueltos = useElegirSueltos({
    ...{ ficha, episodios, enPc, descargas },
    canOffer: isUnfollowed && canFollow,
  });
  const askFailure = askFailed && isSameFicha(askFailed.ficha, ficha) && !offline && askFailed.text;

  const followMode = (): FollowMode => {
    if (!seguimientos.seguimientos) return { status: "unknown", failed: seguimientos.failed };
    if (eleccion) return { status: "choosing", eleccion };
    if (seguimiento) return { status: "following" };
    return { status: "not-following", canFollow };
  };

  const deEpisodios = {
    ...{ ficha, fichas, episodios, otros, inicio: seguimiento && inicioOf(seguimiento) },
    ...{ descargas, enCurso, enPc, isDownloading, offline, system, chooseFolder },
    ...{ elegir: elegirInicio, sueltos, onElegir: elegir.open },
  };

  const confirm = async ({ kind }: Eleccion, start: number) => {
    const save = kind === "follow" ? seguimientos.follow : seguimientos.changeStart;
    // Si falla, sigue a la vista lo que había elegido.
    if (await save(ficha, anime?.title ?? title, start)) elegirInicio.close();
  };

  const content = () => {
    if (anime?.complete) {
      return (
        <>
          <AnimeHeader {...anime} tag={tag} />
          <SavedNotice sitio={sitioOf(sitio)} problem={problem} />
          {eleccion && eleccion.plans.from.last !== null && (
            <StartQuestion>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</StartQuestion>
          )}
          {sueltos.isOpen && (
            <StartQuestion>
              Pulsa los que quieras. Para varios seguidos, arrastra o usa Mayús + clic.
            </StartQuestion>
          )}
          {/* Al elegir sueltos se dice en el pie, junto a lo elegido. */}
          {askFailure && !sueltos.isOpen && <Notice failure>{askFailure}</Notice>}
          {rejection && <Notice failure>{rejection}</Notice>}
          {eleccion ? (
            <StartPanel
              ficha={ficha}
              episodios={episodios}
              isUpdating={problem === "pending"}
              isDownloading={isDownloading}
              plan={eleccion.plans[eleccion.plans.option]}
              current={eleccion.current?.startEpisodio}
              percent={enCurso?.percent ?? null}
              onPick={elegirInicio.pickEpisodio}
            />
          ) : (
            <AnimeEpisodios {...deEpisodios} isUpdating={problem === "pending"} />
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
          {anime && <AnimeEpisodios {...deEpisodios} isPartial />}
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
          fichas={fichas}
          isBlocked={sitios[elegirEn].isBlocked}
          offline={offline}
          downloadsSince={downloadsSince}
          descargas={descargas}
          seguimientoOf={seguimientos.find}
          onSave={async (elegida) => {
            const isSaved = await elegir.choose(elegirEn, elegida);
            if (isSaved) elegir.close("title");
            return isSaved;
          }}
          onBack={() => elegir.close(elegirEn)}
        />
      </SidePanel>
    );
  }

  const isChoosing = eleccion !== null || sueltos.isOpen;
  /** Mientras se elige solo se pregunta eso; de uno que no se pudo leer nunca no se sabe nada. */
  const hasFichas = !isChoosing && (anime !== null || problem === "pending" || problem === "read");
  return (
    <SidePanel label={anime?.title ?? title} onClose={onClose}>
      <SidePanelContent
        footRef={foot}
        footer={(closeButton) =>
          sueltos.isOpen ? (
            <SueltosActions
              sueltos={sueltos}
              failure={askFailure || null}
              offline={offline}
              isAsking={descargas.isAsking}
            />
          ) : (
            <SeguimientoActions
              mode={followMode()}
              change={seguimientos.changeOf(ficha)}
              offline={offline}
              closeButton={closeButton}
              sueltos={
                canFollow && episodios.length > 0
                  ? {
                      disabled: offline || enPc === null,
                      isBack: sueltos.wasOpen,
                      isPreguntaOpen: sueltos.pregunta !== null,
                      onOpen: sueltos.open,
                    }
                  : null
              }
              onFollow={elegirInicio.follow}
              onPickOption={elegirInicio.pickOption}
              onCancel={() => {
                elegirInicio.close();
                seguimientos.dismissFailure(ficha);
              }}
              onConfirm={confirm}
              onUnfollow={() => {
                // Pudo empezar a seguirlo otro Dispositivo mientras elegía: al dejarlo no se vuelve a esa elección.
                elegirInicio.close();
                sueltos.closePregunta();
                seguimientos.unfollow(ficha, anime?.title ?? title);
              }}
              onRetry={seguimientos.retry}
            />
          )
        }
      >
        {content()}
        {hasFichas && (
          <FichasSection
            title={anime?.title ?? title}
            fichas={fichas}
            failed={elegir.failed}
            offline={offline}
            focusOn={elegir.focusOn}
            onRetry={elegir.retry}
            onChoose={elegir.open}
            onRemove={(en) => elegir.choose(en, { slug: null })}
          />
        )}
        {/* Al final: llegan con la lectura, cuando lo de arriba ya se está mirando. */}
        {anime && relacionados && !isChoosing && (
          <Relacionados anime={anime} linea={relacionados} after={foot} onOpen={props.onOpen} />
        )}
      </SidePanelContent>
      {sueltos.pregunta && (
        <ConfirmDialog
          title="¿Quieres seguirlo también?"
          cancel="No, solo estos"
          confirm="Sí, elegir desde cuál"
          onClose={sueltos.closePregunta}
          onConfirm={() => {
            sueltos.closePregunta();
            elegirInicio.follow();
          }}
        >
          <p>{preguntaText(sueltos.pregunta)}</p>
        </ConfirmDialog>
      )}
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
