// PROTOTIPO. Variante B, "Mesa única": sin secciones. El detalle entra en un panel y el inicio se elige en la cuadrícula.
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "../components/Button.tsx";
import { Notice } from "../components/Notice.tsx";
import { Skeleton } from "../components/Skeleton.tsx";
import { ThemeToggle } from "../components/ThemeToggle.tsx";
import { type Anime, countFrom, findAnime, isSpecial, lastEpisode, pad } from "./data.ts";
import type { Proto } from "./proto.ts";
import { AccountMenu, EpisodeBlock, JkanimeError, Poster } from "./shared.tsx";
import styles from "./VariantB.module.css";

const five = Array.from({ length: 5 }, (_, index) => index);

export function VariantB({ p }: { p: Proto }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    p.go({ query: String(new FormData(event.currentTarget).get("q")).trim(), slug: null });
  };
  return (
    <div className={styles.layout} aria-busy={p.loading}>
      <header className={styles.header}>
        <span className={styles.brand}>rice-anime</span>
        <form onSubmit={submit} key={p.query}>
          <input
            name="q"
            type="search"
            aria-label="Buscar un Anime en jkanime"
            placeholder="Buscar un Anime en jkanime"
            defaultValue={p.query}
          />
          <Button variant="secondary" type="submit">
            Buscar
          </Button>
        </form>
        <ThemeToggle />
        <AccountMenu />
      </header>
      <RevisionLine p={p} />
      <div className={styles.columns}>
        <main className={styles.main}>{p.query ? <Results p={p} /> : <Watching p={p} />}</main>
        <aside className={styles.aside}>
          <h2>Últimos agregados</h2>
          <Latest p={p} />
        </aside>
      </div>
      {p.anime && <Panel key={p.anime.slug} p={p} anime={p.anime} />}
    </div>
  );
}

function RevisionLine({ p }: { p: Proto }) {
  const { kind, short, last } = p.revision;
  return (
    <div className={`${styles.revision} ${kind === "waiting" ? styles.waiting : ""}`} role="status">
      <span>
        {kind === "waiting"
          ? "jkanime pide una verificación para seguir buscando Episodios"
          : short}
      </span>
      {kind === "waiting" ? (
        <button type="button" onClick={p.openVerification}>
          Pasar verificación
        </button>
      ) : (
        kind !== "never" && <span>Última: {last}</span>
      )}
    </div>
  );
}

