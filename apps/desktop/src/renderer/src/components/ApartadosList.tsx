import { sitioPrincipal } from "@rice-anime/shared";
import { type RefObject, useRef } from "react";
import type { EpisodioApartado } from "../../../shared/descargas.ts";
import type { AnimeEncontrado } from "../../../shared/sitios.ts";
import { type ApartadoGroup, apartadoGroups } from "../apartados.ts";
import { useFocusOnRemoval } from "../focus.ts";
import { ApartadoButton } from "./ApartadoButton.tsx";
import styles from "./ApartadosList.module.css";
import { Casilla } from "./Casilla.tsx";
import { Button } from "./ui/Button.tsx";

type TitleRef = RefObject<HTMLHeadingElement | null>;
type OnOpenAnime = (anime: Pick<AnimeEncontrado, "slug" | "title">) => void;

interface ApartadosListProps {
  apartados: EpisodioApartado[];
  /** Además, algo baja o está en cola. */
  hasMore: boolean;
  /** El título de la vista, que recibe el foco cuando ya no queda ninguno. */
  viewTitle: TitleRef;
  onOpenAnime: OnOpenAnime;
}

/** "Te esperan": los Episodios que necesitan algo del Usuario, juntos por lo que hay que hacer. */
export function ApartadosList(props: ApartadosListProps) {
  const { apartados, hasMore, viewTitle, onOpenAnime } = props;
  const section = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useFocusOnRemoval(section, viewTitle);
  return (
    <section ref={section} className={styles.section} aria-labelledby="te-esperan">
      <h2 id="te-esperan" ref={title} tabIndex={-1}>
        Te esperan
      </h2>
      <p>
        Necesitan algo de ti.{" "}
        {hasMore
          ? "Los demás siguen bajando, y estos no cuentan como fallidos."
          : "No hay nada más en cola."}
      </p>
      <ul className={styles.groups}>
        {apartadoGroups(apartados, sitioPrincipal.name).map((group) => (
          <Group key={group.id} group={group} listTitle={title} onOpenAnime={onOpenAnime} />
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
}

function Group({ group, listTitle, onOpenAnime }: GroupProps) {
  const item = useRef<HTMLLIElement>(null);
  useFocusOnRemoval(item, listTitle);
  return (
    <li ref={item} className={styles.group}>
      <div className={styles.text}>
        <h3>{group.title}</h3>
        <p>{group.text}</p>
        <ul className={styles.animes}>
          {group.animes.map((anime) => (
            <li key={anime.slug}>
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
                {anime.title}
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <ApartadoButton action={group.action} />
    </li>
  );
}
