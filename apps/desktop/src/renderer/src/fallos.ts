import { type FichaRef, sitioReasons, windowsPathLimit } from "@rice-anime/shared";
import { type AvisoNames, falloTitle } from "../../shared/avisos-descargas.ts";
import type { Fallida } from "../../shared/descargas.ts";
import type { RevisionState } from "../../shared/revision.ts";
import { durationText } from "./dates.ts";
import { savedPercent } from "./descarga-en-curso.ts";

export interface FalloInfo {
  title: string;
  text: string;
  /** `null` si nada de lo que haga el Usuario lo arregla. */
  action: "retry" | "change-folder" | null;
}

/** Por qué falló una Descarga y qué se puede hacer, con las mismas palabras en todas partes. */
export function falloInfo(
  { fallo, attempts }: Pick<Fallida, "fallo" | "attempts">,
  names: AvisoNames,
): FalloInfo {
  const { reason, servidores, path } = fallo;
  const { system, sitio } = names;
  const title = falloTitle(reason, names);
  const retry = (text: string): FalloInfo => ({ title, text, action: "retry" });
  switch (reason) {
    case "no-link":
      return retry(
        servidores
          ? `Probamos ${servidores === 1 ? "el único" : `los ${servidores}`} que tiene ${sitio} para este Episodio.`
          : `${sitio} todavía no tiene ninguno para este Episodio.`,
      );
    case "dubbed-only":
      return retry(`${sitio} lo tiene doblado. La app solo baja la versión subtitulada.`);
    case "network": {
      const percent = savedPercent(fallo.saved);
      const next = percent === null ? "" : ` La próxima vez sigue desde el ${percent} %.`;
      return retry(`Pasó en los ${attempts} intentos.${next}`);
    }
    case sitioReasons.unresponsive:
      return retry("El sitio puede estar caído.");
    case sitioReasons.verification:
      return retry(
        "Sin ella no pudimos abrir sus reproductores, y los demás Servidores de video no dieron un enlace.",
      );
    case "incomplete":
      return retry("Pesa menos de lo que anunció el Servidor de video.");
    case "not-writable":
      return retry(`Revisa los permisos de ${path}.`);
    case "foreign-file":
      return retry(
        `Es ${path} y no lo vamos a sobrescribir. Muévelo o cámbiale el nombre, y reintenta.`,
      );
    case "path-too-long": {
      const limit = system === "Windows" ? `Pasa de ${windowsPathLimit} caracteres. ` : "";
      const text = `${limit}Elige una Carpeta raíz más corta.`;
      return { title, text, action: "change-folder" };
    }
    case sitioReasons.changed: {
      const text = "Reintentar no lo arregla: hace falta una versión nueva de rice-anime.";
      return { title, text, action: null };
    }
    case "unknown":
      return retry("No sabemos por qué.");
  }
}

/**
 * Cuándo se intentan otra vez unas fallidas. No se promete lo que solo vuelve si el Usuario lo pide: lo
 * que estorba un archivo ajeno, y lo que pidió de un Anime que no sigue.
 */
export function nextTryText(
  fallidas: (FichaRef & { last: Fallida })[],
  isFollowed: (ficha: FichaRef) => boolean,
  revision: Pick<RevisionState, "nextAt"> | null,
  now: Date,
) {
  const isBlocked = ({ last }: { last: Fallida }) => last.fallo.reason === "foreign-file";
  const blocked = fallidas.filter(isBlocked);
  const notFollowed = fallidas.filter((one) => !isBlocked(one) && !isFollowed(one));
  if (blocked.length === fallidas.length) {
    return "Se intentan otra vez cuando muevas el archivo y pulses su botón.";
  }
  if (blocked.length + notFollowed.length === fallidas.length) {
    return "Se intentan otra vez cuando pulses su botón.";
  }
  const left = revision?.nextAt ? Date.parse(revision.nextAt) - now.getTime() : 0;
  const when = !revision ? "" : left > 0 ? `, en ${durationText(left)}` : ", que ya toca";
  const except = () => {
    if (notFollowed.length === 0) {
      return blocked.length > 0
        ? ", salvo las de un archivo que no creó la app: esas esperan a que lo muevas"
        : "";
    }
    const which = blocked.length > 0 ? "un archivo que no creó la app o de " : "";
    return `, salvo las de ${which}Animes que no sigues: esas esperan a que pulses su botón`;
  };
  return `Se intentan otra vez después de la próxima Revisión${when}${except()}.`;
}
