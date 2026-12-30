import { fichaKey, type Sitio, type Visto, vistosPorTanda } from "@rice-anime/shared";
import {
  memo,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { sinSitioName, sinSitioOf } from "../../../shared/sin-sitio.ts";
import type { AnimeConTitulo, SitiosState } from "../../../shared/sitios.ts";
import type { useOrdenDeVistos } from "../ajustes.ts";
import { calificacionNumber } from "../calificacion.ts";
import { estadoNames } from "../etiquetas.ts";
import { type FiltrosDeVistos, maxQuePasan, sinFiltrosDeVistos } from "../filtros-de-vistos.ts";
import { focusIfLost, useFocusOnRemoval } from "../focus.ts";
import { useTandasDeVistos } from "../tandas-de-vistos.ts";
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
  /** Lo que se sabe de todos. Los de la lista se piden aparte. */
  vistos: Pick<Vistos, "vistos" | "version">;
  /** Los Sitios que se usan, por prioridad, y cómo está cada uno. */
  activos: readonly Sitio[];
  sitios: SitiosState;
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
  const {
    vistos: indice,
    activos,
    sitios,
    offline,
    isDetalleOpen,
    onRetry,
    onOpen,
    onClose,
  } = props;
  const { orden: ajusteDeOrden, filtros, onFiltrosChange } = props;
  const { vistos: todos } = indice;
  const { orden, setOrden } = ajusteDeOrden;
  const tandas = useTandasDeVistos({ orden, ...filtros, indice, offline });
  const { lista, pidiendo } = tandas;
  // Dónde está cada uno lo dice el índice, que se pone al día sin pedir otra vez la lista.
  const sinSitio = useMemo(
    () =>
      new Set(
        (todos ?? [])
          .filter((visto) => sinSitioOf(visto, { activos, sitios }))
          .flatMap(({ fichas }) => fichas.map(fichaKey)),
      ),
    [todos, activos, sitios],
  );
  const isEmpty = todos?.length === 0;
  const isUnavailable = !lista && !isEmpty && tandas.failed;
  const isLoading = !lista && !isEmpty && !isUnavailable;
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** El Detalle se abrió desde aquí. */
  const hasOpened = useRef(false);
  // Siempre las mismas funciones, para que `Estante` no se pinte otra vez con cada cambio de la pantalla.
  const latest = useRef({ onOpen, loadMore: tandas.loadMore });
  useLayoutEffect(() => {
    latest.current = { onOpen, loadMore: tandas.loadMore };
  });
  const open = useCallback((visto: Visto) => {
    hasOpened.current = true;
    latest.current.onOpen(visto);
  }, []);
  const loadMore = useCallback(() => latest.current.loadMore(), []);

  // El botón que la abrió se fue con "Estoy viendo".
  useEffect(() => focusIfLost(titleRef, { preventScroll: true }), []);

  // Al cerrarlo, el foco vuelve solo a su card. Si ya no está entre las que se ven, se perdería.
  useEffect(() => {
    if (isDetalleOpen || !hasOpened.current) return;
    hasOpened.current = false;
    focusIfLost(titleRef);
  }, [isDetalleOpen]);

  /** `next`: con quién sigue el foco, que se iría con el botón. */
  const failure = (
    text: string,
    next: () => HTMLElement | null | undefined,
    onClick: () => void,
  ) => (
    <Notice
      failure
      action={
        <Button
          variant="outline"
          onClick={() => {
            next()?.focus({ preventScroll: true });
            onClick();
          }}
        >
          Reintentar
        </Button>
      }
    >
      {text}
    </Notice>
  );

  const content = () => {
    if (isUnavailable) {
      return failure(
        "No pudimos cargar tus Animes vistos.",
        () => titleRef.current,
        () => {
          tandas.retry();
          if (!todos) onRetry();
        },
      );
    }
    if (isEmpty) {
      return (
        <Empty title="Todavía no has marcado ninguno">
          Abre un Anime que ya terminó y pulsa “¿Visto?”, debajo de sus géneros.
        </Empty>
      );
    }
    if (!lista) {
      const count = todos ? maxQuePasan(todos, filtros) : vistosPorTanda;
      return <ul className={styles.list}>{skeletons(Math.min(count, vistosPorTanda))}</ul>;
    }
    if (lista.vistos.length === 0) {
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
    return (
      <>
        <Estante
          vistos={lista.vistos}
          sinSitio={sinSitio}
          onOpen={open}
          onEnd={lista.siguen > 0 && !pidiendo && !tandas.failed ? loadMore : null}
          llegan={pidiendo === "more" ? lista.siguen : 0}
          title={titleRef}
        />
        {tandas.failed &&
          failure(
            lista.siguen > 0
              ? "No pudimos cargar más Animes vistos."
              : "No pudimos poner al día tus Animes vistos.",
            lastCard,
            tandas.retry,
          )}
      </>
    );
  };
  const section = useRef<HTMLElement>(null);
  const lastCard = () =>
    [...(section.current?.querySelectorAll<HTMLElement>("li button") ?? [])].at(-1);

  return (
    <section ref={section} aria-label="Vistos" aria-busy={isLoading} className={styles.section}>
      <ViewHead title="Vistos" titleRef={titleRef} onClose={onClose}>
        {/* Sin ninguno, no hay nada que ordenar. */}
        {orden && todos && todos.length > 0 && (
          <OrdenYFiltrosDeVistos
            {...{ orden, filtros, onFiltrosChange }}
            onOrdenChange={setOrden}
          />
        )}
      </ViewHead>
      <Anuncio
        isLoading={isLoading}
        isLoadingMore={pidiendo === "more"}
        count={lista?.vistos.length ?? 0}
      />
      {content()}
    </section>
  );
}

interface AnuncioProps {
  isLoading: boolean;
  isLoadingMore: boolean;
  /** Los que se ven. */
  count: number;
}

/** Lo que se oye mientras llega una tanda, y cuando ya llegó. */
function Anuncio({ isLoading, isLoadingMore, count }: AnuncioProps) {
  const text = () => {
    if (isLoading) return "Cargando tus Animes vistos";
    if (isLoadingMore) return "Cargando más Animes vistos";
    // Con la primera tanda no hace falta: no se pidió nada más.
    return count > vistosPorTanda ? `Se ven ${count} Animes vistos` : "";
  };
  return (
    <p role="status" className="visually-hidden">
      {text()}
    </p>
  );
}

interface EstanteProps {
  /** En su orden. */
  vistos: Visto[];
  /** Las Fichas de los que no tienen ningún Sitio disponible. */
  sinSitio: ReadonlySet<string>;
  onOpen: (visto: Visto) => void;
  /** Se llegó a la última fila. `null` si no hay nada más que pedir, o ya se está pidiendo. */
  onEnd: (() => void) | null;
  /** Cuántos están llegando. */
  llegan: number;
  title: RefObject<HTMLElement | null>;
}

/** Las cards de los que ya llegaron y los huecos de los que están llegando. Las portadas se piden al acercarse. */
const Estante = memo(({ vistos, sinSitio, onOpen, onEnd, llegan, title }: EstanteProps) => {
  const last = useRef<HTMLLIElement>(null);
  const reachEnd = useEffectEvent(() => onEnd?.());
  const canReachEnd = onEnd !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: la última es otra con cada tanda.
  useEffect(() => {
    if (!canReachEnd || !last.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) reachEnd();
    });
    observer.observe(last.current);
    return () => observer.disconnect();
  }, [canReachEnd, vistos]);

  return (
    <ul className={styles.list}>
      {vistos.map((visto, index) => (
        <li key={fichaKey(visto)} ref={index === vistos.length - 1 ? last : undefined}>
          <VistoCard {...{ visto, onOpen, title }} isSinSitio={sinSitio.has(fichaKey(visto))} />
        </li>
      ))}
      {skeletons(llegan)}
    </ul>
  );
});

interface VistoCardProps extends Pick<EstanteProps, "onOpen" | "title"> {
  visto: Visto;
  isSinSitio: boolean;
}

/** Uno, con sus estrellas abajo, a la misma altura en toda la fila. Está Finalizado, así que solo se dice si volvió a emisión. */
const VistoCard = memo(({ visto, isSinSitio, onOpen, title }: VistoCardProps) => {
  const place = useRef<HTMLDivElement>(null);
  // Se quitó de Vistos, y tenía el foco.
  useFocusOnRemoval(place, title);
  return (
    <div ref={place} className={`${styles.card} ${isSinSitio ? styles.sinSitio : ""}`}>
      <CarruselAnimeCard title={visto.title} imageUrl={visto.imageUrl} onOpen={() => onOpen(visto)}>
        {isSinSitio && (
          <Tag tone="alert" isSmall>
            {sinSitioName}
          </Tag>
        )}{" "}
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
    </div>
  );
});

/** Los huecos de los que van a llegar: miden lo que sus cards. */
const skeletons = (count: number) =>
  Array.from({ length: count }, (_, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: son todos iguales.
    <li key={index} aria-hidden="true">
      <CarruselAnimeCardSkeleton hasImage hasDetail={false} />
    </li>
  ));
