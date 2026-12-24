// PROTOTIPO. Piezas comunes a las tres variantes: imágenes, cuadrícula de Episodios y avisos.
import { useState } from "react";
import icon from "../../public/favicon.svg?inline";
import { AccountCard } from "../components/AccountCard.tsx";
import { Button } from "../components/Button.tsx";
import { DispositivoCard } from "../components/DispositivoCard.tsx";
import { type Anime, isSpecial, lastEpisode, pad } from "./data.ts";
import { type LiveProblem, liveProblems } from "./notices.ts";
import type { Proto } from "./proto.ts";
import styles from "./shared.module.css";

const inks = [
  ["#f2b84b", "#c8452f", "#2b1a3a"],
  ["#7cc6b8", "#22577a", "#f5e6c8"],
  ["#e98a9c", "#5b2a6e", "#ffd9a0"],
  ["#a7c957", "#386641", "#f2e8cf"],
  ["#8fb8ed", "#1d3461", "#f76c5e"],
  ["#f4a259", "#5b8e7d", "#26323f"],
] as const;

function hash(text: string) {
  let value = 7;
  for (const letter of text) value = (value * 31 + letter.charCodeAt(0)) >>> 0;
  return value;
}

/** Portada de mentira, distinta para cada Anime. Aguanta recorte vertical y horizontal. */
export function Poster({ anime }: { anime: Anime }) {
  const seed = hash(anime.slug);
  const [sky, land, sun] = inks[seed % inks.length] ?? inks[0];
  const x = 60 + (seed % 80);
  const y = 100 + ((seed >> 4) % 50);
  const tilt = ((seed >> 7) % 50) - 25;
  return (
    <svg
      className={styles.poster}
      viewBox="0 0 200 300"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="200" height="300" fill={sky} />
      <circle cx={x} cy={y} r={38 + (seed % 20)} fill={sun} />
      <path
        d={`M0 ${185 + tilt} L70 ${140 - tilt} L125 ${190 + tilt} L200 ${150 - tilt} V300 H0Z`}
        fill={land}
      />
      <path
        d={`M0 ${235 - tilt} Q100 ${190 + tilt} 200 ${240 - tilt} V300 H0Z`}
        fill={land}
        style={{ filter: "brightness(.7)" }}
      />
    </svg>
  );
}

interface EpisodeBlockProps {
  anime: Anime;
  /** Episodio de inicio del Seguimiento, o el que se está eligiendo. */
  start?: number | undefined;
  /** Si está, las casillas se pulsan para elegir el inicio. */
  onPick?: ((episode: number) => void) | undefined;
}

const blockSize = 100;

/** Todos los Episodios de un Anime. Cada casilla es uno; con más de 100 se ven por tramos. */
export function EpisodeBlock({ anime, start, onPick }: EpisodeBlockProps) {
  const last = lastEpisode(anime);
  const blocks = Math.ceil(last / blockSize);
  const [block, setBlock] = useState(blocks - 1);
  const shown = anime.episodes.filter((n) => Math.floor((Math.floor(n) - 1) / blockSize) === block);

  return (
    <div className={styles.block}>
      <div className={styles.blockHead}>
        <span>
          {last === 1 ? "1 Episodio" : `${last} Episodios`}, el último detectado {anime.detected}
        </span>
        {blocks > 1 && (
          <select
            aria-label="Tramo de Episodios"
            value={block}
            onChange={(event) => setBlock(Number(event.target.value))}
          >
            {Array.from({ length: blocks }, (_, index) => {
              const from = index * blockSize + 1;
              return (
                <option key={from} value={index}>
                  {from} a {Math.min(last, from + blockSize - 1)}
                </option>
              );
            })}
          </select>
        )}
      </div>
      <div className={styles.cells}>
        {shown.map((episode) => {
          const classes = [
            styles.cell,
            isSpecial(episode) && styles.special,
            start !== undefined && episode >= start && styles.included,
            episode === start && styles.start,
          ].filter(Boolean);
          const label = `Episodio ${episode}${isSpecial(episode) ? ", especial" : ""}`;
          return onPick ? (
            <button
              type="button"
              key={episode}
              className={classes.join(" ")}
              disabled={isSpecial(episode)}
              aria-label={label}
              aria-pressed={episode === start}
              onClick={() => onPick(episode)}
            >
              {pad(episode)}
            </button>
          ) : (
            <span key={episode} className={classes.join(" ")} title={label}>
              {pad(episode)}
            </span>
          );
        })}
      </div>
      <div className={styles.legend}>
        {start !== undefined && (
          <>
            <span>
              <i className={`${styles.cell} ${styles.start}`} />
              Episodio de inicio
            </span>
            <span>
              <i className={`${styles.cell} ${styles.included}`} />
              Se descargará
            </span>
          </>
        )}
        {anime.episodes.some(isSpecial) && (
          <span>
            <i className={`${styles.cell} ${styles.special}`} />
            Episodio especial
          </span>
        )}
      </div>
    </div>
  );
}

