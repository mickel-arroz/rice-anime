import {
  type Dispositivo,
  type FichaRef,
  fichaKey,
  isSameFicha,
  type SitioId,
  type Usuario,
} from "@rice-anime/shared";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { CarpetaChoice } from "../../../shared/ajustes.ts";
import { systemName } from "../../../shared/avisos-descargas.ts";
import type { FichaPorElegir } from "../../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../../shared/sitios.ts";
import { useOrden, useOrdenDeVistos } from "../ajustes.ts";
import { useAnimesNuevos } from "../animes-nuevos.ts";
import { AccountMenu } from "../components/AccountMenu.tsx";
import { AjustesPanel } from "../components/AjustesPanel.tsx";
import { AnimePanel } from "../components/AnimePanel.tsx";
import { AnimesNuevos } from "../components/AnimesNuevos.tsx";
import { DescargasDock, DescargasOffDock } from "../components/DescargasDock.tsx";
import { DescargasView } from "../components/DescargasView.tsx";
import { DeskLayout } from "../components/DeskLayout.tsx";
import { DispositivosView } from "../components/DispositivosView.tsx";
import { HomeStrip } from "../components/HomeStrip.tsx";
import { MisSeguimientos } from "../components/MisSeguimientos.tsx";
import { MisVistos } from "../components/MisVistos.tsx";
import { SearchForm } from "../components/SearchForm.tsx";
import { SearchResults } from "../components/SearchResults.tsx";
import { StatusDot } from "../components/StatusDot.tsx";
import { UltimosAgregados } from "../components/UltimosAgregados.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { useDescargas, useEnCursoInfo } from "../descargas.ts";
import { useDispositivos } from "../dispositivos.ts";
import { fallidasAtendidas, hasPendientes } from "../en-esta-pc.ts";
import { sinFiltros } from "../filtros.ts";
import { sinFiltrosDeVistos } from "../filtros-de-vistos.ts";
import { useFocusAfter } from "../focus.ts";
import { closedChangeFailures, closedVistoFailures, descarteFailures } from "../messages.ts";
import { usePaso } from "../paso.ts";
import { useSeguimientos } from "../seguimientos.ts";
import { useSitiosActivos, useSitiosState } from "../sitio.ts";
import { useUltimosAgregados } from "../ultimos-agregados.ts";
import { useAnimeSearch } from "../useAnimeSearch.ts";
import { useVistos } from "../vistos.ts";
import styles from "./HomeScreen.module.css";

interface HomeScreenProps {
  usuario: Usuario;
  dispositivo: Dispositivo;
  /** La API dejó de responder; lo que se ve es de la última vez que respondió. */
  offline: boolean;
}

/** Lo que hace falta de un Anime para abrir su detalle. */
interface AnimePorAbrir extends AnimeConTitulo {
  /** Se abre eligiendo su Ficha en ese Sitio. */
  elegirEn?: SitioId;
  /** Se buscó en los demás Sitios, y solo está en ese. */
  isSoloEnRespaldo?: boolean;
}

interface AnimeAbierto extends AnimePorAbrir {
  /** Cada vez que se abre es uno nuevo, y sigue siendo el mismo si la Ficha principal pasa a ser otra. */
  panel: string;
}

/** Lo que ocupa la columna principal, si no hay una búsqueda. */
type View = "viendo" | "vistos" | "descargas" | "dispositivos";

