import { type FichaRef, isSpecial, sitioOf } from "@rice-anime/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { EpisodioVisto } from "../../../shared/sitios.ts";
import { casillaNames } from "../casillas.ts";
import { momentText } from "../dates.ts";
import type { ElegirInicio } from "../elegir-inicio.ts";
import type { ElegirSueltos } from "../elegir-sueltos.ts";
import {
  casillaStateOf,
  type EnEstaPc,
  firstOf,
  sinDescargaInfo,
  tallyText,
} from "../en-esta-pc.ts";
import { type Inicio, inicioText, type StartPlan } from "../episodio-inicio.ts";
import { episodioRanges, lastDetection } from "../episodios.ts";
import { downloadsManual } from "../messages.ts";
import { isDownloadedIn, type OtroDispositivo } from "../otros-dispositivos.ts";
import { useNow } from "../useNow.ts";
import { Casilla, CasillaButton, CasillaLegend, CasillaOption } from "./Casilla.tsx";
import type { DescargasContext } from "./DescargaButton.tsx";
import { InicioLine } from "./DesdeCuando.tsx";
import { EpisodioLinks } from "./EpisodioLinks.tsx";
import styles from "./EpisodioPanel.module.css";
import { EnEstaPcInspection, Inspection } from "./Inspection.tsx";
import { LosQueFaltan } from "./LosQueFaltan.tsx";
import { MarcasLegend, OtrosDispositivosList, otrosNames } from "./OtrosDispositivos.tsx";
import { SueltosGrid } from "./SueltosGrid.tsx";
import { Menu } from "./ui/Menu.tsx";
import { MenuGroup, MenuRadio } from "./ui/MenuItems.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";
import { SteadyButton } from "./ui/SteadyButton.tsx";

interface EpisodiosProps {
  ficha: FichaRef;
  /** De menor a mayor número. */
  episodios: EpisodioVisto[];
  /** Todavía se comprueba si el Sitio tiene más. */
  isUpdating?: boolean;
  /** Son solo los que se conocen: la lista del Sitio nunca se ha leído completa. */
  isPartial?: boolean;
  /** Esta PC es un Dispositivo descargador. */
  isDownloading: boolean;
}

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
  /** La casilla abierta, y cómo cambiar el Episodio de inicio. */
  elegir: ElegirInicio;
  /** Pedir varios, o uno solo. */
  sueltos: ElegirSueltos;
  context: DescargasContext;
}

/**
 * Los Episodios de un Anime y qué es de cada uno en esta PC y en los demás Dispositivos. Pulsar una
 * casilla lo cuenta.
 */
export function EpisodioPanel(props: EpisodioPanelProps) {
  const { ficha, episodios, inicio, enPc, isDownloading, isColaKnown, context } = props;
  const { faltan, otros, isPartial, elegir, sueltos } = props;
  const { number: chosen, press, keep } = elegir.casilla;
  const { shown, rangeSelect } = useRange(episodios, chosen);
  if (!enPc) {
    return (
      <Panel {...props} aside={rangeSelect} isBusy>
        <Skeleton height={150} />
      </Panel>
    );
  }
  const known = episodios.flatMap(({ number }) => enPc.get(number) ?? []);
  const stateOf = (number: number) => casillaStateOf(enPc, number);
  const percent = context.enCurso?.percent ?? null;
  const tally = tallyText(known);
  const detail = tally && `En esta PC: ${tally}`;
  // Aquí, y no en otro panel, para seguir en el tramo que estaba a la vista.
  if (sueltos.isOpen) {
    return (
      <Panel {...props} aside={rangeSelect} detail={detail}>
        <SueltosGrid
          numbers={shown.map(({ number }) => number)}
          start={inicio?.number}
          {...{ stateOf, percent, sueltos }}
        />
      </Panel>
    );
  }
  // Sin nada elegido, se abre en lo que pide atención o, si no hay, en el último.
  const isShown = (one: number) => shown.some(({ number }) => number === one);
  const attention = firstOf(
    known.filter(({ number }) => isShown(number)),
    ["apart", "failed", "downloading", "missing", "changed"],
  );
  const selected =
    chosen !== null && isShown(chosen) ? chosen : (attention ?? shown.at(-1))?.number;
  const cannotAsk = context.offline || context.isAsking;
  const isElsewhere = (number: number) => otros.some((otro) => isDownloadedIn(otro, number));
  const marcasOf = (number: number) =>
    otros.map((otro) => ({
      id: otro.id,
      isFilled: otro.episodios.status === "known" ? isDownloadedIn(otro, number) : null,
    }));

  const inspection = (selected: number) => {
    const episodio = enPc.get(selected);
    if (episodio) {
      return (
        <EnEstaPcInspection
          ficha={ficha}
          episodio={episodio}
          context={context}
          onAct={() => keep(selected)}
        />
      );
    }
    const links = <EpisodioLinks fichas={context.fichasDe(ficha, selected)} number={selected} />;
    const askButton = (text: string) => (
      <SteadyButton
        variant="secondary"
        disabled={cannotAsk}
        onClick={() => {
          keep(selected);
          sueltos.askOne(selected);
        }}
      >
        {text}
      </SteadyButton>
    );
    if (isElsewhere(selected)) {
      return (
        <Inspection
          links={links}
          title={`Episodio ${selected}. No está en esta PC`}
          action={askButton("Descargar también aquí")}
        >
          Se descargó en otro Dispositivo.
        </Inspection>
      );
    }
    const { title, text } = sinDescargaInfo(selected, {
      ...{ inicio, isDownloading, isColaKnown },
    });
    return (
      <Inspection
        title={`Episodio ${selected}. ${title}`}
        links={links}
        action={askButton("Descargar solo este")}
      >
        {text}
      </Inspection>
    );
  };

  return (
    <Panel {...props} aside={rangeSelect} detail={detail}>
      {inicio && (
        <InicioLine
          text={inicioText(inicio, lastNumberOf(episodios))}
          // De una lista incompleta no se sabe entre cuáles se elige.
          onChange={isPartial ? undefined : elegir.change}
          disabled={context.offline}
          isBack={elegir.isBackFromChange}
        />
      )}
      {/* De una lista incompleta no se sabe cuántos faltan. */}
      {!isPartial && inicio && <LosQueFaltan ficha={ficha} numbers={faltan} context={context} />}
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
    </Panel>
  );
}

