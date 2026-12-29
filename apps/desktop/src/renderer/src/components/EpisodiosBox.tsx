import { type FichaRef, sitioOf } from "@rice-anime/shared";
import { type ReactNode, useMemo, useState } from "react";
import type { EpisodioVisto } from "../../../shared/sitios.ts";
import { momentText } from "../dates.ts";
import { episodioRanges, lastDetection } from "../episodios.ts";
import { downloadsManual } from "../messages.ts";
import { episodiosText } from "../numeros.ts";
import { useNow } from "../useNow.ts";
import styles from "./EpisodiosBox.module.css";
import { Menu } from "./ui/Menu.tsx";
import { MenuGroup, MenuRadio } from "./ui/MenuItems.tsx";
import { Skeleton } from "./ui/Skeleton.tsx";

export interface EpisodiosProps {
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

/** El tramo a la vista, si los Episodios son muchos, y el desplegable para cambiarlo. */
export function useRange(episodios: EpisodioVisto[], openIn: number | null) {
  const ranges = useMemo(() => episodioRanges(episodios), [episodios]);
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

interface EpisodiosBoxProps extends EpisodiosProps {
  /** En lugar de cuántos hay y desde cuándo. */
  summary?: string | undefined;
  /** Otra línea bajo cuántos hay. */
  detail?: string;
  aside: ReactNode;
  isBusy?: boolean;
  children: ReactNode;
}

/** El recuadro, con cuántos Episodios hay. */
export function EpisodiosBox(props: EpisodiosBoxProps) {
  const { ficha, episodios, isUpdating, isPartial, isDownloading, detail, aside } = props;
  const { summary, isBusy = false, children } = props;
  const now = useNow();
  const detected = useMemo(() => lastDetection(episodios), [episodios]);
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
          </p>
        )}
        {isUpdating && (
          <p role="status" className="visually-hidden">
            Buscando más en {sitioOf(ficha.sitio).name}
          </p>
        )}
        {aside && <div className={styles.aside}>{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** Cuántos Episodios tiene un Anime. */
export const countText = (count: number) =>
  count === 0 ? "Todavía no tiene Episodios" : episodiosText(count);

/** El mismo hueco mientras se leen los Episodios de un Anime sin guardar. */
export function EpisodioPanelLoading({ isDownloading }: Pick<EpisodiosProps, "isDownloading">) {
  return (
    <section className={styles.panel} aria-label="Episodios" aria-busy="true">
      <p role="status" className="visually-hidden">
        Leyendo Episodios
      </p>
      {/* Las mismas líneas que tendrá al llegar. */}
      <div className={styles.head}>
        <div className={styles.headLoading}>
          <span>
            <Skeleton width={260} height={13} />
          </span>
          {!isDownloading && (
            <span>
              <Skeleton width={320} height={13} />
            </span>
          )}
        </div>
      </div>
      <Skeleton height={150} />
    </section>
  );
}
