import type { CarpetaProblem } from "./ajustes.ts";
import type { EpisodioDescarga, FalloReason } from "./descargas.ts";

/** Lo que se dice igual en la ventana y en las notificaciones del sistema. */

/** El nombre corto del sistema: "Windows" si es "Windows 11". */
export const systemName = (os: string) => os.split(" ")[0] ?? os;

/** "Faro de Sal, Episodio 11". */
export const episodioName = ({ title, number }: Pick<EpisodioDescarga, "title" | "number">) =>
  `${title}, Episodio ${number}`;

/** Por qué falló una Descarga, en una frase y sin el punto. */
export function falloTitle(reason: FalloReason, system: string) {
  switch (reason) {
    case "no-link":
      return "Ningún Servidor de video dio un enlace";
    case "network":
      return "Se cortó la conexión";
    case "jkanime-unresponsive":
      return "jkanime no respondió";
    case "jkanime-changed":
      return "jkanime cambió su página y la app no puede leerla";
    case "jkanime-verification":
      return "jkanime pidió otra vez la verificación";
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

/** "No queda espacio en D:". Fuera de Windows las carpetas no dicen de qué disco son. */
export function noSpaceTitle(path: string) {
  const drive = /^[a-z]:/i.exec(path)?.[0];
  return `No queda espacio en ${drive ?? "el disco"}`;
}

export const noFolderTitle = (problem: CarpetaProblem) =>
  problem === "missing" ? "No encontramos la Carpeta raíz" : "No podemos usar la Carpeta raíz";

/** Qué le pasa a la Carpeta raíz. `path` es `null` si no hay ninguna elegida. */
export function folderProblemText(path: string | null, problem: CarpetaProblem) {
  if (path === null) return "No has elegido ninguna";
  return `${path} ${problem === "missing" ? "no está" : "no deja escribir"}`;
}

export const externalDiskHint = "Si es un disco externo, conéctalo";
