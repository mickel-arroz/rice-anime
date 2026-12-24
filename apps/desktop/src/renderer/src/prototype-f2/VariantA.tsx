// PROTOTIPO. Variante A, "Barra lateral": una pantalla por sección, detalle a pantalla completa y diálogo.
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "../components/Button.tsx";
import { EmptyEpisodioGrid } from "../components/EpisodioGrid.tsx";
import { Notice } from "../components/Notice.tsx";
import { Skeleton } from "../components/Skeleton.tsx";
import { ThemeToggle } from "../components/ThemeToggle.tsx";
import { type Anime, countFrom, findAnime, lastEpisode } from "./data.ts";
import type { Proto, View } from "./proto.ts";
import { AccountCards, EpisodeBlock, JkanimeError, Poster } from "./shared.tsx";
import styles from "./VariantA.module.css";

const sections: { view: View; label: string }[] = [
  { view: "viendo", label: "Estoy viendo" },
  { view: "ultimos", label: "Últimos agregados" },
  { view: "buscar", label: "Buscar" },
  { view: "cuenta", label: "Cuenta y Dispositivo" },
];
const eight = Array.from({ length: 8 }, (_, index) => index);

export function VariantA({ p }: { p: Proto }) {
  return (
    <div className={styles.layout}>
      <nav className={styles.nav} aria-label="Secciones">
        <span className={styles.brand}>rice-anime</span>
        <div className={styles.links}>
          {sections.map(({ view, label }) => (
            <button
              type="button"
              key={view}
              aria-current={p.view === view ? "page" : undefined}
              onClick={() => p.go({ view, slug: null })}
            >
              {label}
              {view === "viendo" && !p.loading && <span>{p.watching.length}</span>}
            </button>
          ))}
        </div>
        <RevisionStatus p={p} />
        <ThemeToggle />
      </nav>
      <main className={styles.main} aria-busy={p.loading}>
        {p.revision.kind === "waiting" && (
          <div className={styles.verify}>
            <p>
              jkanime pide una verificación. Hasta que la pases, no podemos buscar Episodios nuevos.
            </p>
            <Button variant="primary" onClick={p.openVerification}>
              Pasar verificación
            </Button>
          </div>
        )}
        {p.anime ? <Detail key={p.anime.slug} p={p} anime={p.anime} /> : <Section p={p} />}
      </main>
    </div>
  );
}

function RevisionStatus({ p }: { p: Proto }) {
  const { kind, last, next, progress } = p.revision;
  return (
    <section className={styles.revision} aria-label="Revisión">
      <h2>
        {kind === "running"
          ? "Revisando jkanime"
          : kind === "waiting"
            ? "Revisión en espera"
            : "Revisión"}
      </h2>
      {kind === "running" && <progress value={progress} aria-label="Avance de la Revisión" />}
      <dl>
        <dt>Última</dt>
        <dd>{last}</dd>
        <dt>Próxima</dt>
        <dd>{next}</dd>
      </dl>
    </section>
  );
}

function Section({ p }: { p: Proto }) {
  if (p.view === "ultimos") return <Latest p={p} />;
  if (p.view === "buscar") return <Search p={p} />;
  if (p.view === "cuenta")
    return (
      <>
        <h1 className={styles.title}>Cuenta y Dispositivo</h1>
        <div className={styles.narrow}>
          <AccountCards />
        </div>
      </>
    );
  return <Watching p={p} />;
}

function Gallery({ children }: { children: React.ReactNode }) {
  return <ul className={styles.gallery}>{children}</ul>;
}

function GallerySkeleton() {
  return (
    <Gallery>
      {eight.map((index) => (
        <li key={index} className={styles.card}>
          <div className={styles.cover}>
            <Skeleton height="100%" borderRadius={0} />
          </div>
          <Skeleton width="80%" height={16} />
          <Skeleton width="50%" height={13} />
        </li>
      ))}
    </Gallery>
  );
}

function GalleryCard({
  anime,
  note,
  badge,
  p,
}: {
  anime: Anime;
  note?: string;
  badge?: string;
  p: Proto;
}) {
  return (
    <li>
      <button type="button" className={styles.card} onClick={() => p.openAnime(anime)}>
        <span className={styles.cover}>
          <Poster anime={anime} />
          {badge && <span className={styles.badge}>{badge}</span>}
        </span>
        <span className={styles.cardTitle}>{anime.title}</span>
        {note && <span className={styles.note}>{note}</span>}
      </button>
    </li>
  );
}

function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <section className={styles.empty}>
      <EmptyEpisodioGrid />
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
        {action}
      </div>
    </section>
  );
}

function Watching({ p }: { p: Proto }) {
  return (
    <>
      <h1 className={styles.title}>Estoy viendo</h1>
      {p.loading ? (
        <GallerySkeleton />
      ) : p.watching.length === 0 ? (
        <Empty
          title="Todavía no sigues ningún Anime"
          text="Busca uno y márcalo como “Estoy viendo”. La app te avisará de sus Episodios nuevos."
          action={
            <Button variant="primary" onClick={() => p.go({ view: "buscar" })}>
              Buscar un Anime
            </Button>
          }
        />
      ) : (
        <Gallery>
          {p.watching.map((anime) => (
            <GalleryCard
              key={anime.slug}
              p={p}
              anime={anime}
              badge={`Ep. ${lastEpisode(anime)}`}
              note={`Desde el Episodio ${p.follows[anime.slug]}`}
            />
          ))}
        </Gallery>
      )}
    </>
  );
}

