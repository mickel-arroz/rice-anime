import {
  type FichaRef,
  isActivo,
  isSameFicha,
  type Sitio,
  type SitioId,
  sitioOf,
} from "@rice-anime/shared";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { DispositivosState } from "../../../shared/dispositivos.ts";
import { sinSitioOf } from "../../../shared/sin-sitio.ts";
import type { AnimeConTitulo, AnimeDetail, SitiosState } from "../../../shared/sitios.ts";
import { useFolderChoice } from "../ajustes.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import { type Eleccion, useDetalle } from "../detalle.ts";
import { sitioParaEmparejar } from "../emparejar-a-mano.ts";
import { enColaCount, enEstaPc } from "../en-esta-pc.ts";
import { inicioOf } from "../episodio-inicio.ts";
import { etiquetasDe } from "../etiquetas.ts";
import { dichoDeAnime, episodiosDeAnime, noDisponiblesDe } from "../fichas.ts";
import { useElegirFicha } from "../fichas-de-anime.ts";
import { offlineVistos, savedAnimeNotice, vistoEnEmision } from "../messages.ts";
import { useOtrosDispositivos } from "../otros-dispositivos.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { useAnimeDetail } from "../sitio.ts";
import { isSoloEnRespaldoSeguido } from "../solo-en-respaldo.ts";
import { noSeguirText, preguntaText } from "../sueltos.ts";
import { useValidacion } from "../validacion.ts";
import type { Vistos } from "../vistos.ts";
import { AnimeEpisodios } from "./AnimeEpisodios.tsx";
import { AnimeHeader, AnimeHeaderLoading, StartQuestion } from "./AnimeHeader.tsx";
import styles from "./AnimePanel.module.css";
import { ElegirFicha } from "./ElegirFicha.tsx";
import { EpisodioPanelLoading } from "./EpisodiosBox.tsx";
import { FichasSection } from "./FichasSection.tsx";
import { Relacionados, RelacionadosLoading } from "./Relacionados.tsx";
import { type FollowMode, SeguimientoActions } from "./SeguimientoActions.tsx";
import { SinSitioText } from "./SinSitioText.tsx";
import { SitioNotice } from "./SitioNotice.tsx";
import { StartPanel } from "./StartPanel.tsx";
import { SueltosActions } from "./SueltosActions.tsx";
import { Button } from "./ui/Button.tsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.tsx";
import { Notice } from "./ui/Notice.tsx";
import { SidePanel, SidePanelContent } from "./ui/SidePanel.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { VistoControl } from "./VistoControl.tsx";

