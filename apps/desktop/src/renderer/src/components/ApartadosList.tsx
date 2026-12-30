import { fichaKey, type Sitio } from "@rice-anime/shared";
import { type RefObject, useRef } from "react";
import type { EpisodioApartado, FichaPorElegir } from "../../../shared/descargas.ts";
import type { AnimeConTitulo } from "../../../shared/sitios.ts";
import { type ApartadoGroup, apartadoGroups } from "../apartados.ts";
import { useFocusOnRemoval } from "../focus.ts";
import { ApartadoButton } from "./ApartadoButton.tsx";
import styles from "./ApartadosList.module.css";
import { Casilla } from "./Casilla.tsx";
import { Button } from "./ui/Button.tsx";
import { ShortTitle } from "./ui/ShortTitle.tsx";

type TitleRef = RefObject<HTMLHeadingElement | null>;
type OnOpenAnime = (anime: AnimeConTitulo) => void;

interface ApartadosListProps {
  apartados: EpisodioApartado[];
  /** Los Sitios que se usan, por prioridad. */
  activos: readonly Sitio[];
  /** Qué pasa con lo demás de la cola: baja, está en pausa, o no hay nada más. */
  others: "going" | "paused" | "none";
  /** El título de la vista, que recibe el foco cuando ya no queda ninguno. */
  viewTitle: TitleRef;
  onOpenAnime: OnOpenAnime;
  onChoose: (anime: FichaPorElegir) => void;
}

const othersText = {
  going: "Los demás siguen bajando, y estos no cuentan como fallidos.",
  paused: "Los demás están en pausa, y estos no cuentan como fallidos.",
  none: "No hay nada más en cola.",
};

/** "Te esperan": los Episodios que necesitan algo del Usuario, juntos por lo que hay que hacer. */
export function ApartadosList(props: ApartadosListProps) {
  const { apartados, activos, others, viewTitle, onOpenAnime, onChoose } = props;
  const section = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useFocusOnRemoval(section, viewTitle);
  return (
    <section ref={section} className={styles.section} aria-labelledby="te-esperan">
      <h2 id="te-esperan" ref={title} tabIndex={-1}>
        Te esperan
      </h2>
      <p>Necesitan algo de ti. {othersText[others]}</p>
      <ul className={styles.groups}>
        {apartadoGroups(apartados, activos).map((group) => (
          <Group key={group.id} group={group} listTitle={title} {...{ onOpenAnime, onChoose }} />
        ))}
      </ul>
    </section>
  );
}

interface GroupProps {
  group: ApartadoGroup;
  /** Recibe el foco si este grupo desaparece y quedan otros. */
  listTitle: TitleRef;
  onOpenAnime: OnOpenAnime;
  onChoose: (anime: FichaPorElegir) => void;
}

function Group({ group, listTitle, onOpenAnime, onChoose }: GroupProps) {
  const item = useRef<HTMLLIElement>(null);
  useFocusOnRemoval(item, listTitle);
  return (
    <li ref={item} className={styles.group}>
      <div className={styles.text}>
        <h3 className="plain-title">{group.title}</h3>
        <p>{group.text}</p>
        <ul className={styles.animes}>
          {group.animes.map((anime) => (
            <li key={fichaKey(anime)}>
              <span>
                {anime.numbers.map((number) => (
                  <Casilla
                    key={number}
                    number={number}
                    state="apart"
                    isStart={number === anime.startEpisodio}
                    className={styles.cell}
                  />
                ))}
              </span>
              <Button variant="plain" onClick={() => onOpenAnime(anime)}>
                <ShortTitle>{anime.title}</ShortTitle>
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <ApartadoButton action={group.action} onChoose={onChoose} />
    </li>
  );
}
