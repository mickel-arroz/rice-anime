import {
  type Dispositivo,
  type FichaRef,
  fichaKey,
  isSameFicha,
  type SitioId,
  type Usuario,
} from "@rice-anime/shared";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { CarpetaChoice } from "../../../shared/ajustes.ts";
import { systemName } from "../../../shared/avisos-descargas.ts";
import type { FichaPorElegir } from "../../../shared/descargas.ts";
import type { PasoState } from "../../../shared/emparejador.ts";
import type { TokenProtection } from "../../../shared/ipc.ts";
import type { AnimeEncontrado, SitiosState } from "../../../shared/sitios.ts";
import { useActualizaciones } from "../actualizaciones.ts";
import { AccountMenu } from "../components/AccountMenu.tsx";
import { AjustesPanel } from "../components/AjustesPanel.tsx";
import { AnimePanel } from "../components/AnimePanel.tsx";
import { DescargasDock, DescargasOffDock } from "../components/DescargasDock.tsx";
import { DescargasView } from "../components/DescargasView.tsx";
import { DeskLayout } from "../components/DeskLayout.tsx";
import { DispositivosView } from "../components/DispositivosView.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { RevisarAhora } from "../components/RevisarAhora.tsx";
import { SearchForm } from "../components/SearchForm.tsx";
import { SearchResults } from "../components/SearchResults.tsx";
import { SeguimientoList, SeguimientoListLoading } from "../components/SeguimientoList.tsx";
import { StatusDot } from "../components/StatusDot.tsx";
import { StatusStrip, StripButton } from "../components/StatusStrip.tsx";
import { UltimosAgregados } from "../components/UltimosAgregados.tsx";
import { type DescargaQueSeDetiene, UpdateAction } from "../components/UpdateAction.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Notice } from "../components/ui/Notice.tsx";
import { momentText } from "../dates.ts";
import { useDescargas, useEnCursoInfo } from "../descargas.ts";
import { useDispositivos } from "../dispositivos.ts";
import { type Fuentes, fallidasAtendidas, hasPendientes, isFallida } from "../en-esta-pc.ts";
import { closedChangeFailures } from "../messages.ts";
import { pasoFinished, usePaso } from "../paso.ts";
import { revisarAhoraFor } from "../revisar-ahora.ts";
import { useReviseNow, useRevision } from "../revision.ts";
import { type Seguimientos, useSeguimientos } from "../seguimientos.ts";
import { useAnimeSearch, useSitiosState } from "../sitio.ts";
import { stripFor } from "../strip.ts";
import { useUltimosAgregados } from "../ultimos-agregados.ts";
import { useNow, useWakeAt } from "../useNow.ts";
import styles from "./HomeScreen.module.css";

const protectionWarnings: Partial<Record<TokenProtection, string>> = {
  weak: "Tu sesión se guarda con un cifrado débil, porque este sistema no tiene un llavero disponible. Instala uno, como GNOME Keyring o KWallet, para protegerla.",
  "not-stored":
    "Este sistema no ofrece cifrado, así que tu sesión no se guarda. Tendrás que iniciar sesión cada vez que abras la app.",
};

interface HomeScreenProps {
  usuario: Usuario;
  dispositivo: Dispositivo;
  /** La API dejó de responder; lo que se ve es de la última vez que respondió. */
  offline: boolean;
}

/** Lo que hace falta de un Anime para abrir su detalle. */
type AnimeAbierto = FichaRef &
  Pick<AnimeEncontrado, "title"> & {
    /** Se abrió por otra Ficha, que ya no es la principal: el panel sigue siendo el mismo. */
    panel?: string;
    /** Se abre eligiendo su Ficha en ese Sitio. */
    elegirEn?: SitioId;
    /** Se buscó en AnimeAV1 y no está. */
    isSoloEnRespaldo?: boolean;
  };

/** Lo que ocupa la columna principal, si no hay una búsqueda. */
type View = "viendo" | "descargas" | "dispositivos";