interface AnimePanelProps {
  ficha: FichaRef;
  /** El que ya se conocía, para nombrar el panel mientras carga. */
  title: string;
  /** La búsqueda dijo que solo está en el Sitio de esa Ficha. */
  isSoloEnRespaldo: boolean;
  /** Qué Sitios piden la verificación. */
  sitios: SitiosState;
  /** Los que se usan, por prioridad. */
  activos: readonly Sitio[];
  /** Se abre eligiendo su Ficha en ese Sitio. */
  elegirEn?: SitioId | null;
  seguimientos: Seguimientos;
  vistos: Vistos;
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

interface Vista {
  ayuda: ReactNode;
  casillas: ReactNode;
  pie: (closeButton: ReactNode) => ReactNode;
}

/** El Detalle de Anime, en un panel sobre lo demás. */
export function AnimePanel(props: AnimePanelProps) {
  const { title, sitios, seguimientos, vistos, offline, onClose } = props;
  const { sitio, slug } = props.ficha;
  const ficha = { sitio, slug };
  const { name: sitioName } = sitioOf(sitio);
  /** Si todos los suyos están apagados, solo se ve lo guardado. */
  const isApagado = !isActivo(props.activos, sitio);
  const { descargas, enCurso, isColaPending, downloadsSince, system } = props;
  const isDownloading = downloadsSince !== null;
  const { detail, retry } = useAnimeDetail(ficha);
  const { anime = null, progress = null, reading = "pending", relacionados = null } = detail ?? {};
  const foot = useRef<HTMLElement>(null);
  // Lo pendiente espera a la verificación: hasta entonces no va a llegar nada nuevo.
  const problem = reading === "pending" && sitios[sitio].isBlocked ? "verification" : reading;
  // Si no se pudieron leer, no se dice nada.
  const generos = detail?.generos ?? (problem === "pending" ? null : []);

  const { askFailed } = descargas;
  useEffect(() => {
    // Si falla, se ve lo que ya se sabía.
    window.riceAnime.checkAnimeDescargas({ sitio, slug }, title).catch(() => {});
  }, [sitio, slug, title]);
  const otros = useOtrosDispositivos(ficha, props.dispositivos);
  const { rejection, chooseFolder } = useFolderChoice(system);
  const seguimiento = seguimientos.find(ficha);
  const elegir = useElegirFicha(ficha, {
    ...{ anime, activos: props.activos, offline, followed: seguimiento?.fichas },
    elegirEn: props.elegirEn ?? null,
    onFichaChange: props.onFichaChange,
  });
  const { fichas, elegirEn } = elegir;

  /** De una lista incompleta no se sabe ni el último Episodio ni los demás: aún no se elige. */
  const canFollow = anime?.complete === true;
  const leidos = anime?.episodios;
  /**
   * Los de todas sus Fichas: el último puede tenerlo solo la que no se está viendo. Pueden ser más de mil, y al
   * abrirse se pinta varias veces con los mismos.
   */
  const episodios = useMemo(() => episodiosDeAnime(leidos ?? [], fichas), [leidos, fichas]);
  const noDisponibles = useMemo(() => noDisponiblesDe(leidos ?? [], fichas), [leidos, fichas]);
  const isUpToDate =
    (reading === "read" || reading === "missing") && (fichas !== null || elegir.failed);
  const enPc = isColaPending ? null : enEstaPc(ficha, descargas);
  const { tipo, estado } = dichoDeAnime(sitio, anime, fichas);
  /** Sin ningún Episodio no ha comenzado, diga lo que diga su Sitio. */
  const hasEpisodios = episodios.length > 0 || Boolean(progress?.total);
  const visto = vistos.find(ficha);
  const donde = { activos: props.activos, sitios };
  /** Lo que se sabe de él si lo sigue o es Visto. */
  const conocido = seguimiento ?? visto;
  const sinSitio = conocido ? sinSitioOf(conocido, donde) : null;
  const tags = etiquetasDe(
    {
      isSinSitio: sinSitio !== null,
      sitio,
      estado: (hasEpisodios && (estado ?? progress?.estado)) || undefined,
      tipo: tipo ?? progress?.tipo ?? undefined,
      isSoloEnRespaldo: isSoloEnRespaldoSeguido(seguimiento, props.isSoloEnRespaldo),
    },
    "accent",
  );
  const detalle = useDetalle({
    anime: {
      ...{ ficha, episodios, noDisponibles, isComplete: isUpToDate, estado },
    },
    ...{ canChoose: canFollow, seguimiento, enPc, downloadsSince, descargas },
    isFollowed: seguimientos.seguimientos && seguimiento !== undefined,
  });
  const { modo } = detalle;
  // Aquí, y no junto a sus botones: lo que encontró sigue ahí al volver de elegir algo.
  const deValidar = useValidacion(ficha, seguimiento !== undefined);
  const askFailure = askFailed && isSameFicha(askFailed.ficha, ficha) && !offline && askFailed.text;

  const followMode = (): FollowMode => {
    if (!seguimientos.seguimientos) return { status: "unknown", failed: seguimientos.failed };
    if (modo.name === "inicio") return { status: "choosing", eleccion: modo.eleccion };
    if (seguimiento) return { status: "following" };
    return { status: "not-following", canFollow };
  };

  const deSinSitio = conocido && sinSitio && (
    <SinSitioText
      {...{ sinSitio, offline }}
      en={sitioParaEmparejar(conocido, fichas, donde)}
      onElegir={elegir.open}
    />
  );
  const deEpisodios = {
    ...{
      ficha,
      fichas,
      episodios,
      noDisponibles,
      otros,
      inicio: seguimiento && inicioOf(seguimiento),
    },
    ...{ descargas, enCurso, enPc, isDownloading, offline, system, chooseFolder },
    ...{ activos: props.activos },
    ...{ detalle, deValidar, onElegir: elegir.open, sinSitio: deSinSitio },
  };

  const confirm = async ({ kind }: Eleccion, start: number) => {
    const save = kind === "follow" ? seguimientos.follow : seguimientos.changeStart;
    // Si falla, sigue a la vista lo que había elegido.
    if (await save(ficha, anime?.title ?? title, start)) detalle.closeInicio();
  };

  /** Se quitó de Vistos con este Detalle abierto. */
  const [wasRemoved, setWasRemoved] = useState(false);
  /** Mientras no se sabe si lo vio, no se ofrece. */
  const porVer = vistos.vistos && !visto && hasEpisodios ? estado : undefined;
  const canMark = porVer === "finished";
  const deVisto = () => {
    if (porVer === "airing") return vistoEnEmision;
    return offline && (visto || canMark) ? offlineVistos : null;
  };
  const vistoChange = vistos.changeOf(ficha);
  const vistoTitle = anime?.title ?? title;
  // Uno en emisión se queda sin botón al quitarle la marca, pero todavía hay que decirlo y recibir el foco.
  const vistoControl = (visto || canMark || vistoChange || wasRemoved) && (
    <VistoControl
      visto={visto}
      change={vistoChange}
      canMark={canMark}
      isFollowed={seguimiento !== undefined}
      // La API solo lo da por terminado si su Sitio también.
      canFinish={seguimiento !== undefined && estado === "finished" && hasEpisodios}
      enCola={enColaCount([...(enPc?.values() ?? [])])}
      // Mientras se elige desde cuándo, o cuáles, solo se pregunta eso.
      disabled={offline || modo.name === "inicio" || modo.name === "sueltos"}
      onMark={(calificacion) => vistos.mark(ficha, vistoTitle, calificacion)}
      onRate={(calificacion) => vistos.rate(ficha, vistoTitle, calificacion)}
      onFinish={(visto) => vistos.finish(ficha, vistoTitle, visto)}
      onRemove={(visto) => {
        setWasRemoved(true);
        return vistos.remove(ficha, vistoTitle, visto);
      }}
      onDismissFailure={() => vistos.dismissFailure(ficha)}
    />
  );

  const askNotice = askFailure && <Notice failure>{askFailure}</Notice>;
  const deSeguimiento = (closeButton: ReactNode) => (
    <SeguimientoActions
      mode={followMode()}
      change={seguimientos.changeOf(ficha)}
      offline={offline}
      isAsking={descargas.isAsking}
      deVisto={deVisto()}
      closeButton={closeButton}
      sueltos={
        canFollow && episodios.length > 0
          ? {
              disabled: offline || enPc === null,
              isBack: detalle.vuelveDe === "sueltos",
              isPreguntaOpen: modo.name === "pregunta",
              onOpen: detalle.openSueltos,
            }
          : null
      }
      onFollow={detalle.follow}
      onPickOption={(option) => detalle.choose({ option })}
      onCancel={() => {
        detalle.closeInicio();
        seguimientos.dismissFailure(ficha);
      }}
      onConfirm={confirm}
      onUnfollow={() => seguimientos.unfollow(ficha, anime?.title ?? title)}
      onRetry={seguimientos.retry}
    />
  );

  /** Lo que cambia con lo que hace el Usuario: lo que se dice antes de las casillas, ellas y el pie. */
  const vista = (): Vista => {
    const isUpdating = problem === "pending";
    switch (modo.name) {
      case "inicio": {
        const { plans, current } = modo.eleccion;
        return {
          ayuda: (
            <>
              {plans.from.last !== null && (
                <StartQuestion>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</StartQuestion>
              )}
              {askNotice}
            </>
          ),
          casillas: (
            <StartPanel
              {...{ ficha, episodios, isUpdating, isDownloading }}
              plan={plans.chosen}
              current={current?.startEpisodio}
              percent={enCurso?.percent ?? null}
              onPick={(from) => detalle.choose({ option: "from", from })}
            />
          ),
          pie: deSeguimiento,
        };
      }
      case "sueltos":
        return {
          ayuda: (
            <StartQuestion>
              Pulsa los que quieras. Para varios seguidos, arrastra o usa Mayús + clic.
            </StartQuestion>
          ),
          casillas: <AnimeEpisodios {...deEpisodios} isUpdating={isUpdating} />,
          pie: () => (
            <SueltosActions
              sueltos={modo.sueltos}
              failure={askFailure || null}
              offline={offline}
              isAsking={descargas.isAsking}
            />
          ),
        };
      case "ver":
      case "pregunta":
        return {
          ayuda: askNotice,
          casillas: <AnimeEpisodios {...deEpisodios} isUpdating={isUpdating} />,
          pie: deSeguimiento,
        };
    }
  };
  const { ayuda, casillas, pie } = vista();

  const content = () => {
    if (anime?.complete) {
      return (
        <>
          <AnimeHeader
            {...anime}
            {...{ tags, generos }}
            isUpdating={problem === "pending"}
            visto={vistoControl}
          />
          {!isApagado && !sinSitio && <SavedNotice sitio={sitioOf(sitio)} problem={problem} />}
          {ayuda}
          {rejection && <Notice failure>{rejection}</Notice>}
          {casillas}
        </>
      );
    }
    if (problem !== "pending" && problem !== "read") {
      return (
        <>
          {anime && <AnimeHeader {...anime} {...{ tags, generos }} visto={vistoControl} />}
          {isApagado ? (
            !sinSitio && <Notice>No tenemos guardada su lista de Episodios completa.</Notice>
          ) : problem === "missing" ? (
            <Notice>{sitioName} ya no tiene este Anime.</Notice>
          ) : (
            <SitioNotice sitio={sitioOf(sitio)} problem={problem} onRetry={retry} />
          )}
          {anime ? <AnimeEpisodios {...deEpisodios} isPartial /> : deSinSitio}
        </>
      );
    }
    if (!progress) return <LoadingAnime sitio={isApagado ? null : sitioName} />;
    return (
      <>
        <AnimeHeader {...progress} tags={tags} visto={vistoControl} />
        <EpisodioPanelLoading isDownloading={isDownloading} />
      </>
    );
  };

  if (elegirEn) {
    const elegido = sitioOf(elegirEn);
    return (
      <SidePanel label={`Elegir la Ficha de ${elegido.name}`} isWide onClose={onClose}>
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

  const isChoosing = modo.name === "inicio" || modo.name === "sueltos";
  /** Mientras se elige solo se pregunta eso; de uno que no se pudo leer nunca no se sabe nada. */
  const hasFichas = !isChoosing && (anime !== null || problem === "pending" || problem === "read");
  return (
    <SidePanel label={anime?.title ?? title} isWide onClose={onClose}>
      <SidePanelContent footRef={foot} footer={pie}>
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
        {!isChoosing &&
          (anime && relacionados ? (
            <Relacionados
              anime={anime}
              linea={relacionados}
              after={foot}
              vistoOf={vistos.find}
              onOpen={props.onOpen}
            />
          ) : (
            problem === "pending" && (
              <RelacionadosLoading hasImages={sitioOf(sitio).hasCoversInRelacionados} />
            )
          ))}
      </SidePanelContent>
      {modo.name === "pregunta" && (
        <ConfirmDialog
          title="¿Quieres seguirlo también?"
          cancel={noSeguirText(modo.numbers)}
          confirm="Sí, elegir desde cuál"
          onClose={detalle.closePregunta}
          onConfirm={detalle.follow}
        >
          <p>{preguntaText(modo.numbers)}</p>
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

function LoadingAnime({ sitio }: { sitio: string | null }) {
  return (
    <div className={styles.loading} aria-busy="true">
      <p role="status" className="visually-hidden">
        {sitio ? `Leyendo el Anime en ${sitio}` : "Cargando el Anime"}
      </p>
      <AnimeHeaderLoading />
      <Skeleton height={260} borderRadius={12} />
    </div>
  );
}
