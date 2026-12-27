import { hasFicha, type Seguimiento } from "@rice-anime/shared";
import type { CarpetaRaiz } from "../../shared/ajustes.ts";
import { folderProblemText } from "../../shared/avisos-descargas.ts";
import { type Fuentes, faltanEnEstaPc } from "../../shared/descargas.ts";
import { type AnimeValidado, noValidarTodos, type Validacion } from "../../shared/validar.ts";
import { useMainState } from "./useMainState.ts";
import { numbersText } from "./validacion.ts";

/** Cómo va "Validar todos", aunque se cierre Ajustes. */
export const useValidarTodos = () =>
  useMainState(
    window.riceAnime.onValidarTodosChange,
    window.riceAnime.getValidarTodos,
    noValidarTodos,
  );

interface WhyNotOptions {
  offline: boolean;
  /** `undefined` mientras se comprueba en el disco. */
  carpeta: CarpetaRaiz | null | undefined;
  /** Cuántos Animes sigue, o `null` si no se sabe. */
  seguidos: number | null;
}

/** Por qué no se pueden validar todos, o `null` si se puede. Vacío si todavía no se sabe. */
export function whyNotValidar({ offline, carpeta, seguidos }: WhyNotOptions): string | null {
  if (offline) return "Sin conexión con la API no se puede validar.";
  if (carpeta === undefined) return "";
  if (carpeta === null) return "Para validar, elige antes la Carpeta raíz.";
  const { path, problem } = carpeta;
  if (problem) return `No se puede validar: ${folderProblemText(path, problem)}.`;
  if (seguidos === null) return "Todavía no sabemos qué Animes sigues.";
  return seguidos === 0 ? "Todavía no sigues ningún Anime." : null;
}

/** El mismo resultado, sin los que faltaban al validar y ya no: están en cola, bajaron, o no los sigue. */
export function faltanAhora(
  anime: AnimeValidado,
  seguimientos: Seguimiento[] | null,
  fuentes: Fuentes,
): AnimeValidado {
  const { validacion } = anime;
  if (validacion.status !== "done" || !validacion.faltan || !seguimientos || !fuentes.cola) {
    return anime;
  }
  const start = seguimientos.find((one) => hasFicha(one, anime))?.startEpisodio;
  const faltan = faltanEnEstaPc(anime, validacion.faltan, start, fuentes);
  return { ...anime, validacion: { ...validacion, faltan } };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const animesText = (count: number) => plural(count, "Anime", "Animes");
const faltanText = (count: number) => `${count === 1 ? "Falta" : "Faltan"} ${count}`;

/** Lo que encontró entre todos. */
export function todosInfo(animes: AnimeValidado[]): string {
  const hechos = animes.flatMap(({ validacion }) =>
    validacion.status === "done" ? [validacion] : [],
  );
  const conNuevos = hechos.filter(({ nuevos }) => nuevos.length > 0);
  const conFaltan = hechos.flatMap(({ faltan }) => (faltan?.length ? [faltan.length] : []));
  const sum = (counts: number[]) => counts.reduce((total, count) => total + count, 0);
  const fallidos = animes.length - hechos.length;
  /** De todos se sabe si les falta alguno. */
  const isKnown = fallidos === 0 && hechos.every(({ faltan }) => faltan !== null);

  const found = () => {
    if (hechos.length === 0) return "";
    if (conNuevos.length > 0) {
      const count = sum(conNuevos.map(({ nuevos }) => nuevos.length));
      return `Encontramos ${plural(count, "Episodio", "Episodios")} en ${animesText(conNuevos.length)}.`;
    }
    const isEmpty = hechos.every(({ enCarpeta }) => enCarpeta === 0);
    return `No encontramos ninguno ${isEmpty ? "" : "nuevo "}en tu carpeta.`;
  };
  const left = () => {
    if (conFaltan.length > 0) {
      return `${faltanText(sum(conFaltan))} en ${animesText(conFaltan.length)}.`;
    }
    return isKnown ? "No falta ninguno." : "";
  };
  const wrong = fallidos > 0 && `No pudimos validar ${animesText(fallidos)}.`;
  return [found(), left(), wrong].filter(Boolean).join(" ");
}

/** Lo que pasó con uno, y cuántos le faltan. `system` es el nombre del sistema: "Windows". */
export function animeInfo(validacion: Validacion, system: string): { text: string; left: string } {
  switch (validacion.status) {
    case "done": {
      const { nuevos, enCarpeta, faltan } = validacion;
      const nothing = enCarpeta === 0 ? "Nada en la carpeta." : "Nada nuevo en la carpeta.";
      const text = nuevos.length > 0 ? `Encontramos ${numbersText(nuevos)}.` : nothing;
      if (!faltan) return { text, left: "" };
      return { text, left: faltan.length > 0 ? faltanText(faltan.length) : "No falta ninguno" };
    }
    case "unreadable":
      return { text: `${system} no dejó leer ${validacion.path}.`, left: "" };
    default:
      return { text: "No pudimos validarlo. Inténtalo de nuevo.", left: "" };
  }
}