/** Las últimas casillas de un Anime seguido, con la próxima por salir al final. */
function Strip({ anime, start }: { anime: Anime; start: number }) {
  const shown = anime.episodes.slice(-9);
  return (
    <span className={styles.strip} aria-hidden="true">
      {shown.map((episode) => (
        <span
          key={episode}
          className={[
            isSpecial(episode) && styles.special,
            episode >= start && styles.included,
            episode === start && styles.start,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {pad(episode)}
        </span>
      ))}
      <span className={`${styles.upcoming} ${start > lastEpisode(anime) ? styles.startNext : ""}`}>
        {pad(lastEpisode(anime) + 1)}
      </span>
    </span>
  );
}

function Watching({ p }: { p: Proto }) {
  if (p.loading)
    return (
      <>
        <h1 className={styles.title}>Estoy viendo</h1>
        {five.map((index) => (
          <div key={index} className={styles.row}>
            <Skeleton width={76} height={104} />
            <span className={styles.rowText}>
              <Skeleton width="55%" height={18} />
              <Skeleton width="35%" height={13} />
              <Skeleton height={34} />
            </span>
          </div>
        ))}
      </>
    );
  return (
    <>
      <h1 className={styles.title}>Estoy viendo</h1>
      {p.watching.length === 0 && (
        <div className={styles.empty}>
          <h2>Todavía no sigues ningún Anime</h2>
          <p>Escribe un nombre en el buscador de arriba, ábrelo y márcalo como “Estoy viendo”.</p>
        </div>
      )}
      {p.watching.map((anime) => {
        const start = p.follows[anime.slug] ?? 1;
        return (
          <button
            type="button"
            key={anime.slug}
            className={styles.row}
            onClick={() => p.openAnime(anime)}
          >
            <span className={styles.thumb}>
              <Poster anime={anime} />
            </span>
            <span className={styles.rowText}>
              <strong>{anime.title}</strong>
              <small>
                Desde el {start}. Último conocido: {lastEpisode(anime)}, {anime.detected}
              </small>
              <Strip anime={anime} start={start} />
            </span>
          </button>
        );
      })}
    </>
  );
}

function Results({ p }: { p: Proto }) {
  const waiting = p.revision.kind === "waiting";
  return (
    <>
      <div className={styles.resultsHead}>
        <h1 className={styles.title}>Resultados de “{p.query}”</h1>
        <Button variant="secondary" onClick={() => p.go({ query: "" })}>
          Volver a Estoy viendo
        </Button>
      </div>
      {p.broken ? (
        <JkanimeError retry={() => p.go({ scenario: "datos" })} />
      ) : waiting ? (
        <Notice waiting>La búsqueda sigue sola cuando pases la verificación.</Notice>
      ) : p.loading ? (
        <div className={styles.results}>
          {five.map((index) => (
            <Skeleton key={index} height={240} borderRadius={8} />
          ))}
        </div>
      ) : p.results?.length === 0 ? (
        <Notice>jkanime no tiene ningún Anime con “{p.query}”. Prueba con menos palabras.</Notice>
      ) : (
        <div className={styles.results}>
          {p.results?.map((anime) => (
            <button type="button" key={anime.slug} onClick={() => p.openAnime(anime)}>
              <Poster anime={anime} />
              <span>
                {anime.title}
                {anime.slug in p.follows && <small>Estoy viendo</small>}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Latest({ p }: { p: Proto }) {
  if (p.loading)
    return (
      <ol>
        {five.map((index) => (
          <li key={index} className={styles.latestItem}>
            <Skeleton width={72} height={44} />
            <Skeleton width={130} height={14} />
          </li>
        ))}
      </ol>
    );
  if (p.latest.length === 0)
    return (
      <p>Esta lista se llena con la primera Revisión de jkanime, que empieza en unos minutos.</p>
    );
  return (
    <ol>
      {p.latest.map(({ slug, episode }) => {
        const anime = findAnime(slug);
        return (
          anime && (
            <li key={slug + episode}>
              <button
                type="button"
                className={styles.latestItem}
                onClick={() => p.openAnime(anime)}
              >
                <span className={styles.latestThumb}>
                  <Poster anime={anime} />
                </span>
                <span className={styles.latestTitle}>{anime.title}</span>
                <strong>{pad(episode)}</strong>
              </button>
            </li>
          )
        );
      })}
    </ol>
  );
}

function Panel({ p, anime }: { p: Proto; anime: Anime }) {
  const last = lastEpisode(anime);
  const saved = p.follows[anime.slug];
  /** Inicio que se está eligiendo; `null` si no se está eligiendo. */
  const [picked, setPicked] = useState<number | null>(null);
  const picking = picked !== null;
  const count = picking ? countFrom(anime, picked) : 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && p.closeAnime();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className={styles.veil}>
      <button
        type="button"
        className={styles.outside}
        aria-label="Cerrar el detalle"
        onClick={p.closeAnime}
      />
      <section className={styles.panel} aria-label={anime.title}>
        {p.loading ? (
          <div className={styles.panelBody}>
            <Skeleton height={180} borderRadius={12} />
            <Skeleton width="70%" height={28} />
            <Skeleton height={14} />
            <Skeleton height={260} borderRadius={12} />
          </div>
        ) : p.broken && saved === undefined ? (
          <div className={styles.panelBody}>
            <JkanimeError retry={() => p.go({ scenario: "datos" })} />
          </div>
        ) : (
          <div className={styles.panelBody}>
            <div className={styles.panelHead}>
              <span className={styles.panelCover}>
                <Poster anime={anime} />
              </span>
              <div>
                <h2>{anime.title}</h2>
                <p>{anime.description}</p>
              </div>
            </div>
            {picking && (
              <p className={styles.ask}>¿Desde qué Episodio lo descargamos? Pulsa su casilla.</p>
            )}
            <EpisodeBlock
              anime={anime}
              start={picked ?? saved}
              onPick={picking ? setPicked : undefined}
            />
          </div>
        )}
        <footer className={styles.panelFoot}>
          {picking ? (
            <>
              <p role="status">
                {picked > last
                  ? `Solo nuevos: nada de lo publicado, empieza en el ${picked}`
                  : count === 1
                    ? `Descarga el ${picked} y los que salgan después`
                    : `Descarga ${count} ya publicados y los que salgan después`}
              </p>
              <div>
                <Button variant="quiet" onClick={() => setPicked(null)}>
                  Cancelar
                </Button>
                <Button
                  variant="outline"
                  aria-pressed={picked > last}
                  onClick={() => setPicked(picked > last ? last : last + 1)}
                >
                  {picked > last ? "Desde el último" : "Solo nuevos"}
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    p.follow(anime.slug, picked);
                    setPicked(null);
                  }}
                >
                  Seguir desde el {picked}
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button variant="quiet" onClick={p.closeAnime}>
                Cerrar
              </Button>
              {!p.loading &&
                (saved !== undefined ? (
                  <Button variant="secondary" onClick={() => p.unfollow(anime.slug)}>
                    Dejar de ver
                  </Button>
                ) : (
                  !p.broken && (
                    <Button variant="primary" onClick={() => setPicked(last)}>
                      Estoy viendo
                    </Button>
                  )
                ))}
            </>
          )}
        </footer>
      </section>
    </div>
  );
}