/** La "Mesa única": todo lo de la app a la vista, en una sola pantalla. */
export function HomeScreen({ usuario, dispositivo, offline }: HomeScreenProps) {
  const [text, setText] = useState("");
  const sitios = useSitiosState();
  const { search, start, retry, searchRespaldo, backToPrincipal, close } = useAnimeSearch(sitios);
  const [opened, setOpened] = useState<AnimeAbierto | null>(null);
  const paso = usePaso();
  const [view, setView] = useState<View>("viendo");
  /** Con la Carpeta raíz que se acaba de elegir y no sirve, si se abrieron por eso. */
  const [ajustes, setAjustes] = useState<{ rejected: CarpetaChoice | null } | null>(null);
  const openAjustes = () => setAjustes({ rejected: null });
  const isDownloading = dispositivo.downloadsSince !== null;
  const system = systemName(dispositivo.os);
  const seguimientos = useSeguimientos();
  /** El que sigue se abre siempre por su Ficha principal, venga de donde venga. */
  const openAnime = (anime: AnimeAbierto) => {
    const { sitio, slug, title } = seguimientos.find(anime) ?? anime;
    setOpened({ ...anime, sitio, slug, title });
  };
  /** Siempre en un panel nuevo: el Anime podía estar abierto. */
  const openElegir = ({ en, ...anime }: FichaPorElegir) =>
    openAnime({ ...anime, elegirEn: en, panel: crypto.randomUUID() });
  const allDescargas = useDescargas((rejected) => setAjustes({ rejected }));
  const descargas = {
    ...allDescargas,
    terminadas: fallidasAtendidas(allDescargas.terminadas, seguimientos.seguimientos),
  };
  const enCurso = useEnCursoInfo(descargas.current, { system });
  /** Lo que se detendría al reiniciar para actualizar. */
  const seDetiene = { current: descargas.current, percent: enCurso?.percent ?? null };
  /** Todavía no se sabe qué le toca a esta PC, y se está preguntando. */
  const isColaPending = !descargas.current && !descargas.cola && !descargas.failed && !offline;
  /** Descarga sola, o tiene algo que se le pidió a mano. */
  const isWorking = isDownloading || hasPendientes(descargas);
  const ultimosAgregados = useUltimosAgregados();
  const dispositivos = useDispositivos();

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
    if (!(await window.riceAnime.takeDescargasRequest())) return;
    setOpened(null);
    setAjustes(null);
    openDescargas();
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
      window.riceAnime.onDescargasRequested(() => openIfRequested()),
      window.riceAnime.onElegirRequested(() => elegirIfRequested()),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  /** Dentro de Descargas no sale: repetiría lo mismo. */
  const dock = () => {
    if (view === "descargas") return null;
    if (!isWorking && !isColaPending) {
      return (
        <DescargasOffDock
          failedCount={descargas.terminadas.filter(isFallida).length}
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
          search={search}
          sitios={sitios}
          seguimientoOf={seguimientos.find}
          onRetry={() => retry(search)}
          onSearchRespaldo={() => searchRespaldo(search)}
          onBackToPrincipal={() => backToPrincipal(search)}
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
          hasSeguimientos={seguimientos.seguimientos?.length !== 0}
          isFollowed={(ficha) =>
            !seguimientos.seguimientos || seguimientos.find(ficha) !== undefined
          }
          onOpenAnime={openAnime}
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
    return (
      <MisSeguimientos
        seguimientos={seguimientos}
        descargas={descargas}
        percent={enCurso?.percent ?? null}
        offline={offline}
        paso={paso}
        onOpen={openAnime}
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
      strip={<HomeStrip {...{ offline, sitios, descargas, paso, seDetiene }} />}
      aside={<UltimosAgregados {...ultimosAgregados} {...{ offline, sitios }} onOpen={openAnime} />}
      dock={dock()}
    >
      {seguimientos.failures
        // El del detalle abierto se dice en él.
        .filter(({ ficha }) => !opened || !isSameFicha(ficha, opened))
        .map(({ ficha, title, kind }) => (
          <Notice
            key={fichaKey(ficha)}
            failure
            action={
              <Button variant="secondary" onClick={() => seguimientos.dismissFailure(ficha)}>
                Entendido
              </Button>
            }
          >
            {closedChangeFailures[kind](title)}
          </Notice>
        ))}
      {column()}
      {opened && (
        <AnimePanel
          key={opened.panel ?? fichaKey(opened)}
          ficha={opened}
          title={opened.title}
          isSoloEnRespaldo={opened.isSoloEnRespaldo === true}
          sitios={sitios}
          elegirEn={opened.elegirEn ?? null}
          seguimientos={seguimientos}
          offline={offline}
          isDownloading={isDownloading}
          descargas={allDescargas}
          enCurso={enCurso}
          isColaPending={isColaPending}
          system={system}
          dispositivos={dispositivos}
          onFichaChange={(ficha) => {
            seguimientos.dismissFailure(opened);
            setOpened({ ...ficha, panel: opened.panel ?? fichaKey(opened) });
          }}
          onClose={() => {
            seguimientos.dismissFailure(opened);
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
          onClose={() => setAjustes(null)}
        />
      )}
    </DeskLayout>
  );
}

interface HomeStripProps {
  offline: boolean;
  sitios: SitiosState;
  descargas: Fuentes;
  paso: PasoState;
  seDetiene: DescargaQueSeDetiene;
}

/** El aviso más urgente y, siempre a la vista, cuándo fue la última Revisión y "Revisar ahora". */
function HomeStrip({ offline, sitios, descargas, paso, seDetiene }: HomeStripProps) {
  const revision = useRevision();
  const { isStarting, startFailed, reviseNow } = useReviseNow(revision);
  const reviseButton = useRef<HTMLButtonElement>(null);
  const actualizacion = useActualizaciones()?.status ?? null;
  useNow();
  useWakeAt(revision?.manualAt ?? null);
  // La de ahora mismo: con la del último aviso, a una Revisión recién hecha le faltaría de más.
  const now = new Date();
  const { notice, action } = stripFor({
    offline,
    sitios,
    descargas,
    revision,
    paso,
    startFailed,
    actualizacion,
    now,
  });
  const lastText = () => {
    if (!revision) return null;
    const { lastCompletedAt } = revision;
    if (!lastCompletedAt) return "Sin Revisiones todavía";
    return `Última Revisión: ${momentText(new Date(lastCompletedAt), now)}`;
  };
  const actionButton =
    action?.name === "verify" ? (
      <StripButton onClick={() => window.riceAnime.openVerification(action.sitio)}>
        Pasar verificación
      </StripButton>
    ) : (
      action && <UpdateAction name={action.name} seDetiene={seDetiene} button={StripButton} />
    );
  return (
    <StatusStrip
      notice={notice}
      action={action && { name: action.name, button: actionButton }}
      asideRef={reviseButton}
      aside={
        <RevisarAhora
          {...revisarAhoraFor({ offline, isStarting, sitios, revision, now })}
          last={lastText()}
          buttonRef={reviseButton}
          onClick={reviseNow}
        />
      }
    />
  );
}

/** Cómo terminó el paso de sus Animes, hasta que lo lee. */
function PasoNotice({ title, text }: ReturnType<typeof pasoFinished>) {
  const dismiss = (
    <Button variant="secondary" onClick={() => window.riceAnime.dismissPaso()}>
      Entendido
    </Button>
  );
  return (
    <Notice title={title} action={dismiss}>
      {text}
    </Notice>
  );
}

interface MisSeguimientosProps {
  seguimientos: Seguimientos;
  descargas: Fuentes;
  percent: number | null;
  offline: boolean;
  paso: PasoState;
  onOpen: (anime: AnimeAbierto) => void;
}

function MisSeguimientos({
  seguimientos: { seguimientos, failed, retry },
  descargas,
  percent,
  offline,
  paso,
  onOpen,
}: MisSeguimientosProps) {
  const [protection, setProtection] = useState<TokenProtection>("encrypted");

  useEffect(() => {
    window.riceAnime.getTokenProtection().then(setProtection);
  }, []);

  const warning = protectionWarnings[protection];

  const content = () => {
    if (seguimientos) return <SeguimientoList {...{ seguimientos, descargas, percent, onOpen }} />;
    if (failed || offline) {
      const action = (
        <Button variant="outline" onClick={retry}>
          Reintentar
        </Button>
      );
      return (
        <Notice failure action={action}>
          No pudimos cargar los Animes que sigues.
        </Notice>
      );
    }
    return (
      <>
        <p role="status" className="visually-hidden">
          Cargando los Animes que sigues
        </p>
        <SeguimientoListLoading />
      </>
    );
  };

  return (
    <>
      {warning && <Notice>{warning}</Notice>}
      {paso?.status === "finished" && <PasoNotice {...pasoFinished(paso)} />}
      <PageTitle>Estoy viendo</PageTitle>
      <section aria-label="Estoy viendo" aria-busy={!seguimientos && !failed && !offline}>
        {content()}
      </section>
    </>
  );
}
