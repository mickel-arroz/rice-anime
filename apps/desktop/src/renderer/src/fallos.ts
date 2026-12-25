import {
  type FichaRef,
  type SitioId,
  sitioOf,
  sitioReasons,
  windowsPathLimit,
} from "@rice-anime/shared";
import { falloTitle, sitioDelFallo } from "../../shared/avisos-descargas.ts";
import type { Fallida, SitioMirado } from "../../shared/descargas.ts";
import type { RevisionState } from "../../shared/revision.ts";
import { durationText } from "./dates.ts";
import { savedPercent } from "./descarga-en-curso.ts";

export interface FalloInfo {
  title: string;
  text: string;
  /** `null` si nada de lo que haga el Usuario lo arregla. */
  action: "retry" | "change-folder" | null;
}

/**
 * Por qué falló una Descarga y qué se puede hacer, con las mismas palabras en todas partes. `system` es el
 * nombre del sistema: "Windows".
 */
export function falloInfo(
  { fallo, attempts }: Pick<Fallida, "fallo" | "attempts">,
  system: string,
): FalloInfo {
  const { reason, sitios, path } = fallo;
  const title = falloTitle(fallo, system);
  const retry = (text: string): FalloInfo => ({ title, text, action: "retry" });
  switch (reason) {
    case "no-link":
      return retry(noLinkText(sitios));
    case "dubbed-only":
      return retry(`${dubbedText(sitios)}La app solo baja la versión subtitulada.`);
    case "network": {
      const percent = savedPercent(fallo.saved);
      const next = percent === null ? "" : ` La próxima vez sigue desde el ${percent} %.`;
      return retry(`Pasó en los ${attempts} intentos.${next}`);
    }
    case sitioReasons.unresponsive:
      return retry(unresponsiveText(sitios, sitioDelFallo(fallo)));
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

const names = (sitios: SitioMirado[]) =>
  new Intl.ListFormat("es").format(sitios.map(({ sitio }) => sitioOf(sitio).name));

/** Cuántos Servidores de video se probaron en cada Sitio. */
function noLinkText(sitios: SitioMirado[]) {
  const [con, sin] = partition(sitios, ({ servidores }) => servidores > 0);
  const [first, second] = con;
  if (!first) {
    if (sitios.length === 0) return "Probamos todos los que había para este Episodio.";
    const verb = sitios.length === 1 ? "tiene" : "tienen";
    return `${names(sitios)} todavía no ${verb} ninguno para este Episodio.`;
  }
  const { servidores } = first;
  if (second) {
    const [a, b] = [first, second].map((one) => `${one.servidores} en ${names([one])}`);
    return `Probamos ${a} y ${b}.`;
  }
  const which = servidores === 1 ? "el único" : `los ${servidores}`;
  const missing = sin.filter(({ found }) => found === "missing");
  const rest = missing.length > 0 ? ` ${names(missing)} no lo tiene.` : "";
  return `Probamos ${which} que tiene ${names([first])} para este Episodio.${rest}`;
}

/** Dónde está doblado, y si en el otro no está. */
function dubbedText(sitios: SitioMirado[]) {
  const dubbed = sitios.filter(({ found }) => found === "dubbed-only");
  if (dubbed.length === 0) return "";
  if (dubbed.length > 1) return `${names(dubbed)} lo tienen doblado. `;
  const missing = sitios.filter(({ found }) => found === "missing");
  const rest = missing.length > 0 ? ` y ${names(missing)} no lo tiene` : "";
  return `${names(dubbed)} lo tiene doblado${rest}. `;
}

const whyNotIn: Record<SitioMirado["found"], string> = {
  missing: "no tiene este Episodio",
  "dubbed-only": "solo tiene este Episodio doblado",
  servidores: "no dio un enlace",
  verification: "pidió otra vez la verificación",
  changed: "cambió su página",
  unresponsive: "tampoco respondió",
};
/** Qué pasó en el otro Sitio, si se miró. */
function unresponsiveText(sitios: SitioMirado[], sitio: SitioId | null) {
  const other = sitios.find((one) => one.sitio !== sitio);
  if (!sitio || !other) return "El Sitio puede estar caído.";
  return `${names([other])} ${whyNotIn[other.found]}, y ${sitioOf(sitio).name} puede estar caído.`;
}

function partition<T>(all: T[], isFirst: (one: T) => boolean): [T[], T[]] {
  return [all.filter(isFirst), all.filter((one) => !isFirst(one))];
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
