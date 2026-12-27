import type { Seguimiento } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { CarpetaRaiz } from "../../shared/ajustes.ts";
import { type DescargasDeEstaPc, noDescargas } from "../../shared/descargas.ts";
import type { AnimeValidado, Validacion } from "../../shared/validar.ts";
import { animeInfo, canValidarTodos, faltanAhora, todosInfo } from "./validar-todos.ts";

const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const encontrados = (
  nuevos: number[],
  faltan: number[] | null,
  enCarpeta = nuevos.length,
  enCola: number[] = [],
): Validacion => ({ status: "done", nuevos, enCarpeta, faltan, enCola });
const anime = (slug: string, validacion: Validacion): AnimeValidado => ({
  ...{ sitio: "jkanime", slug, title: slug, imageUrl: null, validacion },
});
const todos = (...validaciones: Validacion[]) =>
  todosInfo(validaciones.map((validacion, index) => anime(`anime-${index}`, validacion)));

test("dice en total cuántos encontró y cuántos faltan, y en cuántos Animes", () => {
  expect(
    todos(encontrados(upTo(24), [25, 26]), encontrados([12], []), encontrados([], [2, 3])),
  ).toBe("Encontramos 25 Episodios en 2 Animes. Faltan 4 en 2 Animes.");
  expect(todos(encontrados([1], [2]))).toBe(
    "Encontramos 1 Episodio en 1 Anime. Falta 1 en 1 Anime.",
  );
  expect(todos(encontrados([1, 2], []))).toBe(
    "Encontramos 2 Episodios en 1 Anime. No falta ninguno.",
  );
});

test("si los que faltan ya están en la cola, no dice que no falte ninguno", () => {
  expect(todos(encontrados([1], [], 1, [2, 3]), encontrados([], [], 5, [6]))).toBe(
    "Encontramos 1 Episodio en 1 Anime. Los 3 que faltan ya están en la cola.",
  );
  expect(todos(encontrados([1], [], 1, [2]))).toBe(
    "Encontramos 1 Episodio en 1 Anime. El que falta ya está en la cola.",
  );
  expect(animeInfo(encontrados([1], [], 1, [2, 3]), "Windows").left).toBe("2 en la cola");
});

test("si no hay nada nuevo no dice que la carpeta esté vacía cuando no lo está", () => {
  expect(todos(encontrados([], [1]), encontrados([], []))).toBe(
    "No encontramos ninguno en tu carpeta. Falta 1 en 1 Anime.",
  );
  expect(todos(encontrados([], [], 5), encontrados([], []))).toBe(
    "No encontramos ninguno nuevo en tu carpeta. No falta ninguno.",
  );
});

test("cuenta aparte los que fallaron, y no dice que no falte ninguno sin saberlo", () => {
  const failed: Validacion = { status: "failed" };
  const unreadable: Validacion = { status: "unreadable", path: "E:\\Anime\\Karin" };
  expect(todos(encontrados([1], []), failed)).toBe(
    "Encontramos 1 Episodio en 1 Anime. No pudimos validar 1 Anime.",
  );
  expect(todos(encontrados([1], [2]), failed, unreadable)).toBe(
    "Encontramos 1 Episodio en 1 Anime. Falta 1 en 1 Anime. No pudimos validar 2 Animes.",
  );
  expect(todos(failed, failed)).toBe("No pudimos validar 2 Animes.");
  expect(todos(encontrados([1], null))).toBe("Encontramos 1 Episodio en 1 Anime.");
});

test("de cada Anime dice qué encontró, cuántos le faltan y, si falló, por qué", () => {
  const info = (validacion: Validacion) => {
    const { text, left } = animeInfo(validacion, "Windows");
    return [text, left];
  };
  expect(info(encontrados(upTo(24), [25, 26]))).toEqual(["Encontramos del 1 al 24.", "Faltan 2"]);
  expect(info(encontrados([12], []))).toEqual(["Encontramos el 12.", "No falta ninguno"]);
  expect(info(encontrados([], [3], 2))).toEqual(["Nada nuevo en la carpeta.", "Falta 1"]);
  expect(info(encontrados([], null))).toEqual(["Nada en la carpeta.", ""]);
  expect(info({ status: "failed" })).toEqual(["No pudimos validarlo. Inténtalo de nuevo.", ""]);
  expect(info({ status: "unreadable", path: "E:\\Anime\\Karin" })).toEqual([
    "Windows no dejó leer E:\\Anime\\Karin.",
    "",
  ]);
});

test("lo que faltaba deja de contar cuando está en cola, ya bajó o se dejó de seguir", () => {
  const karin = { sitio: "jkanime", slug: "karin" } as const;
  const seguido = { ...karin, fichas: [karin], startEpisodio: 1 } as Seguimiento;
  const validado = anime("karin", encontrados([1], [2, 3], 1, [4]));
  const fuentes: DescargasDeEstaPc = {
    ...noDescargas,
    cola: [
      {
        ...{ ...karin, fichas: [karin], title: "Karin", startEpisodio: 1 },
        episodios: [{ number: 2, isAgain: false, isRequested: true, readyAt: null }],
      },
    ],
  };
  const left = (seguimientos: Seguimiento[] | null, now = fuentes) => {
    const { validacion } = faltanAhora(validado, seguimientos, now);
    return validacion.status === "done" && [validacion.faltan, validacion.enCola];
  };
  // El 4 estaba en la cola, y ya no: si no bajó, falta.
  expect(left([seguido])).toEqual([[3, 4], [2]]);
  expect(left([{ ...seguido, startEpisodio: 4 }])).toEqual([[4], []]);
  expect(left([])).toEqual([[], []]);
  // Mientras no se sepa, vale lo que se dijo al validar.
  expect(left(null)).toEqual([[2, 3], [4]]);
  expect(left([seguido], { ...fuentes, cola: null })).toEqual([[2, 3], [4]]);
});

test("dice por qué no se puede validar", () => {
  const carpeta: CarpetaRaiz = { path: "E:\\Anime", problem: null, freeBytes: 1 };
  const can = (more: Partial<Parameters<typeof canValidarTodos>[0]>) =>
    canValidarTodos({ offline: false, carpeta, seguidos: 3, ...more });
  const why = (more: Parameters<typeof can>[0]) => {
    const { canValidar, reason } = can(more);
    return !canValidar && reason;
  };
  expect(can({})).toEqual({ canValidar: true, reason: null });
  expect(why({ offline: true, carpeta: null })).toBe(
    "Sin conexión con la API no se puede validar.",
  );
  expect(why({ carpeta: null })).toBe("Para validar, elige antes la Carpeta raíz.");
  expect(why({ carpeta: { ...carpeta, problem: "missing" } })).toBe(
    "No se puede validar: E:\\Anime no está.",
  );
  expect(why({ seguidos: 0 })).toBe("Todavía no sigues ningún Anime.");
  expect(why({ seguidos: null })).toBe("Todavía no sabemos qué Animes sigues.");
  // Mientras se comprueba la carpeta, no se puede, pero no hay nada que explicar.
  expect(can({ carpeta: undefined })).toEqual({ canValidar: false, reason: null });
});
