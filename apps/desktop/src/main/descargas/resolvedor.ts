import type { EpisodioRef } from "../../shared/descargas.ts";
import type { Servidor } from "../jkanime/reader.ts";
import { type EnlaceDirecto, type ResolveEnlaces, VerificationNeededError } from "./enlaces.ts";
import { TransientEnlaceError } from "./servidor-http.ts";
import type { AskYtDlp } from "./yt-dlp.ts";

/** Ventanas ocultas abiertas a la vez: cada una es un reproductor con sus anuncios. */
const maxWindows = 3;

/** Lo que se sacó de un reproductor. */
export interface Watched {
  enlace: EnlaceDirecto | null;
  /**
   * La página cargó y nada en ella pide una persona: aunque no diera el enlace, se le puede preguntar a
   * yt-dlp.
   */
  isClear: boolean;
}

/**
 * Los reproductores, en ventanas ocultas. Sus promesas fallan si se cancela o, con
 * `TransientEnlaceError`, si no contestan a tiempo o se pierde la ventana.
 */
export interface Players {
  /** El de otro sitio, en una ventana suya. */
  watch(playerUrl: string, signal: AbortSignal): Promise<Watched>;
  /**
   * Abre la página de un Episodio, donde están los reproductores de jkanime, y la cierra cuando `use`
   * termina. Falla con `VerificationNeededError` si jkanime pide la Verificación anti-bots, y con
   * `TransientEnlaceError` si no responde.
   */
  withEpisodio(
    episodio: EpisodioRef,
    signal: AbortSignal,
    use: (watchTab: (tab: string) => Promise<EnlaceDirecto | null>) => Promise<void>,
  ): Promise<void>;
}

interface ResolvedorOptions {
  players: Players;
  /** `null` si no está preparado. */
  askYtDlp: AskYtDlp | null;
}

/** Saca Enlaces directos de varios Servidores de video a la vez, sin abrir demasiadas ventanas. */
export function createResolvedor({ players, askYtDlp }: ResolvedorOptions): ResolveEnlaces {
  const inWindow = createLimit(maxWindows);

  async function resolveExternal({ playerUrl }: Servidor, signal: AbortSignal) {
    const { enlace, isClear } = await inWindow(() => {
      signal.throwIfAborted();
      return players.watch(playerUrl, signal);
    });
    if (enlace || !isClear) return enlace;
    const found = await askYtDlp?.(playerUrl, signal);
    if (found) return found;
    throw new TransientEnlaceError("El reproductor no dio ningún video", { isSilent: true });
  }

  return (episodio, servidores, signal) => {
    const own: { tab: string; result: PromiseWithResolvers<EnlaceDirecto | null> }[] = [];
    const results = servidores.map(({ tab }) => {
      if (tab === null) return null;
      const result = Promise.withResolvers<EnlaceDirecto | null>();
      own.push({ tab, result });
      return result.promise;
    });

    // Los propios, de uno en uno: jkanime solo los deja ver en la página del Episodio.
    if (own.length > 0) {
      inWindow(() => {
        signal.throwIfAborted();
        return players.withEpisodio(episodio, signal, async (watchTab) => {
          for (const { tab, result } of own) {
            try {
              result.resolve(await watchTab(tab));
            } catch (error) {
              const isOnlyThis =
                error instanceof TransientEnlaceError || error instanceof VerificationNeededError;
              if (!isOnlyThis) throw error;
              result.reject(error);
            }
          }
        });
      }).then(
        () => {},
        // Los que no llegaron a probarse. A los demás ya no les cambia nada.
        (error) => {
          for (const { result } of own) result.reject(error);
        },
      );
    }
    return servidores.map((servidor, index) => results[index] ?? resolveExternal(servidor, signal));
  };
}

/** Deja hacer unas pocas cosas a la vez. Las demás esperan su turno. */
function createLimit(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(action: () => Promise<T>): Promise<T> => {
    if (active === max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await action();
    } finally {
      // Le pasa el turno a la siguiente, o lo deja libre.
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