/** La "Mesa única": todo lo de la app a la vista, en una sola pantalla. */
export function HomeScreen({ usuario, dispositivo, offline }: HomeScreenProps) {
  const [text, setText] = useState("");
  const sitios = useSitiosState();
  const activos = useSitiosActivos();
  const donde = { activos, sitios };
  const { search, start, loadMore, retry, searchOtros, viewSitio, close } = useAnimeSearch(donde);
  const [opened, setOpened] = useState<AnimeAbierto | null>(null);
  const paso = usePaso();
  const [view, setView] = useState<View>("viendo");
  const orden = useOrden();
  const [filtros, setFiltros] = useState(sinFiltros);
  const ordenDeVistos = useOrdenDeVistos();
  const [filtrosDeVistos, setFiltrosDeVistos] = useState(sinFiltrosDeVistos);
  /** Las veces que una notificación abrió el Inicio: cada una estrena la fila de Animes nuevos. */
  const [inicios, setInicios] = useState(0);
  /** `rejected`: la Carpeta raíz que se acaba de elegir y no sirve, si se abrieron por eso. */
  const [ajustes, setAjustes] = useState<{ rejected: CarpetaChoice | null } | null>(null);
  const openAjustes = () => setAjustes({ rejected: null });
  const isDownloading = dispositivo.downloadsSince !== null;
  const system = systemName(dispositivo.os);
  const seguimientos = useSeguimientos();
  const vistos = useVistos();
  /** El que sigue se abre siempre por su Ficha principal, venga de donde venga. */
  const openAnime = (anime: AnimePorAbrir) => {
    const { sitio, slug, title } = seguimientos.find(anime) ?? anime;
    setOpened({ ...anime, sitio, slug, title, panel: crypto.randomUUID() });
  };
  /** Al dejar el Detalle, lo que falló en él ya se vio. */
  const dismissFailures = (ficha: FichaRef) => {
    seguimientos.dismissFailure(ficha);
    vistos.dismissFailure(ficha);
  };
  const openElegir = ({ en, ...anime }: FichaPorElegir) => openAnime({ ...anime, elegirEn: en });
  const allDescargas = useDescargas((rejected) => setAjustes({ rejected }));
  const terminadas = useMemo(
    () => fallidasAtendidas(allDescargas.terminadas, seguimientos.seguimientos),
    [allDescargas.terminadas, seguimientos.seguimientos],
  );
  const descargas = { ...allDescargas, terminadas };
  const enCurso = useEnCursoInfo(descargas.current, { system, activos });
  /** Lo que se detendría al reiniciar para actualizar. */
  const seDetiene = { current: descargas.current, percent: enCurso?.percent ?? null };
  /** Todavía no se sabe qué le toca a esta PC, y se está preguntando. */
  const isColaPending = !descargas.current && !descargas.cola && !descargas.failed && !offline;
  /** Descarga sola, o tiene algo que se le pidió a mano. */
  const isWorking = isDownloading || hasPendientes(descargas);
  const ultimosAgregados = useUltimosAgregados();
  const isHome = view === "viendo" && !search;
  const { failures, dismissFailure, ...animesNuevos } = useAnimesNuevos(seguimientos);
  const dispositivos = useDispositivos();
  const main = useRef<HTMLElement>(null);
  const verVistos = useRef<HTMLButtonElement>(null);
  // Al volver de "Vistos", se sigue por el botón que los abrió.
  useFocusAfter(view === "vistos", verVistos);

  const closeSearch = () => {
    setText("");
    close();
  };
  const openView = (next: View) => {
    closeSearch();
    setView(next);
    window.scrollTo(0, 0);
  };
  const openDescargas = () => openView("descargas");
  /** Pulsaron una notificación, quizá con la ventana todavía cerrada. */
  const openIfRequested = useEffectEvent(async () => {
    const requested = await window.riceAnime.takeViewRequest();
    if (!requested) return;
    setOpened(null);
    setAjustes(null);
    // Así la fila empieza por el principio, aunque se hubiera desplazado.
    if (requested === "viendo") setInicios((count) => count + 1);
    openView(requested);
  });
  const elegirIfRequested = useEffectEvent(async () => {
    const anime = await window.riceAnime.takeElegirRequest();
    if (!anime) return;
    setAjustes(null);
    openElegir(anime);
  });
  useEffect(() => {
    openIfRequested();
    elegirIfRequested();
    const stops = [
      window.riceAnime.onViewRequested(() => openIfRequested()),
      window.riceAnime.onElegirRequested(() => elegirIfRequested()),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  /** El fallo del detalle abierto se dice en él. */
  const isOutOfSight = ({ ficha }: { ficha: FichaRef }) => !opened || !isSameFicha(ficha, opened);
  /** Dentro de Descargas no sale: repetiría lo mismo. */
  const dock = () => {
    if (view === "descargas") return null;
    if (!isWorking && !isColaPending) {
      return (
        <DescargasOffDock
          terminadas={descargas.terminadas}
          onOpen={openDescargas}
          onOpenAjustes={openAjustes}
        />
      );
    }
    return (
      <DescargasDock
        {...descargas}
        enCurso={enCurso}
        isColaPending={isColaPending}
        onOpen={openDescargas}
      />
    );
  };
  const column = () => {
    if (search) {
      return (
        <SearchResults
          // Una búsqueda nueva empieza sin filtros.
          key={search.id}
          search={search}
          donde={donde}
          seguimientoOf={seguimientos.find}
          vistoOf={vistos.find}
          onRetry={() => retry(search)}
          onLoadMore={() => loadMore(search)}
          onSearchOtros={() => searchOtros(search)}
          onViewSitio={(sitio) => viewSitio(search, sitio)}
          onOpen={openAnime}
          onClose={closeSearch}
        />
      );
    }
    if (view === "descargas") {
      return (
        <DescargasView
          {...descargas}
          enCurso={enCurso}
          isColaPending={isColaPending}
          isDownloading={isDownloading}
          offline={offline}
          system={system}
          activos={activos}
          hasSeguimientos={seguimientos.seguimientos?.length !== 0}
          isFollowed={(ficha) =>
            !seguimientos.seguimientos || seguimientos.find(ficha) !== undefined
          }
          onOpenAnime={openAnime}
          isDetalleOpen={opened !== null}
          onChooseFicha={openElegir}
          onOpenAjustes={openAjustes}
          onClose={() => setView("viendo")}
        />
      );
    }
    if (view === "dispositivos") {
      return (
        <DispositivosView
          {...dispositivos}
          offline={offline}
          isSyncing={descargas.isSyncing}
          onSync={descargas.sync}
          onRetry={() => window.riceAnime.retryLoading()}
          onClose={() => setView("viendo")}
        />
      );
    }
    if (view === "vistos") {
      return (
        <MisVistos
          vistos={vistos}
          {...donde}
          offline={offline}
          orden={ordenDeVistos}
          filtros={filtrosDeVistos}
          onFiltrosChange={setFiltrosDeVistos}
          isDetalleOpen={opened !== null}
          onRetry={() => window.riceAnime.retryLoading()}
          onOpen={openAnime}
          onClose={() => setView("viendo")}
        />
      );
    }
    return (
      <MisSeguimientos
        seguimientos={seguimientos}
        descargas={descargas}
        percent={enCurso?.percent ?? null}
        offline={offline}
        paso={paso}
        {...donde}
        orden={orden}
        filtros={filtros}
        onFiltrosChange={setFiltros}
        onOpen={openAnime}
        verVistos={verVistos}
        onVerVistos={() => openView("vistos")}
      />
    );
  };

  return (
    <DeskLayout
      onHome={() => openView("viendo")}
      search={
        <SearchForm
          label="Buscar un Anime"
          text={text}
          onChange={setText}
          onSearch={(text) => {
            // Al cerrar los resultados se vuelve a "Estoy viendo", como dice su botón.
            setView("viendo");
            start(text);
          }}
        />
      }
      connection={
        <span className={styles.connection}>
          <StatusDot on={!offline} />
          {offline ? "Sin conexión" : "Conectado"}
        </span>
      }
      account={
        <AccountMenu
          usuario={usuario}
          dispositivo={dispositivo}
          onOpenAjustes={openAjustes}
          onOpenDispositivos={() => openView("dispositivos")}
        />
      }
      strip={<HomeStrip {...{ offline, sitios, activos, descargas, paso, seDetiene }} />}
      above={
        isHome && (
          <AnimesNuevos
            {...animesNuevos}
            vistos={vistos.vistos}
            {...{ offline, inicios }}
            after={main}
            onOpen={openAnime}
          />
        )
      }
      main={main}
      aside={
        <UltimosAgregados
          {...ultimosAgregados}
          {...{ offline, sitios, activos }}
          onOpen={openAnime}
        />
      }
      dock={dock()}
    >
      {seguimientos.failures.filter(isOutOfSight).map(({ ficha, title, kind }) => (
        <FailureNotice key={fichaKey(ficha)} onDismiss={() => seguimientos.dismissFailure(ficha)}>
          {closedChangeFailures[kind](title)}
        </FailureNotice>
      ))}
      {vistos.failures.filter(isOutOfSight).map(({ ficha, title, kind }) => (
        <FailureNotice key={fichaKey(ficha)} onDismiss={() => vistos.dismissFailure(ficha)}>
          {closedVistoFailures[kind](title)}
        </FailureNotice>
      ))}
      {failures.map(({ anime, kind }) => (
        <FailureNotice key={fichaKey(anime)} onDismiss={() => dismissFailure(anime)}>
          {descarteFailures[kind](anime.title)}
        </FailureNotice>
      ))}
      {column()}
      {opened && (
        <AnimePanel
          key={opened.panel}
          ficha={opened}
          title={opened.title}
          isSoloEnRespaldo={opened.isSoloEnRespaldo === true}
          sitios={sitios}
          activos={activos}
          elegirEn={opened.elegirEn ?? null}
          seguimientos={seguimientos}
          vistos={vistos}
          offline={offline}
          downloadsSince={dispositivo.downloadsSince}
          descargas={allDescargas}
          enCurso={enCurso}
          isColaPending={isColaPending}
          system={system}
          dispositivos={dispositivos}
          onFichaChange={(ficha) => {
            dismissFailures(opened);
            setOpened({ ...ficha, panel: opened.panel });
          }}
          onOpen={(anime) => {
            dismissFailures(opened);
            openAnime(anime);
          }}
          onClose={() => {
            dismissFailures(opened);
            setOpened(null);
          }}
        />
      )}
      {/* Sobre el detalle, si está abierto: al cerrarlos, se vuelve a él. */}
      {ajustes && (
        <AjustesPanel
          dispositivo={dispositivo}
          offline={offline}
          rejected={ajustes.rejected}
          seDetiene={seDetiene}
          seguimientos={seguimientos.seguimientos}
          descargas={allDescargas}
          onClose={() => setAjustes(null)}
        />
      )}
    </DeskLayout>
  );
}

/** Algo que no se pudo guardar, hasta que el Usuario dice que lo vio. */
const FailureNotice = ({ children, onDismiss }: { children: string; onDismiss: () => void }) => (
  <Notice
    failure
    reveal
    action={
      <Button variant="secondary" onClick={onDismiss}>
        Entendido
      </Button>
    }
  >
    {children}
  </Notice>
);