interface StartPanelProps extends EpisodiosProps {
  /** Cuántos hay, si no se dice como siempre. */
  summary?: string;
  /** Qué pasaría con lo que lleva elegido. */
  plan: StartPlan;
  /** El Episodio de inicio que tiene, si está cambiándolo. */
  current?: number | undefined;
  /** Cuánto lleva la que baja, de 0 a 100, si se sabe. */
  percent?: number | null;
  onPick: (number: number) => void;
}

/**
 * Los Episodios para elegir el de inicio. Son botones de opción: se elige uno, con el ratón o con
 * las flechas, y el teclado no tiene que pasar por todos para llegar al pie.
 */
export function StartPanel(props: StartPanelProps) {
  const { episodios, plan, current, percent = null, onPick } = props;
  const { start, option } = plan;
  const { shown, isLast, rangeSelect, keepRange } = useRange(episodios, start);
  const group = useRef<HTMLDivElement>(null);

  // El botón que lo abrió desaparece: el foco sigue en lo que se pregunta. Con "Solo los nuevos", es esa opción.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al empezar a elegir.
  useEffect(() => {
    if (option === "new") return;
    const inputs = group.current;
    const first = inputs?.querySelector("input:checked") ?? inputs?.querySelector("input:enabled");
    if (first instanceof HTMLElement) first.focus();
  }, []);
  // Va al elegido, que puede saberse después. Si el Usuario ya está en otra parte, no lo mueve.
  const hasStart = start !== null;
  useEffect(() => {
    if (!hasStart || !group.current?.contains(document.activeElement)) return;
    group.current.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, [hasStart]);

  const { stateOf } = plan;
  /** El que no ha salido, si se empieza en él. De uno finalizado no se espera, y no se nombra. */
  const next = isLast && !plan.isFinished && upcomingIn(plan, current);
  const states = shown.map(({ number }) => stateOf(number));
  if (next) states.push("upcoming");
  const isShown = (one: number | null | undefined) =>
    one === next || shown.some(({ number }) => number === one);
  const describe = (number: number) =>
    [
      plan.bajan.includes(number) ? "Bajará" : casillaNames[stateOf(number)],
      number === current && "tu inicio actual",
    ]
      .filter(Boolean)
      .join(", ");
  return (
    <Panel {...props} aside={rangeSelect}>
      <div
        ref={group}
        className={styles.cells}
        role="radiogroup"
        aria-label="¿Desde qué Episodio lo descargamos?"
      >
        {shown.map(({ number }) => (
          <CasillaOption
            key={number}
            name="episodio-de-inicio"
            number={number}
            state={stateOf(number)}
            percent={percent}
            description={describe(number)}
            isStart={number === start}
            wasStart={number === current}
            disabled={isSpecial(number)}
            onPick={() => {
              // Si aparecen más Episodios, lo elegido sigue a la vista.
              keepRange();
              onPick(number);
            }}
          />
        ))}
        {next && (
          <Casilla
            number={next}
            state="upcoming"
            isStart={next === start}
            wasStart={next === current}
          />
        )}
      </div>
      <CasillaLegend
        states={states}
        hasStart={isShown(start)}
        hadStart={current !== undefined && current !== start && isShown(current)}
      />
    </Panel>
  );
}

/** El Episodio que todavía no sale y en el que se empieza, con lo elegido o con lo que tiene. */
const upcomingIn = ({ start, last }: StartPlan, current: number | undefined) =>
  [start, current].find((one) => one && last !== null && one > last);

/** El último no especial. */
const lastNumberOf = (episodios: EpisodioVisto[]) =>
  episodios.findLast(({ number }) => !isSpecial(number))?.number ?? null;

/** El tramo a la vista, si los Episodios son muchos, y el desplegable para cambiarlo. */
function useRange(episodios: EpisodioVisto[], openIn: number | null) {
  const ranges = episodioRanges(episodios);
  /** `null`: el último tramo, aunque la lista crezca. Al abrirse, el de ese Episodio. */
  const [chosen, setChosen] = useState<number | null>(() => {
    const index = ranges.findIndex(({ episodios }) =>
      episodios.some(({ number }) => number === openIn),
    );
    return index === -1 ? null : index;
  });
  const index = Math.min(chosen ?? Number.POSITIVE_INFINITY, ranges.length - 1);
  return {
    shown: ranges[index]?.episodios ?? [],
    isLast: index === ranges.length - 1,
    keepRange: () => setChosen(index),
    rangeSelect: ranges.length > 1 && (
      <Menu label="Tramo de Episodios" value={ranges[index]?.label} face={{ kind: "value" }}>
        <MenuGroup isWide>
          {ranges.map(({ label }, position) => (
            <MenuRadio
              key={label}
              isChecked={position === index}
              onSelect={() => setChosen(position)}
            >
              {label}
            </MenuRadio>
          ))}
        </MenuGroup>
      </Menu>
    ),
  };
}

interface PanelProps extends EpisodiosProps {
  /** En lugar de cuántos hay y desde cuándo. */
  summary?: string | undefined;
  /** Otra línea bajo cuántos hay. */
  detail?: string;
  aside: ReactNode;
  isBusy?: boolean;
  children: ReactNode;
}

/** El recuadro, con cuántos Episodios hay. */
function Panel(props: PanelProps) {
  const { ficha, episodios, isUpdating, isPartial, isDownloading, detail, aside } = props;
  const { summary, isBusy = false, children } = props;
  const now = useNow();
  const detected = lastDetection(episodios);
  return (
    <section tabIndex={-1} className={styles.panel} aria-label="Episodios" aria-busy={isBusy}>
      <div className={styles.head}>
        {summary ? (
          <p>{summary}</p>
        ) : (
          <p>
            {isPartial && "Solo conocemos "}
            {countText(episodios.length)}
            {detected &&
              !isPartial &&
              `, el último detectado ${momentText(detected, now).toLowerCase()}`}
            {(!isDownloading || detail) && "."}
            {!isDownloading && <span className={styles.line}>{downloadsManual}</span>}
            {detail && <span className={styles.line}>{detail}</span>}
            {isUpdating && (
              <span role="status" className={styles.updating}>
                Buscando más en {sitioOf(ficha.sitio).name}
              </span>
            )}
          </p>
        )}
        {aside}
      </div>
      {children}
    </section>
  );
}

export function countText(count: number) {
  if (count === 0) return "Todavía no tiene Episodios";
  return count === 1 ? "1 Episodio" : `${count} Episodios`;
}

/** El mismo hueco mientras se leen los Episodios de un Anime sin guardar. */
export function EpisodioPanelLoading({ read, total }: { read: number; total: number | null }) {
  return (
    <section className={styles.panel} aria-label="Episodios" aria-busy="true">
      <p className={styles.head} role="status">
        {/* Solo se anuncia al empezar: son muchas páginas seguidas. */}
        Leyendo Episodios
        {total !== null && (
          <span aria-hidden="true">
            {read} de {total}
          </span>
        )}
      </p>
      <Skeleton height={150} />
    </section>
  );
}
