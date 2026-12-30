import type { Sitio } from "@rice-anime/shared";
import {
  type Ref,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DescargasDeEstaPc, DescargasState } from "../../../shared/descargas.ts";
import type { PasoState } from "../../../shared/emparejador.ts";
import type { TokenProtection } from "../../../shared/ipc.ts";
import type { AnimeConTitulo, SitiosState } from "../../../shared/sitios.ts";
import type { useOrden } from "../ajustes.ts";
import { type Filtros, filtrar, sinFiltros } from "../filtros.ts";
import { ordenar } from "../orden.ts";
import { pasoFinished, sitiosDeLosQueSiguen } from "../paso.ts";
import type { Seguimientos } from "../seguimientos.ts";
import { NingunoPasa } from "./Filtrar.tsx";
import { OrdenYFiltros } from "./OrdenYFiltros.tsx";
import { SeguimientoList, SeguimientoListLoading } from "./SeguimientoList.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { TitleRow } from "./ViewHead.tsx";

const protectionWarnings: Partial<Record<TokenProtection, string>> = {
  weak: "Tu sesión se guarda con un cifrado débil, porque este sistema no tiene un llavero disponible. Instala uno, como GNOME Keyring o KWallet, para protegerla.",
  "not-stored":
    "Este sistema no ofrece cifrado, así que tu sesión no se guarda. Tendrás que iniciar sesión cada vez que abras la app.",
};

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
  descargas: DescargasDeEstaPc & Pick<DescargasState, "ultimas">;
  percent: number | null;
  offline: boolean;
  paso: PasoState;
  /** Los Sitios que se usan, por prioridad, y cómo está cada uno. */
  activos: readonly Sitio[];
  sitios: SitiosState;
  orden: ReturnType<typeof useOrden>;
  filtros: Filtros;
  onFiltrosChange: (filtros: Filtros) => void;
  onOpen: (anime: AnimeConTitulo) => void;
  /** Su botón, para darle el foco. */
  verVistos: Ref<HTMLButtonElement>;
  onVerVistos: () => void;
}

/** "Estoy viendo", con lo que haya que decir antes. */
export function MisSeguimientos({
  seguimientos: { seguimientos, failed, retry },
  descargas,
  percent,
  offline,
  paso,
  activos,
  sitios,
  orden: { orden, setOrden },
  filtros,
  onFiltrosChange,
  onOpen,
  verVistos,
  onVerVistos,
}: MisSeguimientosProps) {
  const [hacia] = activos;
  const [protection, setProtection] = useState<TokenProtection>("encrypted");

  useEffect(() => {
    window.riceAnime.getTokenProtection().then(setProtection);
  }, []);

  const { current, cola, pausados, apartados, sinSitio, terminadas, emparejados, ultimas } =
    descargas;
  // Lo mismo mientras no cambie nada, para que la lista no se pinte otra vez al abrir un Detalle.
  const fuentes = useMemo(
    () => ({ current, cola, pausados, apartados, sinSitio, terminadas, emparejados }),
    [current, cola, pausados, apartados, sinSitio, terminadas, emparejados],
  );
  const donde = useMemo(() => ({ activos, sitios }), [activos, sitios]);
  const visibles = useMemo(
    () =>
      seguimientos &&
      orden &&
      ordenar(filtrar(seguimientos, filtros), orden, { ultimas, emparejados }),
    [seguimientos, filtros, orden, ultimas, emparejados],
  );
  const latestOpen = useRef(onOpen);
  useLayoutEffect(() => {
    latestOpen.current = onOpen;
  });
  const open = useCallback((anime: AnimeConTitulo) => latestOpen.current(anime), []);

  const warning = protectionWarnings[protection];

  const content = () => {
    if (seguimientos && visibles) {
      if (seguimientos.length > 0 && visibles.length === 0) {
        return (
          <NingunoPasa
            title="Ninguno de los que sigues es así"
            onClear={() => onFiltrosChange(sinFiltros)}
          >
            Prueba con otro Tipo o Estado, o quita los filtros para verlos todos.
          </NingunoPasa>
        );
      }
      return (
        <SeguimientoList
          seguimientos={visibles}
          descargas={fuentes}
          {...{ percent, donde }}
          onOpen={open}
        />
      );
    }
    if (!seguimientos && (failed || offline)) {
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
      {paso?.status === "finished" && hacia && (
        <PasoNotice
          {...pasoFinished(paso, {
            desde: sitiosDeLosQueSiguen(paso.siguen, seguimientos, activos),
            hacia,
          })}
        />
      )}
      <TitleRow title="Estoy viendo">
        <Button ref={verVistos} variant="secondary" onClick={onVerVistos}>
          Ver vistos
        </Button>
        {/* Sin ninguno, no hay nada que ordenar. */}
        {orden && seguimientos && seguimientos.length > 0 && (
          <OrdenYFiltros {...{ orden, filtros, onFiltrosChange }} onOrdenChange={setOrden} />
        )}
      </TitleRow>
      <section aria-label="Estoy viendo" aria-busy={!seguimientos && !failed && !offline}>
        {content()}
      </section>
    </>
  );
}