/** Ocupa el lugar de lo que no se pudo leer en vivo de jkanime: resultados o detalle. */
export function LiveProblemNotice({ p, problem }: { p: Proto; problem: LiveProblem }) {
  const { title, text, button } = liveProblems[problem];
  return (
    <section
      className={`${styles.error} ${problem === "verification" ? styles.needsAction : ""}`}
      role="alert"
    >
      <h2>{title}</h2>
      <p>{text}</p>
      {button && (
        <Button
          variant={problem === "verification" ? "primary" : "outline"}
          onClick={problem === "verification" ? p.openVerification : p.retry}
        >
          {button}
        </Button>
      )}
    </section>
  );
}

/** Representa el escritorio con la app minimizada y la única notificación del sistema de F2. */
export function MinimizedDesktop({ p }: { p: Proto }) {
  return (
    <div className={styles.desktop}>
      <p>Prototipo: la app está minimizada. Pulsa la notificación para abrir la verificación.</p>
      <button type="button" className={styles.toast} onClick={p.openVerification}>
        <img src={icon} alt="" width="40" height="40" />
        <span>
          <small>rice-anime</small>
          <strong>Hay que pasar la verificación de jkanime</strong>
          Pulsa para abrirla. Después seguimos solos.
        </span>
      </button>
    </div>
  );
}

const usuario = { id: "u", name: "Ana Pérez", email: "ana@example.com", photoUrl: null };
const dispositivo = {
  id: "d",
  name: "PC del estudio",
  os: "Windows 11",
  linkedAt: new Date().toISOString(),
  lastSeenAt: new Date().toISOString(),
};

/** Las dos tarjetas del Inicio de F1, que en F2 dejan de ocupar la columna lateral. */
export function AccountCards() {
  return (
    <div className={styles.account}>
      <AccountCard usuario={usuario} />
      <DispositivoCard dispositivo={dispositivo} />
    </div>
  );
}

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.accountWrap}>
      <button
        type="button"
        className={styles.accountButton}
        aria-label="Tu cuenta y este Dispositivo"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        AP
      </button>
      {open && (
        <div className={styles.popover}>
          <AccountCards />
        </div>
      )}
    </div>
  );
}

/** Representa la ventana aparte de Electron que muestra jkanime. */
export function VerificationWindow({ p }: { p: Proto }) {
  if (!p.verifying) return null;
  return (
    <div className={styles.veil}>
      <div className={styles.window} role="dialog" aria-label="Verificación de jkanime">
        <div className={styles.windowBar}>
          <span>jkanime: resuelve la verificación para continuar</span>
          <button type="button" aria-label="Cerrar" onClick={p.closeVerification}>
            ×
          </button>
        </div>
        <div className={styles.windowBody}>
          <p>
            Aquí se verá la página real de jkanime con su verificación. Es una ventana aparte, que
            se cierra sola al resolverla.
          </p>
          <button type="button" onClick={p.solveVerification}>
            Prototipo: simular resuelta
          </button>
        </div>
      </div>
    </div>
  );
}
