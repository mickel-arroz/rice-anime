// PROTOTIPO. "Mesa única": todo a la vista. El detalle entra en un panel y el inicio se elige en la cuadrícula.
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "../components/Button.tsx";
import { EmptyEpisodioGrid } from "../components/EpisodioGrid.tsx";
import { Notice } from "../components/Notice.tsx";
import { Skeleton } from "../components/Skeleton.tsx";
import { ThemeToggle } from "../components/ThemeToggle.tsx";
import styles from "./Desk.module.css";
import { type Anime, countFrom, findAnime, isSpecial, lastEpisode, pad } from "./data.ts";
import type { Proto } from "./proto.ts";
import { AccountMenu, EpisodeBlock, LiveProblemNotice, Poster } from "./shared.tsx";

const five = Array.from({ length: 5 }, (_, index) => index);

export function Desk({ p }: { p: Proto }) {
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
        <span className={styles.connection}>
          <span className={p.offline ? styles.offline : styles.connected} aria-hidden="true" />
          {p.offline ? "Sin conexión" : "Conectado"}
        </span>
        <ThemeToggle />
        <AccountMenu />
      </header>
      <StatusStrip p={p} />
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

/**
 * La franja bajo la cabecera: el único sitio con el estado general. Muestra un aviso a la vez, el
 * más urgente: sin API, verificación, fallo de jkanime, Revisión en curso y, si no hay nada, la próxima.
 */
function StatusStrip({ p }: { p: Proto }) {
  const { strip, last } = p.info;
  return (
    <div className={`${styles.strip} ${styles[strip.tone]}`}>
      <span className={styles.mark} aria-hidden="true" />
      <p role="status">
        <strong>{strip.title}</strong>
        {strip.detail && <span>{strip.detail}</span>}
      </p>
      {strip.button && (
        <button type="button" onClick={p.openVerification}>
          Pasar verificación
        </button>
      )}
      <span className={styles.last}>
        {last ? `Última Revisión: ${last}` : "Sin Revisiones todavía"}
      </span>
    </div>
  );
}

/** Las últimas casillas de un Anime seguido, con la próxima por salir al final. */
function Strip({ anime, start }: { anime: Anime; start: number }) {
  const shown = anime.episodes.slice(-9);
  return (
    <span className={styles.cells} aria-hidden="true">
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
          <EmptyEpisodioGrid />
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
  return (
    <>
      <div className={styles.resultsHead}>
        <h1 className={styles.title}>Resultados de “{p.query}”</h1>
        <Button variant="secondary" onClick={() => p.go({ query: "" })}>
          Volver a Estoy viendo
        </Button>
      </div>
      {p.info.live ? (
        <LiveProblemNotice p={p} problem={p.info.live} />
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
        ) : p.info.live && saved === undefined ? (
          <div className={styles.panelBody}>
            <LiveProblemNotice p={p} problem={p.info.live} />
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
            {p.info.live && (
              <Notice>
                Ves los Episodios guardados. No pudimos comprobar si hay más en jkanime.
              </Notice>
            )}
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
              {p.offline && (
                <p>Para seguir o dejar de ver un Anime hace falta conexión con la API.</p>
              )}
              <Button variant="quiet" onClick={p.closeAnime}>
                Cerrar
              </Button>
              {!p.loading &&
                (saved !== undefined ? (
                  <Button
                    variant="secondary"
                    disabled={p.offline}
                    onClick={() => p.unfollow(anime.slug)}
                  >
                    Dejar de ver
                  </Button>
                ) : (
                  !p.info.live && (
                    <Button variant="primary" disabled={p.offline} onClick={() => setPicked(last)}>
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
