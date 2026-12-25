import { expect, test } from "vitest";
import { lineaDeTiempo, textoDeBusqueda } from "./relacionados.ts";
import type { RelacionadoLeido } from "./sitios/adapter.ts";

const abierto = { sitio: "animeav1", slug: "sao-ii", tipo: "series" } as const;
const today = "2026-12-25";

const relacionado = (
  slug: string,
  startDate: string | null,
  relacion: string | null = null,
): RelacionadoLeido => ({
  ...{ sitio: "animeav1", slug, title: slug, imageUrl: null, startDate, relacion },
  isPrecuela: relacion === "Precuela",
});
const linea = (startDate: string | null, ...animes: RelacionadoLeido[]) =>
  lineaDeTiempo(abierto, { startDate, animes }, today);
/** Los slugs en su orden, con el Anime abierto como "·". */
const orden = (found: ReturnType<typeof linea>) =>
  found && [
    ...found.anteriores.map(({ slug }) => slug),
    "·",
    ...found.posteriores.map(({ slug }) => slug),
  ];

test("van del más antiguo al más nuevo, con el Anime abierto en su lugar", () => {
  const found = linea(
    "2014-07-05",
    relacionado("secuela", "2018-10-07", "Secuela"),
    relacionado("película", "2013-12-31"),
    relacionado("precuela", "2012-07-08", "Precuela"),
  );

  expect(orden(found)).toEqual(["precuela", "película", "·", "secuela"]);
  expect(found?.abierto).toEqual({ year: 2014, tipo: "series" });
  expect(found?.anteriores[0]).toEqual({
    ...{ sitio: "animeav1", slug: "precuela", title: "precuela", imageUrl: null },
    ...{ relacion: "Precuela", year: 2012 },
  });
});

test("uno sin fecha va al final, aunque sea una precuela", () => {
  const animes = [
    relacionado("sin fecha", null, "Precuela"),
    relacionado("otro", null),
    relacionado("secuela", "2018-10-07"),
  ];

  expect(orden(linea("2014-07-05", ...animes))).toEqual(["·", "secuela", "sin fecha", "otro"]);
});

test("uno que aún no se estrena no sale, y el que se estrena hoy sí", () => {
  const animes = [relacionado("mañana", "2026-12-26"), relacionado("hoy", today)];

  expect(orden(linea("2014-07-05", ...animes))).toEqual(["·", "hoy"]);
  expect(linea("2014-07-05", relacionado("mañana", "2026-12-26"))).toBeNull();
});

test("si el Sitio no da fechas van en su orden, y delante del abierto solo las precuelas", () => {
  const found = linea(
    null,
    relacionado("adicional", null, "Adicional"),
    relacionado("secuela", null, "Secuela"),
    relacionado("precuela", null, "Precuela"),
    relacionado("resumen", null, "Resumen"),
  );

  expect(orden(found)).toEqual(["precuela", "·", "adicional", "secuela", "resumen"]);
  expect(found?.abierto.year).toBeNull();
});

test("ninguno sale dos veces, y el abierto no es un relacionado suyo", () => {
  const animes = [
    relacionado("película", "2017-02-18", "Secuela"),
    relacionado("película", "2017-02-18", "Otro"),
    relacionado("sao-ii", "2014-07-05"),
  ];

  const found = linea("2014-07-05", ...animes);
  expect(orden(found)).toEqual(["·", "película"]);
  expect(found?.posteriores[0]?.relacion).toBe("Secuela");
});

test("sin ninguno no hay línea", () => {
  expect(linea("2014-07-05")).toBeNull();
});

test.each([
  ["el único", ["Sousou no Frieren 2nd Season"], "Sousou no Frieren 2nd Season"],
  [
    "con lo que empiezan todos",
    [
      "Sword Art Online",
      "Sword Art Online: Extra Edition",
      "Sword Art Online Movie: Ordinal Scale",
    ],
    "Sword Art Online",
  ],
  [
    "con lo que empiezan más, si no son todos",
    ["Monsters: Ippyaku Sanjou", "One Piece: Taose!", "One Piece Movie 01", "Toriko"],
    "One Piece",
  ],
  ["el de más palabras, si no se parecen", ["Karin", "Bleach: Memories"], "Bleach: Memories"],
  ["uno, si solo comparten una palabra", ["Kimi no Na wa", "Kimi ni Todoke"], "Kimi no Na wa"],
  [
    "esa palabra, si es el nombre entero de alguno",
    ["Overlord", "Overlord II", "Overlord III"],
    "Overlord",
  ],
  [
    "el nombre tal como es, con sus signos",
    ["Kaguya-sama? - Ultra Romantic"],
    "Kaguya-sama? - Ultra Romantic",
  ],
  ["uno con algo que buscar", ["???", "Karin"], "Karin"],
])("busca %s", (_case, titles, text) => {
  expect(textoDeBusqueda(titles, "Clannad")).toBe(text);
});

test("una sola palabra vale también si es el nombre del Anime abierto", () => {
  const titles = ["Naruto Movie 1", "Naruto: Shippuuden"];

  expect(textoDeBusqueda(titles, "Naruto")).toBe("Naruto");
});
