import { falloTitle } from "../../shared/avisos-descargas.ts";
import type { DescargaFallida } from "../../shared/descargas.ts";
import { savedPercent } from "./descarga-en-curso.ts";

export interface FalloInfo {
  title: string;
  text: string;
  /** `null` si nada de lo que haga el Usuario lo arregla. */
  action: "retry" | "change-folder" | null;
}

/** Por qué falló una Descarga y qué se puede hacer, con las mismas palabras en todas partes. */
export function falloInfo(
  { fallo, attempts }: Pick<DescargaFallida, "fallo" | "attempts">,
  system: string,
): FalloInfo {
  const { reason, servidores, path } = fallo;
  const title = falloTitle(reason, system);
  const retry = (text: string): FalloInfo => ({ title, text, action: "retry" });
  switch (reason) {
    case "no-link":
      return retry(
        servidores
          ? `Probamos ${servidores === 1 ? "el único" : `los ${servidores}`} que tiene jkanime para este Episodio.`
          : "jkanime todavía no tiene ninguno para este Episodio.",
      );
    case "network": {
      const percent = savedPercent(fallo.saved);
      const next = percent === null ? "" : ` La próxima vez sigue desde el ${percent} %.`;
      return retry(`Pasó en los ${attempts} intentos.${next}`);
    }
    case "jkanime-unresponsive":
      return retry("El sitio puede estar caído.");
    case "jkanime-verification":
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
      const limit = system === "Windows" ? "Pasa de 260 caracteres. " : "";
      const text = `${limit}Elige una Carpeta raíz más corta.`;
      return { title, text, action: "change-folder" };
    }
    case "jkanime-changed": {
      const text = "Reintentar no lo arregla: hace falta una versión nueva de rice-anime.";
      return { title, text, action: null };
    }
    case "unknown":
      return retry("No sabemos por qué.");
  }
}
