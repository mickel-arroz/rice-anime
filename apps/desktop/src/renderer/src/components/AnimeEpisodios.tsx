import type { FichaRef, FichasDeAnime, Sitio, SitioId } from "@rice-anime/shared";
import type { ReactNode } from "react";
import { fichasIn, pendientesEnEstaPc } from "../../../shared/descargas.ts";
import type { EpisodioVisto } from "../../../shared/sitios.ts";
import { atrasoNotice, sitioPorElegir } from "../atraso.ts";
import type { EnCursoInfo } from "../descarga-en-curso.ts";
import type { Descargas } from "../descargas.ts";
import type { DetalleDeAnime } from "../detalle.ts";
import type { EnEstaPc } from "../en-esta-pc.ts";
import type { Inicio } from "../episodio-inicio.ts";
import { availableIn, fichasCon, quitadasOffer } from "../fichas.ts";
import type { OtroDispositivo } from "../otros-dispositivos.ts";
import { useNow } from "../useNow.ts";
import type { ValidacionDeAnime } from "../validacion.ts";
import styles from "./AnimeEpisodios.module.css";
import { EpisodioPanel } from "./EpisodioPanel.tsx";
import { QuitadasNotice } from "./QuitadasNotice.tsx";
import { Button } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";

interface AnimeEpisodiosProps {
  ficha: FichaRef;
  /** `null` si todavía no se saben. */
  fichas: FichasDeAnime | null;
  /** Los de todas sus Fichas. */
  episodios: EpisodioVisto[];
  /** Los que ningún Sitio puede dar ahora. */
  noDisponibles: number[];
  /** Todavía se leen en el Sitio. */
  isUpdating?: boolean;
  /** Son solo los que se conocen: la lista del Sitio nunca se ha leído completa. */
  isPartial?: boolean;
  /** Si el Usuario sigue el Anime. */
  inicio: Inicio | undefined;
  descargas: Descargas;
  /** Lo que se dice de la que está en curso. */
  enCurso: EnCursoInfo | null;
  /** Lo que hay en esta PC, por número; `null` mientras se pregunta qué le toca. */
  enPc: ReadonlyMap<number, EnEstaPc> | null;
  isDownloading: boolean;
  offline: boolean;
  /** El nombre del sistema: "Windows". */
  system: string;
  /** Los Sitios que se usan, por prioridad. */
  activos: readonly Sitio[];
  otros: OtroDispositivo[];
  /** Lo que hace el Usuario con ellos. */
  detalle: DetalleDeAnime;
  deValidar: ValidacionDeAnime;
  /** Devuelve si quedó elegida otra Carpeta raíz. */
  chooseFolder: () => Promise<boolean>;
  /** Lo que se dice si no tiene ningún Sitio disponible. Entonces tampoco cuenta como atrasado. */
  sinSitio: ReactNode;
  /** Abre la elección de su Ficha en ese Sitio. */
  onElegir: (sitio: SitioId) => void;
}

/** Los Episodios de un Anime y qué es de cada uno, con lo que haya que decir antes de ellos. */
export function AnimeEpisodios(props: AnimeEpisodiosProps) {
  const { ficha, fichas, episodios, inicio, otros, detalle, onElegir } = props;
  const { isUpdating = false, isPartial = false } = props;
  const { descargas, enCurso, enPc, isDownloading, offline, system, activos, chooseFolder } = props;
  const now = useNow();
  /** Mientras elige sueltos solo se pregunta eso. */
  const isPickingSueltos = detalle.modo.name === "sueltos";
  const canAsk = (number: number) => !props.noDisponibles.includes(number);
  const disponibles = episodios.filter(({ number }) => canAsk(number));
  const isAvailable = availableIn(disponibles, fichas !== null);
  const offer = quitadasOffer(ficha, isAvailable, descargas);
  const atraso = !props.sinSitio && fichas && atrasoNotice(fichas, isAvailable, now);
  const porElegir = fichas && sitioPorElegir(fichas);
  const numbers = disponibles.map(({ number }) => number);
  return (
    <div className={styles.episodios} tabIndex={-1}>
      {atraso && !isPickingSueltos && (
        <Notice
          title={atraso.title}
          action={
            porElegir && (
              <Button variant="outline" disabled={offline} onClick={() => onElegir(porElegir)}>
                Elegir Ficha
              </Button>
            )
          }
        >
          {atraso.text}
        </Notice>
      )}
      {offer && !isPickingSueltos && (
        <QuitadasNotice
          offer={offer}
          cannotAsk={offline || descargas.isAsking}
          onKeep={() => descargas.keepQuitadas(ficha)}
          onRedownload={(numbers) => descargas.redownloadQuitadas(ficha, numbers)}
        />
      )}
      <EpisodioPanel
        {...{ isUpdating, isPartial, ficha, episodios, inicio, isDownloading, otros }}
        {...{ detalle, enPc }}
        deValidar={props.deValidar}
        sinSitio={props.sinSitio}
        isColaKnown={descargas.cola !== null}
        faltan={pendientesEnEstaPc(ficha, numbers, inicio?.number, descargas).faltan}
        context={{
          ...descargas,
          ...{ enCurso, offline, system, activos, chooseFolder, canAsk },
          fichasDe: (ficha, number) =>
            fichas ? fichasCon(number, fichas) : fichasIn(descargas.emparejados, ficha, activos),
          onChooseFicha: ({ en }) => onElegir(en),
        }}
      />
    </div>
  );
}
