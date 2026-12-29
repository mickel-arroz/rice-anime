import { fichaKey, type Visto } from "@rice-anime/shared";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { AnimeConTitulo } from "../../../shared/sitios.ts";
import type { useOrdenDeVistos } from "../ajustes.ts";
import { calificacionNumber } from "../calificacion.ts";
import { estadoNames } from "../etiquetas.ts";
import { type FiltrosDeVistos, filtrarVistos, sinFiltrosDeVistos } from "../filtros-de-vistos.ts";
import { focusIfLost } from "../focus.ts";
import { ordenarVistos } from "../orden-de-vistos.ts";
import type { Vistos } from "../vistos.ts";
import { Empty } from "./Empty.tsx";
import { Estrellas } from "./Estrellas.tsx";
import { NingunoPasa } from "./Filtrar.tsx";
import styles from "./MisVistos.module.css";
import { OrdenYFiltrosDeVistos } from "./OrdenYFiltrosDeVistos.tsx";
import { Button } from "./ui/Button.tsx";
import { CarruselAnimeCard, CarruselAnimeCardSkeleton } from "./ui/CarruselAnimeCard.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Tag } from "./ui/Tag.tsx";
import { ViewHead } from "./ViewHead.tsx";

interface MisVistosProps {
  vistos: Pick<Vistos, "vistos" | "failed">;
  offline: boolean;
  orden: ReturnType<typeof useOrdenDeVistos>;
  filtros: FiltrosDeVistos;
  onFiltrosChange: (filtros: FiltrosDeVistos) => void;
  /** Hay un Detalle abierto, encima. */
  isDetalleOpen: boolean;
  onRetry: () => void;
  onOpen: (anime: AnimeConTitulo) => void;
  onClose: () => void;
}

/** "Vistos": lo que el Usuario ya terminó, con su Calificación. Va en el lugar de "Estoy viendo". */
export function MisVistos(props: MisVistosProps) {
  const { vistos: state, offline, isDetalleOpen, onRetry, onOpen, onClose } = props;
  const { orden: ajusteDeOrden, filtros, onFiltrosChange } = props;
  const { vistos, failed } = state;
  const { orden, setOrden } = ajusteDeOrden;
  const isUnavailable = !vistos && (failed || offline);
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** El Detalle se abrió desde aquí. */
  const hasOpened = useRef(false);
  const visibles = useMemo(
    () => vistos && orden && ordenarVistos(filtrarVistos(vistos, filtros), orden),
    [vistos, orden, filtros],
  );
  // Siempre la misma función, para que `Estante` no se pinte otra vez con cada cambio de la pantalla.
  const latestOpen = useRef(onOpen);
  useLayoutEffect(() => {
    latestOpen.current = onOpen;
  });
  const open = useCallback((visto: Visto) => {
    hasOpened.current = true;
    latestOpen.current(visto);
  }, []);

  // El botón que la abrió se fue con "Estoy viendo".
  useEffect(() => focusIfLost(titleRef, { preventScroll: true }), []);

  // Al cerrarlo, el foco vuelve solo a su card. Si ya no está entre las que se ven, se perdería.
  useEffect(() => {
    if (isDetalleOpen || !hasOpened.current) return;
    hasOpened.current = false;
    focusIfLost(titleRef);
  }, [isDetalleOpen]);

  const content = () => {
    if (isUnavailable) {
      const action = (
        <Button variant="outline" onClick={onRetry}>
          Reintentar
        </Button>
      );
      return (
        <Notice failure action={action}>
          No pudimos cargar tus Animes vistos.
        </Notice>
      );
    }
    if (!vistos || !visibles) {
      return (
        <>
          <p role="status" className="visually-hidden">
            Cargando tus Animes vistos
          </p>
          <VistosLoading />
        </>
      );
    }
    if (vistos.length === 0) {
      return (
        <Empty title="Todavía no has marcado ninguno">
          Abre un Anime que ya terminó y pulsa “¿Visto?”, debajo de sus géneros.
        </Empty>
      );
    }
    if (visibles.length === 0) {
      return (
        <NingunoPasa
          title="Ninguno de tus vistos es así"
          onClear={() => onFiltrosChange(sinFiltrosDeVistos)}
          next={titleRef}
        >
          Prueba con otra Calificación u otro Tipo, o quita los filtros para verlos todos.
        </NingunoPasa>
      );
    }
    return <Estante vistos={visibles} onOpen={open} />;
  };

  return (
    <section aria-label="Vistos" aria-busy={!visibles && !isUnavailable} className={styles.section}>
      <ViewHead title="Vistos" titleRef={titleRef} onClose={onClose}>
        {/* Sin ninguno, no hay nada que ordenar. */}
        {orden && vistos && vistos.length > 0 && (
          <OrdenYFiltrosDeVistos
            {...{ orden, filtros, onFiltrosChange }}
            onOrdenChange={setOrden}
          />
        )}
      </ViewHead>
      {content()}
    </section>
  );
}

interface EstanteProps {
  /** En su orden. */
  vistos: Visto[];
  onOpen: (visto: Visto) => void;
}

/** Todas las cards: la lista ya llega entera, y las portadas se piden al acercarse. Pueden ser cientos: solo se pinta otra vez si cambian. */
const Estante = memo(({ vistos, onOpen }: EstanteProps) => (
  <ul className={styles.list}>
    {vistos.map((visto) => (
      <li key={fichaKey(visto)}>
        <VistoCard visto={visto} onOpen={() => onOpen(visto)} />
      </li>
    ))}
  </ul>
));

/** Uno, con sus estrellas abajo, a la misma altura en toda la fila. Está Finalizado, así que solo se dice si volvió a emisión. */
const VistoCard = ({ visto, onOpen }: { visto: Visto; onOpen: () => void }) => (
  <CarruselAnimeCard title={visto.title} imageUrl={visto.imageUrl} onOpen={onOpen}>
    {visto.estado === "airing" && (
      <Tag tone="airing" isSmall>
        {estadoNames.airing}
      </Tag>
    )}{" "}
    <span className={styles.calificacion}>
      <Estrellas calificacion={visto.calificacion} />
      <b aria-hidden="true">{calificacionNumber(visto.calificacion)}</b>
    </span>
  </CarruselAnimeCard>
);

const skeletons = Array.from({ length: 4 }, (_, index) => index);

const VistosLoading = () => (
  <div className={styles.list}>
    {skeletons.map((index) => (
      <CarruselAnimeCardSkeleton key={index} hasImage />
    ))}
  </div>
);
