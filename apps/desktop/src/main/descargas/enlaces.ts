import type { Servidor } from "../jkanime/reader.ts";

/**
 * El orden global en que se prueban los Servidores de video, por el nombre que les da jkanime. Los
 * que no están van después, en el orden de la página. Es la única configuración que hay de esto.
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

/** Saca el Enlace directo de un Servidor de video. `null` si no lo da. Nunca pide una verificación. */
export type ResolveEnlace = (
  servidor: Servidor,
  signal: AbortSignal,
) => Promise<EnlaceDirecto | null>;

export interface FoundEnlace {
  servidor: Servidor;
  enlace: EnlaceDirecto;
}

interface EnlaceSearchOptions {
  resolve: ResolveEnlace;
  /** Si se sabe descargar. */
  canUse(enlace: EnlaceDirecto): boolean;
  signal: AbortSignal;
  /** Va a probar un Servidor: cuál, desde el 1, y de cuántos. */
  onTry(position: number, total: number): void;
}

export type EnlaceSearch = ReturnType<typeof searchEnlaces>;

/** Busca el Enlace directo de un Episodio entre sus Servidores de video. */
export function searchEnlaces(servidores: Servidor[], options: EnlaceSearchOptions) {
  const { resolve, canUse, signal, onTry } = options;
  const pending = sortServidores(servidores);
  const total = pending.length;
  return {
    /**
     * El mejor enlace de los Servidores que quedan, o `null` si ninguno da uno que se pueda usar.
     * Volver a pedirlo descarta el anterior, que no sirvió. Hoy el mejor es el primero que responde.
     */
    async best(): Promise<FoundEnlace | null> {
      for (let next = pending.shift(); next; next = pending.shift()) {
        onTry(total - pending.length, total);
        const enlace = await resolve(next, signal);
        if (enlace && canUse(enlace)) return { servidor: next, enlace };
      }
      return null;
    },
  };
}

/** Los Servidores en el orden global. */
function sortServidores(servidores: Servidor[]) {
  const rank = ({ name }: Servidor) => {
    const index = servidorOrder.indexOf(name);
    return index === -1 ? servidorOrder.length : index;
  };
  return servidores.toSorted((a, b) => rank(a) - rank(b));
}
