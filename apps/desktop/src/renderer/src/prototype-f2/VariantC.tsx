// PROTOTIPO. Variante C, "Lista y detalle": lista densa a la izquierda, detalle siempre abierto y barra inferior.
import { type FormEvent, useState } from "react";
import { Button } from "../components/Button.tsx";
import { EmptyEpisodioGrid } from "../components/EpisodioGrid.tsx";
import { Notice } from "../components/Notice.tsx";
import { Skeleton } from "../components/Skeleton.tsx";
import { ThemeToggle } from "../components/ThemeToggle.tsx";
import { type Anime, countFrom, findAnime, lastEpisode, pad } from "./data.ts";
import type { Proto, View } from "./proto.ts";
import { AccountMenu, EpisodeBlock, JkanimeError, Poster } from "./shared.tsx";
import styles from "./VariantC.module.css";

const tabs: { view: View; label: string }[] = [
  { view: "viendo", label: "Viendo" },
  { view: "ultimos", label: "Últimos" },
  { view: "buscar", label: "Buscar" },
];
const seven = Array.from({ length: 7 }, (_, index) => index);

export function VariantC({ p }: { p: Proto }) {
  const view = p.view === "cuenta" ? "viendo" : p.view;
  const first =
    view === "viendo"
      ? p.watching[0]
      : view === "ultimos"
        ? findAnime(p.latest[0]?.slug ?? null)
        : undefined;
  const anime = p.anime ?? first;
  return (
    <div className={styles.layout} aria-busy={p.loading}>
      <section className={styles.list} aria-label="Animes">
        <div className={styles.top}>
          <span className={styles.brand}>rice-anime</span>
          <AccountMenu />
        </div>
        <div className={styles.tabs}>
          {tabs.map((tab) => (
            <button
              type="button"
              key={tab.view}
              aria-pressed={view === tab.view}
              onClick={() => p.go({ view: tab.view, slug: null })}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <List p={p} view={view} selected={anime} />
      </section>
      <main className={styles.main}>
        {p.loading ? (
          <DetailSkeleton />
        ) : anime ? (
          <Detail key={anime.slug} p={p} anime={anime} />
        ) : (
          <div className={styles.nothing}>
            <EmptyEpisodioGrid />
            <p>
              {view === "buscar"
                ? "Busca un Anime y ábrelo para ver aquí sus Episodios."
                : "Todavía no sigues ningún Anime."}
            </p>
            {view !== "buscar" && (
              <Button variant="primary" onClick={() => p.go({ view: "buscar" })}>
                Buscar un Anime
              </Button>
            )}
          </div>
        )}
      </main>
      <RevisionBar p={p} />
    </div>
  );
}

function Row({
  p,
  anime,
  selected,
  note,
  number,
}: {
  p: Proto;
  anime: Anime;
  selected: boolean;
  note?: string;
  number?: number;
}) {
  return (
    <li>
      <button
        type="button"
        className={styles.row}
        aria-current={selected || undefined}
        onClick={() => p.openAnime(anime)}
      >
        <span className={styles.thumb}>
          <Poster anime={anime} />
        </span>
        <span className={styles.rowText}>
          <span>{anime.title}</span>
          {note && <small>{note}</small>}
        </span>
        {number !== undefined && <strong>{pad(number)}</strong>}
      </button>
    </li>
  );
}

function List({ p, view, selected }: { p: Proto; view: View; selected: Anime | undefined }) {
  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    p.go({ query: String(new FormData(event.currentTarget).get("q")).trim(), slug: null });
  };
  const skeleton = seven.map((index) => (
    <li key={index} className={styles.row}>
      <Skeleton width={44} height={60} />
      <span className={styles.rowText}>
        <Skeleton width={170} height={14} />
        <Skeleton width={110} height={12} />
      </span>
    </li>
  ));
  const following = (anime: Anime) => (anime.slug in p.follows ? { note: "Estoy viendo" } : {});

  let rows: React.ReactNode;
  if (view === "buscar" && p.broken)
    rows = <JkanimeError retry={() => p.go({ scenario: "datos" })} />;
  else if (p.loading) rows = <ul>{skeleton}</ul>;
  else if (view === "viendo")
    rows = p.watching.length ? (
      <ul>
        {p.watching.map((anime) => (
          <Row
            key={anime.slug}
            p={p}
            anime={anime}
            selected={anime === selected}
            note={`Desde el ${p.follows[anime.slug]}`}
            number={lastEpisode(anime)}
          />
        ))}
      </ul>
    ) : (
      <p className={styles.hint}>Los Animes que marques como “Estoy viendo” aparecen aquí.</p>
    );
  else if (view === "ultimos")
    rows = p.latest.length ? (
      <ul>
        {p.latest.map(({ slug, episode }) => {
          const anime = findAnime(slug);
          return (
            anime && (
              <Row
                key={slug + episode}
                p={p}
                anime={anime}
                selected={anime === selected}
                number={episode}
                {...following(anime)}
              />
            )
          );
        })}
      </ul>
    ) : (
      <p className={styles.hint}>
        Esta lista se llena con la primera Revisión de jkanime, que empieza en unos minutos.
      </p>
    );
  else if (p.results && p.revision.kind === "waiting")
    rows = <Notice waiting>La búsqueda sigue sola cuando pases la verificación.</Notice>;
  else if (p.results?.length === 0)
    rows = (
      <p className={styles.hint}>
        jkanime no tiene ningún Anime con “{p.query}”. Prueba con menos palabras.
      </p>
    );
  else
    rows = (
      <ul>
        {p.results?.map((anime) => (
          <Row
            key={anime.slug}
            p={p}
            anime={anime}
            selected={anime === selected}
            {...following(anime)}
          />
        ))}
      </ul>
    );

  return (
    <>
      {view === "buscar" && (
        <form className={styles.search} onSubmit={search}>
          <input
            name="q"
            type="search"
            aria-label="Nombre del Anime"
            placeholder="Nombre del Anime"
            defaultValue={p.query}
          />
          <Button variant="outline" type="submit">
            Buscar
          </Button>
        </form>
      )}
      <div className={styles.scroll}>{rows}</div>
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className={styles.detail}>
      <Skeleton height={200} borderRadius={0} />
      <div className={styles.body}>
        <Skeleton width="60%" height={34} />
        <Skeleton height={14} />
        <Skeleton width="80%" height={14} />
        <Skeleton height={220} borderRadius={12} />
      </div>
    </div>
  );
}

function Detail({ p, anime }: { p: Proto; anime: Anime }) {
  const last = lastEpisode(anime);
  const saved = p.follows[anime.slug];
  const [draft, setDraft] = useState(last);
  if (p.broken && saved === undefined)
    return (
      <div className={styles.body}>
        <JkanimeError retry={() => p.go({ scenario: "datos" })} />
      </div>
    );
  const set = (value: number) =>
    Number.isInteger(value) && setDraft(Math.min(last + 1, Math.max(1, value)));
  const count = countFrom(anime, draft);

  return (
    <div className={styles.detail}>
      <div className={styles.banner}>
        <Poster anime={anime} />
      </div>
      <div className={styles.body}>
        <h1>{anime.title}</h1>
        <p className={styles.description}>{anime.description}</p>
        {saved === undefined ? (
          <div className={styles.follow}>
            <span>Descargar desde el Episodio</span>
            <div className={styles.stepper}>
              <button
                type="button"
                aria-label="Uno antes"
                disabled={draft <= 1}
                onClick={() => set(draft - 1)}
              >
                −
              </button>
              <input
                inputMode="numeric"
                aria-label="Episodio de inicio"
                value={draft}
                onChange={(event) => set(Number(event.target.value))}
              />
              <button
                type="button"
                aria-label="Uno después"
                disabled={draft > last}
                onClick={() => set(draft + 1)}
              >
                +
              </button>
            </div>
            <Button variant="primary" onClick={() => p.follow(anime.slug, draft)}>
              Estoy viendo
            </Button>
            <p role="status">
              {draft > last
                ? "Solo nuevos: no se baja nada de lo ya publicado."
                : `Baja ${count === 1 ? "1 ya publicado" : `${count} ya publicados`} y los que salgan. `}
              {draft <= last && (
                <button type="button" onClick={() => set(last + 1)}>
                  Prefiero solo nuevos
                </button>
              )}
            </p>
          </div>
        ) : (
          <div className={styles.follow}>
            <span>Estoy viendo, desde el Episodio {saved}</span>
            <Button variant="secondary" onClick={() => p.unfollow(anime.slug)}>
              Dejar de ver
            </Button>
          </div>
        )}
        <EpisodeBlock anime={anime} start={saved ?? draft} />
      </div>
    </div>
  );
}

function RevisionBar({ p }: { p: Proto }) {
  const { kind, short, last, next, progress } = p.revision;
  return (
    <footer className={`${styles.bar} ${kind === "waiting" ? styles.waiting : ""}`}>
      <span role="status">{kind === "waiting" ? "jkanime pide una verificación" : short}</span>
      {kind === "waiting" ? (
        <button type="button" onClick={p.openVerification}>
          Pasar verificación
        </button>
      ) : (
        <div className={styles.timeline}>
          <span>{last}</span>
          <div className={styles.track}>
            <div style={{ width: `${progress * 100}%` }} />
          </div>
          <span>{next}</span>
        </div>
      )}
      <ThemeToggle />
    </footer>
  );
}
