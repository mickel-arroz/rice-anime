import {
  type FichaRef,
  mib,
  minFreeBytes,
  type SitioId,
  sitioOf,
  sitioReasons,
} from "@rice-anime/shared";
import type { CarpetaProblem } from "./ajustes.ts";
import type { DescargasState, EpisodioDescarga, Fallo, WaitCause } from "./descargas.ts";
import { sizeText } from "./sizes.ts";

/** Lo que se dice igual en la ventana y en las notificaciones del sistema. */

/** El nombre corto del sistema: "Windows" si es "Windows 11". */
export const systemName = (os: string) => os.split(" ")[0] ?? os;

/** "Faro de Sal, Episodio 11". */
export const episodioName = ({ title, number }: Pick<EpisodioDescarga, "title" | "number">) =>
  `${title}, Episodio ${number}`;

/** De qué se habla en los avisos. */
export interface AvisoContext {
  /** El nombre del sistema: "Windows". */
  system: string;
  /** La Ficha del Episodio. */
  ficha: FichaRef;
}

/** Con qué se encontró la Descarga en el Sitio que tiene la culpa. */
const foundBy = {
  [sitioReasons.unresponsive]: "unresponsive",
  [sitioReasons.changed]: "changed",
  [sitioReasons.verification]: "verification",
} as const;

/** El Sitio por el que falló. `null` si no es culpa de ninguno en concreto. */
export function sitioDelFallo({ reason, sitios }: Fallo, ficha: FichaRef): SitioId | null {
  if (!(reason in foundBy)) return null;
  const found = foundBy[reason as keyof typeof foundBy];
  // Sin saber qué dio cada uno, solo se miraba el de su Ficha.
  return sitios.findLast((one) => one.found === found)?.sitio ?? ficha.sitio;
}

/** Por qué falló una Descarga, en una frase y sin el punto. */
export function falloTitle(fallo: Fallo, { system, ficha }: AvisoContext) {
  const { reason } = fallo;
  const sitio = sitioOf(sitioDelFallo(fallo, ficha) ?? ficha.sitio).name;
  switch (reason) {
    case "no-link":
      return "Ningún Servidor de video dio un enlace";
    case "dubbed-only":
      return "Solo está doblado";
    case "network":
      return "Se cortó la conexión";
    case sitioReasons.unresponsive:
      return `${sitio} no respondió`;
    case sitioReasons.changed:
      return `${sitio} cambió su página y la app no puede leerla`;
    case sitioReasons.verification:
      return `${sitio} pidió otra vez la verificación`;
    case "incomplete":
      return "El archivo llegó incompleto";
    case "not-writable":
      return `${system} no dejó escribir en la carpeta`;
    case "foreign-file":
      return "Ya hay un archivo que no creó la app";
    case "path-too-long":
      return `La ruta es demasiado larga para ${system}`;
    case "unknown":
      return "Algo salió mal al descargarlo";
  }
}

/**
 * Cuántos Episodios esperan la verificación de ese Sitio, y si lo demás sigue. `null` si no la espera
 * ninguno.
 */
export function esperanVerificacionText(
  { current, cola, apartados }: Pick<DescargasState, "current" | "cola" | "apartados">,
  sitio: SitioId,
) {
  const count = apartados.filter(
    ({ cause }) => cause.name === "verification" && cause.sitio === sitio,
  ).length;
  if (count === 0) return null;
  const waiting = count === 1 ? "1 Episodio la espera." : `${count} Episodios la esperan.`;
  const isGoing = current ? current.stage.name !== "waiting" : (cola?.length ?? 0) > 0;
  return isGoing ? `${waiting} Lo demás sigue bajando.` : waiting;
}

type NoSpace = Extract<WaitCause, { name: "no-space" }>;

/** "Queda poco espacio en D:". Fuera de Windows las carpetas no dicen de qué disco son. */
export function noSpaceTitle({ path, rule }: NoSpace) {
  const drive = /^[a-z]:/i.exec(path)?.[0];
  return `${rule === "minimum" ? "Queda poco" : "No queda"} espacio en ${drive ?? "el disco"}`;
}

/** Cuánto hay que liberar, y para qué. En una frase y sin el punto. */
export function missingSpaceText({ rule, missingBytes }: NoSpace) {
  if (missingBytes === null) return "No cabe este Episodio";
  // Menos se leería "0 MB".
  const missing = `Faltan ${sizeText(Math.max(missingBytes, 0.1 * mib))}`;
  return rule === "minimum"
    ? `${missing} para llegar a ${sizeText(minFreeBytes)} libres`
    : `${missing} para este Episodio`;
}

export const noFolderTitle = (problem: CarpetaProblem) =>
  problem === "missing" ? "No encontramos la Carpeta raíz" : "No podemos usar la Carpeta raíz";

/** Qué le pasa a la Carpeta raíz. `path` es `null` si no hay ninguna elegida. */
export function folderProblemText(path: string | null, problem: CarpetaProblem) {
  if (path === null) return "No has elegido ninguna";
  return `${path} ${problem === "missing" ? "no está" : "no deja escribir"}`;
}

export const externalDiskHint = "Si es un disco externo, conéctalo";
