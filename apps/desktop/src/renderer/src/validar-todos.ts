import { hasFicha, type Seguimiento } from "@rice-anime/shared";
import type { CarpetaRaiz } from "../../shared/ajustes.ts";
import { folderProblemText } from "../../shared/avisos-descargas.ts";
import type { DescargasDeEstaPc } from "../../shared/descargas.ts";
import { type AnimeValidado, noValidarTodos, type Validacion } from "../../shared/validar.ts";
import { numbersText } from "./numeros.ts";
import { useMainState } from "./useMainState.ts";
import { enColaText, validacionAhora } from "./validacion.ts";

/** Cómo va "Validar todos", aunque se cierre Ajustes. */
export const useValidarTodos = () =>
  useMainState(
    window.riceAnime.onValidarTodosChange,
    window.riceAnime.getValidarTodos,
    noValidarTodos,
  );

interface CanValidarOptions {
  offline: boolean;
  /** `undefined` mientras se comprueba en el disco. */
  carpeta: CarpetaRaiz | null | undefined;
  /** Cuántos Animes sigue, o `null` si no se sabe. */
  seguidos: number | null;
}

/** Si se pueden validar todos y, si no, por qué. `reason` es `null` si se puede, o si todavía no se sabe. */
export function canValidarTodos(options: CanValidarOptions) {
  const { offline, carpeta, seguidos } = options;
  const no = (reason: string | null) => ({ canValidar: false, reason });
  if (offline) return no("Sin conexión con la API no se puede validar.");
  if (carpeta === undefined) return no(null);
  if (carpeta === null) return no("Para validar, elige antes la Carpeta raíz.");
  const { path, problem } = carpeta;
  if (problem) return no(`No se puede validar: ${folderProblemText(path, problem)}.`);
  if (seguidos === null) return no("Todavía no sabemos qué Animes sigues.");
  if (seguidos === 0) return no("Todavía no sigues ningún Anime.");
  return { canValidar: true, reason: null };
}

/** Lo de `validacionAhora` para uno de los Animes. Si ya no lo sigue, no le falta ninguno. */
export function faltanAhora(
  anime: AnimeValidado,
  seguimientos: Seguimiento[] | null,
  fuentes: DescargasDeEstaPc,
): AnimeValidado {
  if (!seguimientos) return anime;
  const start = seguimientos.find((one) => hasFicha(one, anime))?.startEpisodio;
  return { ...anime, validacion: validacionAhora(anime.validacion, anime, start, fuentes) };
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
    if (!isKnown) return "";
    const enCola = sum(hechos.map(({ enCola }) => enCola.length));
    return enCola > 0 ? enColaText(enCola) : "No falta ninguno.";
  };
  const wrong = fallidos > 0 && `No pudimos validar ${animesText(fallidos)}.`;
  return [found(), left(), wrong].filter(Boolean).join(" ");
}

/** Lo que pasó con uno, y cuántos le faltan. `system` es el nombre del sistema: "Windows". */
export function animeInfo(validacion: Validacion, system: string): { text: string; left: string } {
  switch (validacion.status) {
    case "done": {
      const { nuevos, enCarpeta, faltan, enCola } = validacion;
      const nothing = enCarpeta === 0 ? "Nada en la carpeta." : "Nada nuevo en la carpeta.";
      const text = nuevos.length > 0 ? `Encontramos ${numbersText(nuevos)}.` : nothing;
      if (!faltan) return { text, left: "" };
      if (faltan.length > 0) return { text, left: faltanText(faltan.length) };
      return { text, left: enCola.length > 0 ? `${enCola.length} en la cola` : "No falta ninguno" };
    }
    case "unreadable":
      return { text: `${system} no dejó leer ${validacion.path}.`, left: "" };
    default:
      return { text: "No pudimos validarlo. Inténtalo de nuevo.", left: "" };
  }
}
