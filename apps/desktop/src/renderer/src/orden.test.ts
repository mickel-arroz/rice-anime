import type { Seguimiento } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { type Exitosa, type Terminada, ultimasDe } from "../../shared/descargas.ts";
import type { Orden } from "../../shared/seguimientos.ts";
import { ordenar } from "./orden.ts";

/** El día de diciembre a las 10:00. */
const day = (number: number) => `2026-12-${String(number).padStart(2, "0")}T10:00:00.000Z`;

const slugOf = (title: string) => title.toLowerCase();
/** Se sigue desde el día 1, y su último Episodio salió ese día, si se sabe. */
const seguido = (title: string, publishedAt?: string, createdAt = day(1)): Seguimiento => {
  const ficha = { sitio: "animeav1", slug: slugOf(title) } as const;
  return {
    ...{ ...ficha, fichas: [ficha], title, imageUrl: null, isSoloEnRespaldo: false },
    ...{ startEpisodio: 1, createdAt, recentEpisodios: [1] },
    // Se detectó después que nada: no cuenta.
    lastEpisodio: { number: 1, detectedAt: day(30), publishedAt },
  };
};
const bajado = (title: string, finishedAt: string, more: Partial<Exitosa> = {}): Terminada => ({
  ...{ sitio: "animeav1", slug: slugOf(title), title, number: 1, startEpisodio: 1, last: null },
  exitosa: {
    ...{ path: "D:\\Anime\\1.mp4", problem: null, alreadyOnDisk: false, finishedAt, quitada: null },
    origen: { sitio: "animeav1", videoServer: null },
    ...more,
  },
});

const titles = (
  orden: Orden,
  seguimientos: Seguimiento[],
  terminadas: Terminada[] = [],
  emparejados: Parameters<typeof ordenar>[2]["emparejados"] = [],
) =>
  ordenar(seguimientos, orden, { ultimas: ultimasDe(terminadas), emparejados }).map(
    ({ title }) => title,
  );

test("Más reciente cuenta lo último entre cuándo salió su Episodio y cuándo bajó otro aquí", () => {
  const seguidos = [seguido("Bleach", day(10)), seguido("Karin", day(12)), seguido("Toriko")];
  expect(titles("recent", seguidos)).toEqual(["Karin", "Bleach", "Toriko"]);
  expect(titles("recent", seguidos, [bajado("Toriko", day(11))])).toEqual([
    "Karin",
    "Toriko",
    "Bleach",
  ]);
  // Una Descarga anterior a lo que salió no lo baja de puesto, ni cuenta otra que no sea la última.
  const bajados = [bajado("Karin", day(2)), bajado("Bleach", day(20)), bajado("Bleach", day(3))];
  expect(titles("recent", seguidos, bajados)).toEqual(["Bleach", "Karin", "Toriko"]);
});

test("sin ninguna de las dos fechas cuenta cuándo se empezó a seguir, y no cuándo se detectó", () => {
  const sinEpisodios = { ...seguido("Ajin", undefined, day(9)), lastEpisodio: null };
  const seguidos = [seguido("Karin", day(8)), seguido("Bleach", undefined, day(7)), sinEpisodios];
  expect(titles("recent", seguidos)).toEqual(["Ajin", "Karin", "Bleach"]);
  // Si se conoce alguna, seguirlo hoy no lo sube.
  expect(titles("recent", [seguido("Toriko", day(2), day(20)), ...seguidos])).toEqual([
    "Ajin",
    "Karin",
    "Bleach",
    "Toriko",
  ]);
});

test("lo que ya estaba en el disco no cuenta, y lo que bajó sí, aunque su archivo ya no esté", () => {
  const seguidos = [seguido("Karin", day(5)), seguido("Bleach", day(4)), seguido("Ajin", day(3))];
  const terminadas = [
    bajado("Ajin", day(20), { alreadyOnDisk: true }),
    bajado("Bleach", day(10), { problem: "missing", path: null }),
    // Nunca bajó bien.
    {
      ...bajado("Ajin", day(20)),
      exitosa: null,
      last: { status: "cancelled", finishedAt: day(20) },
    },
  ] satisfies Terminada[];
  expect(titles("recent", seguidos, terminadas)).toEqual(["Bleach", "Karin", "Ajin"]);
});

test("cuenta lo que bajó desde cualquiera de las Fichas del Anime", () => {
  const seguidos = [seguido("Karin", day(5)), seguido("Bleach", day(4))];
  const enJkanime = { ...bajado("Bleach", day(10)), sitio: "jkanime", slug: "bleach-tv" } as const;
  const emparejados = [
    [
      { sitio: "animeav1", slug: "bleach" },
      { sitio: "jkanime", slug: "bleach-tv" },
    ] as const,
  ].map((fichas) => [...fichas]);
  expect(titles("recent", seguidos, [enJkanime], emparejados)).toEqual(["Bleach", "Karin"]);
});

test("los empates de Más reciente van por título", () => {
  const seguidos = ["Toriko", "Ñandú", "Ajin"].map((title) => seguido(title, day(5)));
  expect(titles("recent", seguidos)).toEqual(["Ajin", "Ñandú", "Toriko"]);
});

test("A-Z y Z-A siguen las reglas del español: la ñ tras la n, y sin mirar tildes ni mayúsculas", () => {
  const seguidos = ["Oban", "élite", "Ñandú", "Zeta", "Nube", "Eureka", "ajin"].map((title) =>
    seguido(title),
  );
  const az = ["ajin", "élite", "Eureka", "Nube", "Ñandú", "Oban", "Zeta"];
  expect(titles("az", seguidos)).toEqual(az);
  expect(titles("za", seguidos)).toEqual(az.toReversed());
});
