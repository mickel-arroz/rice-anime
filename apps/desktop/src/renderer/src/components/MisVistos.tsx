import { fichaKey, type Visto } from "@rice-anime/shared";
import {
  memo,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AnimeConTitulo } from "../../../shared/sitios.ts";
import { calificacionNumber } from "../calificacion.ts";
import { estadoNames } from "../etiquetas.ts";
import { focusIfLost } from "../focus.ts";
import { ultimosMarcados } from "../orden-de-vistos.ts";
import type { Vistos } from "../vistos.ts";
import { Empty } from "./Empty.tsx";
import { Estrellas } from "./Estrellas.tsx";
import styles from "./MisVistos.module.css";
import { Button } from "./ui/Button.tsx";
import { CarruselAnimeCard, CarruselAnimeCardSkeleton } from "./ui/CarruselAnimeCard.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Tag } from "./ui/Tag.tsx";
import { TitleRow } from "./ViewHead.tsx";

interface MisVistosProps {
  vistos: Pick<Vistos, "vistos" | "failed">;
  offline: boolean;
  /** Para llegar a ella desde "Estoy viendo". */
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** Hay un Detalle abierto, encima. */
  isDetalleOpen: boolean;
  onRetry: () => void;
  onOpen: (anime: AnimeConTitulo) => void;
}

/** "Vistos": lo que el Usuario ya terminó, con su Calificación. Va debajo de "Estoy viendo". */
export function MisVistos(props: MisVistosProps) {
  const { vistos: state, offline, titleRef, isDetalleOpen, onRetry, onOpen } = props;
  const { vistos, failed } = state;
  const isUnavailable = !vistos && (failed || offline);
  /** El Detalle se abrió desde aquí. */
  const hasOpened = useRef(false);
  const ordenados = useMemo(() => vistos && ultimosMarcados(vistos), [vistos]);
  // Siempre la misma función, para que `Estante` no se pinte otra vez con cada cambio de la pantalla.
  const latestOpen = useRef(onOpen);
  useLayoutEffect(() => {
    latestOpen.current = onOpen;
  });
  const open = useCallback((visto: Visto) => {
    hasOpened.current = true;
    latestOpen.current(visto);
  }, []);

  // Al cerrarlo, el foco vuelve solo a su card. Si ya no está entre las que se ven, se perdería.
  useEffect(() => {
    if (isDetalleOpen || !hasOpened.current) return;
    hasOpened.current = false;
    focusIfLost(titleRef);
  }, [isDetalleOpen, titleRef]);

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
    if (!ordenados) {
      return (
        <>
          <p role="status" className="visually-hidden">
            Cargando tus Animes vistos
          </p>
          <VistosLoading />
        </>
      );
    }
    if (ordenados.length === 0) {
      return (
        <Empty title="Todavía no has marcado ninguno">
          Abre un Anime que ya terminó y pulsa “¿Visto?”, debajo de sus géneros.
        </Empty>
      );
    }
    return <Estante vistos={ordenados} onOpen={open} />;
  };

  return (
    <section aria-label="Vistos" aria-busy={!vistos && !isUnavailable} className={styles.section}>
      <TitleRow title="Vistos" titleRef={titleRef} />
      {content()}
    </section>
  );
}

/** Los que se ven sin pedir el resto. */
const firstCount = 8;

interface EstanteProps {
  /** En su orden. */
  vistos: Visto[];
  onOpen: (visto: Visto) => void;
}

/** Las cards, y el botón que enseña las que faltan. Pueden ser cientos: solo se pinta otra vez si cambian. */
const Estante = memo(function Estante({ vistos, onOpen }: EstanteProps) {
  const [isWhole, setIsWhole] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const wasWhole = useRef(isWhole);

  useEffect(() => {
    if (wasWhole.current === isWhole) return;
    wasWhole.current = isWhole;
    // Al verlos todos, el botón queda después del último: se sigue por el primero de los nuevos.
    if (isWhole) list.current?.children[firstCount]?.querySelector("button")?.focus();
    else toggle.current?.scrollIntoView({ block: "nearest" });
  }, [isWhole]);

  return (
    <>
      <ul ref={list} className={styles.list}>
        {(isWhole ? vistos : vistos.slice(0, firstCount)).map((visto) => (
          <li key={fichaKey(visto)}>
            <VistoCard visto={visto} onOpen={() => onOpen(visto)} />
          </li>
        ))}
      </ul>
      {vistos.length > firstCount && (
        <div className={styles.more}>
          <Button ref={toggle} variant="secondary" onClick={() => setIsWhole(!isWhole)}>
            {isWhole ? "Ver menos" : `Ver los ${vistos.length}`}
          </Button>
        </div>
      )}
    </>
  );
});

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