function Latest({ p }: { p: Proto }) {
  return (
    <>
      <h1 className={styles.title}>Últimos agregados</h1>
      {p.loading ? (
        <GallerySkeleton />
      ) : p.latest.length === 0 ? (
        <Empty
          title="Aún no hay nada que mostrar"
          text="Esta lista se llena con la primera Revisión de jkanime, que empieza en unos minutos."
        />
      ) : (
        <Gallery>
          {p.latest.map(({ slug, episode }) => {
            const anime = findAnime(slug);
            return (
              anime && (
                <GalleryCard
                  key={slug + episode}
                  p={p}
                  anime={anime}
                  badge={`Ep. ${episode}`}
                  {...(slug in p.follows && { note: "Estoy viendo" })}
                />
              )
            );
          })}
        </Gallery>
      )}
    </>
  );
}

function Search({ p }: { p: Proto }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    p.go({ query: String(new FormData(event.currentTarget).get("q")) });
  };
  return (
    <>
      <h1 className={styles.title}>Buscar</h1>
      <form className={styles.search} onSubmit={submit}>
        <input
          name="q"
          type="search"
          aria-label="Nombre del Anime"
          placeholder="Nombre del Anime"
          defaultValue={p.query}
        />
        <Button variant="primary" type="submit">
          Buscar en jkanime
        </Button>
      </form>
      <SearchResults p={p} />
    </>
  );
}

function SearchResults({ p }: { p: Proto }) {
  if (p.broken) return <JkanimeError retry={() => p.go({ scenario: "datos" })} />;
  if (p.loading) return <GallerySkeleton />;
  if (!p.results) return null;
  if (p.revision.kind === "waiting")
    return <Notice waiting>La búsqueda sigue sola cuando pases la verificación.</Notice>;
  if (p.results.length === 0)
    return (
      <Notice>jkanime no tiene ningún Anime con “{p.query}”. Prueba con menos palabras.</Notice>
    );
  return (
    <Gallery>
      {p.results.map((anime) => (
        <GalleryCard
          key={anime.slug}
          p={p}
          anime={anime}
          {...(anime.slug in p.follows && { note: "Estoy viendo" })}
        />
      ))}
    </Gallery>
  );
}

function Detail({ p, anime }: { p: Proto; anime: Anime }) {
  const [asking, setAsking] = useState(false);
  const start = p.follows[anime.slug];
  const back = (
    <Button variant="secondary" style={{ alignSelf: "flex-start" }} onClick={p.closeAnime}>
      Volver
    </Button>
  );
  if (p.loading)
    return (
      <>
        {back}
        <div className={styles.detail}>
          <div className={styles.detailCover}>
            <Skeleton height="100%" borderRadius={0} />
          </div>
          <div className={styles.detailText}>
            <Skeleton width="70%" height={40} />
            <Skeleton height={14} />
            <Skeleton width="90%" height={14} />
            <Skeleton width={180} height={52} borderRadius={8} />
          </div>
        </div>
        <Skeleton height={220} borderRadius={12} />
      </>
    );
  if (p.broken && start === undefined)
    return (
      <>
        {back}
        <JkanimeError retry={() => p.go({ scenario: "datos" })} />
      </>
    );
  return (
    <>
      {back}
      <div className={styles.detail}>
        <div className={styles.detailCover}>
          <Poster anime={anime} />
        </div>
        <div className={styles.detailText}>
          <h1 className={styles.title}>{anime.title}</h1>
          <p>{anime.description}</p>
          {start === undefined ? (
            <Button variant="primary" onClick={() => setAsking(true)}>
              Estoy viendo
            </Button>
          ) : (
            <div className={styles.following}>
              <span>Lo sigues desde el Episodio {start}</span>
              <Button variant="secondary" onClick={() => p.unfollow(anime.slug)}>
                Dejar de ver
              </Button>
            </div>
          )}
        </div>
      </div>
      <EpisodeBlock anime={anime} start={start} />
      {asking && <StartDialog p={p} anime={anime} close={() => setAsking(false)} />}
    </>
  );
}

function StartDialog({ p, anime, close }: { p: Proto; anime: Anime; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const last = lastEpisode(anime);
  const [choice, setChoice] = useState<"last" | "new" | "other">("last");
  const [other, setOther] = useState("1");
  const number = Number(other);
  const valid = choice !== "other" || (Number.isInteger(number) && number >= 1 && number <= last);
  const start = choice === "last" ? last : choice === "new" ? last + 1 : number;

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="inicio" onClose={close}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) p.follow(anime.slug, start);
          if (valid) close();
        }}
      >
        <h2 id="inicio">¿Desde qué Episodio lo descargamos?</h2>
        <label>
          <input
            type="radio"
            name="start"
            checked={choice === "last"}
            onChange={() => setChoice("last")}
          />
          <span>
            Desde el último, el {last}
            <small>Descarga ese y los que salgan después</small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="start"
            checked={choice === "new"}
            onChange={() => setChoice("new")}
          />
          <span>
            Solo nuevos
            <small>Nada de lo ya publicado; empieza en el {last + 1}</small>
          </span>
        </label>
        <label>
          <input
            type="radio"
            name="start"
            checked={choice === "other"}
            onChange={() => setChoice("other")}
          />
          <span>
            Desde otro Episodio
            <small>
              {choice === "other" && valid
                ? `Descarga ${countFrom(anime, number)} ya publicados y los que salgan`
                : `Del 1 al ${last}`}
            </small>
          </span>
          <input
            type="number"
            min={1}
            max={last}
            value={other}
            aria-label="Número de Episodio"
            onFocus={() => setChoice("other")}
            onChange={(event) => setOther(event.target.value)}
          />
        </label>
        {!valid && <p role="alert">Escribe un número entero del 1 al {last}.</p>}
        <div className={styles.dialogActions}>
          <Button variant="quiet" onClick={close}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" disabled={!valid}>
            {valid ? `Seguir desde el ${start}` : "Seguir"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
