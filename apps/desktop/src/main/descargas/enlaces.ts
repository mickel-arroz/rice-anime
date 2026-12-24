import type { EpisodioDescarga, Resolution } from "../../shared/descargas.ts";
import type { Servidor } from "../jkanime/reader.ts";
import type { Measure } from "./calidad.ts";
import { pixels } from "./lista-hls.ts";

/**
 * El orden global de los Servidores de video, por el nombre que les da jkanime. Los que no están van
 * después, en el orden de la página. Es la única configuración que hay de esto. Entre estos y los propios
 * de jkanime se baja el de más resolución, y el orden solo desempata; los demás casi nunca dan un
 * enlace, y se prueban si ninguno de aquellos sirve.
 */
const servidorOrder = ["Mp4upload", "VOE", "Streamwish"];

/** El video de un Episodio, fuera del reproductor. No se guarda ni se registra: caduca, y puede llevar tokens. */
export interface EnlaceDirecto {
  url: string;
  /** Un archivo entero, o una lista HLS. */
  kind: "file" | "hls";
  /** Las cabeceras con las que lo pidió el reproductor: algunos Servidores las exigen. */
  headers: Record<string, string>;
}

/** La ventana del reproductor se perdió; por ejemplo, porque la app se cierra. No es culpa del Servidor. */
export class PlayerLostError extends Error {
  override name = "PlayerLostError";
}

export type EpisodioPage = Pick<EpisodioDescarga, "slug" | "number">;

/**
 * Saca los Enlaces directos de unos Servidores de video de un Episodio, a la vez: una promesa por cada
 * uno, en su orden, con `null` si no lo da. Nunca pide una verificación.
 */
export type ResolveEnlaces = (
  episodio: EpisodioPage,
  servidores: Servidor[],
  signal: AbortSignal,
) => Promise<EnlaceDirecto | null>[];

export interface FoundEnlace {
  servidor: Servidor;
  enlace: EnlaceDirecto;
  /** `null` si no se pudo medir. */
  resolution: Resolution | null;
}

interface EnlaceSearchOptions {
  resolve(servidores: Servidor[], signal: AbortSignal): Promise<EnlaceDirecto | null>[];
  measure: Measure;
  /** Si se sabe descargar. */
  canUse(enlace: EnlaceDirecto): boolean;
  signal: AbortSignal;
  /** Va por ese Servidor, desde el 1, de todos los que hay. */
  onTry(position: number, total: number): void;
  /** El Servidor de una Descarga a medias: se prueba antes que nada, sin compararlo con los demás. */
  resumeWith?: string;
}

export type EnlaceSearch = ReturnType<typeof searchEnlaces>;

/** Busca el Enlace directo de un Episodio entre sus Servidores de video. */
export function searchEnlaces(servidores: Servidor[], options: EnlaceSearchOptions) {
  const { resolve, measure, canUse, signal, onTry, resumeWith } = options;
  const total = servidores.length;
  let tried = 0;

  /** Los enlaces de esos Servidores, del de más resolución al de menos. */
  async function compare(group: Servidor[]): Promise<FoundEnlace[]> {
    const stop = new AbortController();
    const stopped = AbortSignal.any([signal, stop.signal]);
    onTry(tried + 1, total);
    try {
      const links = resolve(group, stopped);
      const found = await Promise.all(
        group.map(async (servidor, index) => {
          const enlace = (await links[index]) ?? null;
          const isUsable = enlace !== null && canUse(enlace);
          const resolution = isUsable ? await measure(enlace, stopped) : null;
          tried++;
          if (tried < total) onTry(tried + 1, total);
          return isUsable ? { servidor, enlace, resolution } : null;
        }),
      );
      // Sin medidas valen 0. A igual resolución, `toSorted` conserva el orden global.
      return found
        .filter((one) => one !== null)
        .toSorted((a, b) => pixels(b.resolution) - pixels(a.resolution));
    } finally {
      // Si uno falla, los demás no siguen abiertos.
      stop.abort();
    }
  }

  const groups = groupServidores(servidores, resumeWith);
  let ranked: FoundEnlace[] = [];
  return {
    /**
     * El mejor enlace de los Servidores que quedan, o `null` si ninguno da uno que se pueda usar.
     * Volver a pedirlo descarta el anterior, que no sirvió.
     */
    async best(): Promise<FoundEnlace | null> {
      while (ranked.length === 0) {
        const group = groups.shift();
        if (!group) return null;
        ranked = await compare(group);
      }
      return ranked.shift() ?? null;
    },
  };
}

/** Los Servidores en el orden global, agrupados: los de un grupo se comparan entre sí. */
function groupServidores(servidores: Servidor[], resumeWith: string | undefined) {
  const rank = ({ name }: Servidor) => {
    const index = servidorOrder.indexOf(name);
    return index === -1 ? servidorOrder.length : index;
  };
  const sorted = servidores.toSorted((a, b) => rank(a) - rank(b));
  const resumed = sorted.find(({ name }) => name === resumeWith);
  const others = sorted.filter((servidor) => servidor !== resumed);
  const isCompared = ({ name, tab }: Servidor) => tab !== null || servidorOrder.includes(name);
  return [
    resumed ? [resumed] : [],
    others.filter(isCompared),
    ...others.filter((servidor) => !isCompared(servidor)).map((servidor) => [servidor]),
  ].filter((group) => group.length > 0);
}
