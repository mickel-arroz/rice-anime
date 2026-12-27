import type { DetalleDeAnime } from "../detalle.ts";
import { casillaStateOf, type EnEstaPc, pideAtencion, tallyText } from "../en-esta-pc.ts";
import { type Inicio, inicioText } from "../episodio-inicio.ts";
import { lastNumberOf } from "../episodios.ts";
import { isDownloadedIn, type OtroDispositivo } from "../otros-dispositivos.ts";
import type { ValidacionDeAnime } from "../validacion.ts";
import { CasillaButton, CasillaLegend } from "./Casilla.tsx";
import type { DescargasContext } from "./DescargaButton.tsx";
import { InicioLine } from "./DesdeCuando.tsx";
import styles from "./EpisodiosBox.module.css";
import { EpisodiosBox, type EpisodiosProps, useRange } from "./EpisodiosBox.tsx";
import { EnEstaPcInspection, SinDescargaInspection } from "./Inspection.tsx";
import { LosQueFaltan } from "./LosQueFaltan.tsx";
import { MarcasLegend, OtrosDispositivosList, otrosNames } from "./OtrosDispositivos.tsx";
import { SueltosGrid } from "./SueltosGrid.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

interface EpisodioPanelProps extends EpisodiosProps {
  /** Si el Usuario sigue el Anime. */
  inicio: Inicio | undefined;
  /** Lo que hay en esta PC, por número; `null` mientras no se sabe qué le toca. */
  enPc: ReadonlyMap<number, EnEstaPc> | null;
  /** Se sabe qué le toca a esta PC. */
  isColaKnown: boolean;
  /** Los que le faltan a esta PC, de menor a mayor. */
  faltan: number[];
  /** Los demás Dispositivos del Usuario, y lo que tienen de este Anime. */
  otros: OtroDispositivo[];
  /** Lo que hace el Usuario con ellos, y la casilla abierta. */
  detalle: DetalleDeAnime;
  deValidar: ValidacionDeAnime;
  context: DescargasContext;
}

/**
 * Los Episodios de un Anime y qué es de cada uno en esta PC y en los demás Dispositivos. Pulsar una
 * casilla lo cuenta.
 */
export function EpisodioPanel(props: EpisodioPanelProps) {
  const { ficha, episodios, inicio, enPc, isDownloading, isColaKnown, context } = props;
  const { faltan, otros, isPartial, detalle } = props;
  const { number: chosen, press, keep } = detalle.casilla;
  const { shown, rangeSelect } = useRange(episodios, chosen);
  if (!enPc) {
    return (
      <EpisodiosBox {...props} aside={rangeSelect} isBusy>
        <Skeleton height={150} />
      </EpisodiosBox>
    );
  }
  const known = episodios.flatMap(({ number }) => enPc.get(number) ?? []);
  const stateOf = (number: number) => casillaStateOf(enPc, number);
  const percent = context.enCurso?.percent ?? null;
  const tally = tallyText(known);
  const detail = tally && `En esta PC: ${tally}`;
  // Aquí, y no en otro panel, para seguir en el tramo que estaba a la vista.
  if (detalle.modo.name === "sueltos") {
    return (
      <EpisodiosBox {...props} aside={rangeSelect} detail={detail}>
        <SueltosGrid
          numbers={shown.map(({ number }) => number)}
          start={inicio?.number}
          {...{ stateOf, percent, sueltos: detalle.modo.sueltos }}
        />
      </EpisodiosBox>
    );
  }
  // Sin nada elegido, se abre en lo que pide atención o, si no hay, en el último.
  const isShown = (one: number) => shown.some(({ number }) => number === one);
  const attention = pideAtencion(known.filter(({ number }) => isShown(number)));
  const selected =
    chosen !== null && isShown(chosen) ? chosen : (attention ?? shown.at(-1))?.number;
  const isElsewhere = (number: number) => otros.some((otro) => isDownloadedIn(otro, number));
  const marcasOf = (number: number) =>
    otros.map((otro) => ({
      id: otro.id,
      isFilled: otro.episodios.status === "known" ? isDownloadedIn(otro, number) : null,
    }));

  const inspection = (selected: number) => {
    const episodio = enPc.get(selected);
    return episodio ? (
      <EnEstaPcInspection
        ficha={ficha}
        episodio={episodio}
        context={context}
        onAct={() => keep(selected)}
      />
    ) : (
      <SinDescargaInspection
        {...{ ficha, inicio, isDownloading, isColaKnown, context }}
        number={selected}
        isElsewhere={isElsewhere(selected)}
        onAsk={() => detalle.askOne(selected)}
      />
    );
  };

  return (
    <EpisodiosBox {...props} aside={rangeSelect} detail={detail}>
      {inicio && (
        <InicioLine
          text={inicioText(inicio, lastNumberOf(episodios))}
          // De una lista incompleta no se sabe entre cuáles se elige.
          onChange={isPartial ? undefined : detalle.change}
          disabled={context.offline}
          isBack={detalle.vuelveDe === "change"}
        />
      )}
      {/* De una lista incompleta no se sabe cuántos faltan. */}
      {!isPartial && inicio && (
        <LosQueFaltan
          {...{ ficha, context }}
          numbers={faltan}
          start={inicio.number}
          deValidar={props.deValidar}
        />
      )}
      <ul className={styles.cells}>
        {shown.map(({ number }) => (
          <li key={number}>
            <CasillaButton
              number={number}
              state={stateOf(number)}
              percent={percent}
              isStart={number === inicio?.number}
              isSelected={number === selected}
              marcas={marcasOf(number)}
              alsoIn={otrosNames(otros, number)}
              onSelect={() => press(number)}
            />
          </li>
        ))}
      </ul>
      <CasillaLegend
        states={shown.map(({ number }) => stateOf(number))}
        hasStart={inicio !== undefined}
      />
      {otros.some(({ episodios }) => episodios.status === "known") && (
        <MarcasLegend otros={otros} />
      )}
      {selected !== undefined && <div tabIndex={-1}>{inspection(selected)}</div>}
      {selected !== undefined && otros.length > 0 && (
        <OtrosDispositivosList otros={otros} number={selected} />
      )}
    </EpisodiosBox>
  );
}
