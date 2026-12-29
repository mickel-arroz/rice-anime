import { fichaKey, nextEpisodio, type Seguimiento } from "@rice-anime/shared";
import { memo } from "react";
import type { DescargasDeEstaPc } from "../../../shared/descargas.ts";
import { momentText } from "../dates.ts";
import {
  casillaStateOf,
  countOf,
  type EnEstaPc,
  enEstaPcByAnime,
  stateCountText,
} from "../en-esta-pc.ts";
import { inicioOf } from "../episodio-inicio.ts";
import { etiquetasDe } from "../etiquetas.ts";
import { useNow } from "../useNow.ts";
import { Casilla } from "./Casilla.tsx";
import { EmptyEpisodioGrid } from "./EpisodioGrid.tsx";
import styles from "./SeguimientoList.module.css";
import { AnimeCard, AnimeCardSkeleton } from "./ui/AnimeCard.tsx";
import { SteadyList } from "./ui/SteadyList.tsx";

interface SeguimientoListProps {
  seguimientos: Seguimiento[];
  descargas: DescargasDeEstaPc;
  /** Cuánto lleva la que baja, de 0 a 100, si se sabe. */
  percent: number | null;
  onOpen: (seguimiento: Seguimiento) => void;
}

/** Los Animes que el Usuario está viendo. Pulsar uno abre su detalle. */
export const SeguimientoList = memo(function SeguimientoList(props: SeguimientoListProps) {
  const { seguimientos, descargas, percent, onOpen } = props;
  const now = useNow();
  if (seguimientos.length === 0) return <NoSeguimientos />;
  const ofAnime = enEstaPcByAnime(descargas);
  return (
    <SteadyList
      className={styles.list}
      items={seguimientos.map((seguimiento) => {
        const enPc = ofAnime(seguimiento);
        const apartados = countOf([...enPc.values()], "apart");
        return {
          key: fichaKey(seguimiento),
          content: (
            <AnimeCard
              layout="framed"
              title={seguimiento.title}
              tags={etiquetasDe(seguimiento)}
              imageUrl={seguimiento.imageUrl}
              detail={
                <>
                  {startText(seguimiento)}. {lastText(seguimiento, now)}
                  {apartados > 0 && (
                    <>
                      . <span className={styles.apart}>{stateCountText("apart", apartados)}</span>
                    </>
                  )}
                </>
              }
              onOpen={() => onOpen(seguimiento)}
            >
              <RecentEpisodios seguimiento={seguimiento} enPc={enPc} percent={percent} />
            </AnimeCard>
          ),
        };
      })}
    />
  );
});

function startText(seguimiento: Seguimiento) {
  const { number, isSoloNuevos } = inicioOf(seguimiento);
  return isSoloNuevos ? "Solo los nuevos" : `Desde el ${number}`;
}

function lastText({ lastEpisodio }: Seguimiento, now: Date) {
  if (!lastEpisodio) return "Todavía no tiene Episodios";
  const detected = momentText(new Date(lastEpisodio.detectedAt), now).toLowerCase();
  return `Último conocido: ${lastEpisodio.number}, ${detected}`;
}

interface RecentEpisodiosProps {
  seguimiento: Seguimiento;
  enPc: ReadonlyMap<number, EnEstaPc>;
  percent: number | null;
}

/** Los últimos Episodios que quepan y el próximo, si se espera alguno. Es un dibujo: lo importante ya lo dice el texto. */
function RecentEpisodios({ seguimiento, enPc, percent }: RecentEpisodiosProps) {
  const {
    estado,
    startEpisodio,
    lastEpisodio,
    recentEpisodios,
    previousEpisodios = [],
  } = seguimiento;
  const next = nextEpisodio(lastEpisodio?.number ?? null);
  return (
    <span className={styles.episodios}>
      {" "}
      <span className={styles.cells} aria-hidden="true">
        {/* Si es además el de inicio, es "solo los nuevos". */}
        {estado !== "finished" && (
          <Casilla number={next} state="upcoming" isStart={startEpisodio >= next} />
        )}
        {[...previousEpisodios, ...recentEpisodios].toReversed().map((number) => (
          <Casilla
            key={number}
            number={number}
            state={casillaStateOf(enPc, number)}
            percent={percent}
            isStart={number === startEpisodio}
          />
        ))}
      </span>
    </span>
  );
}

function NoSeguimientos() {
  return (
    <div className={styles.empty}>
      <EmptyEpisodioGrid />
      <h2>Todavía no sigues ningún Anime</h2>
      <p>Escribe un nombre en el buscador de arriba, ábrelo y márcalo como “Estoy viendo”.</p>
    </div>
  );
}

const skeletons = Array.from({ length: 5 }, (_, index) => index);

/** El hueco de la lista mientras carga. Quien lo usa anuncia la carga. */
export function SeguimientoListLoading() {
  return (
    <div className={styles.list}>
      {skeletons.map((index) => (
        <AnimeCardSkeleton key={index} layout="framed" />
      ))}
    </div>
  );
}
