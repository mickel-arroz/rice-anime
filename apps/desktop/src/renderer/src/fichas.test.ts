import type { FichaDeAnime, FichaRef, FichasDeAnime, Seguimiento } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { Terminada } from "../../shared/descargas.ts";
import {
  availableIn,
  comparedText,
  conFichaElegida,
  conocidaText,
  dichoDeAnime,
  episodiosDeAnime,
  fichaAddress,
  fichasCon,
  fichasIntro,
  fichaText,
  noDisponiblesDe,
  oldestWith,
  quitadasOffer,
  removalText,
} from "./fichas.ts";

const lastDetectedAt = "2026-12-24T20:51:00.000Z";
const av1: FichaRef = { sitio: "animeav1", slug: "faro-de-sal" };
const jk: FichaRef = { sitio: "jkanime", slug: "faro" };
const episodios = (first: number, last: number) => ({ first, last, lastDetectedAt });
const fila = (
  estado: FichaDeAnime["estado"],
  { sitio, slug }: FichaRef = jk,
  range: ReturnType<typeof episodios> | null = episodios(1, 12),
  isListed = true,
): FichaDeAnime => ({
  ...{ sitio, estado },
  ficha: { slug, title: "Faro de Sal", imageUrl: null, episodios: range, isListed },
});
const sin = (estado: FichaDeAnime["estado"], { sitio }: FichaRef = jk): FichaDeAnime => ({
  ...{ sitio, estado, ficha: null },
});

test.each([
  [fila("paired"), "Episodios del 1 al 12. Emparejada sola."],
  [fila("chosen"), "Episodios del 1 al 12. La elegiste tú."],
  [fila("own"), "Episodios del 1 al 12."],
  [fila("paired", jk, episodios(1, 1)), "Solo el Episodio 1. Emparejada sola."],
  [fila("own", jk, episodios(12, 12), false), "Solo conocemos el Episodio 12."],
  [
    fila("paired", jk, episodios(11, 12), false),
    "Solo conocemos algunos Episodios, hasta el 12. Emparejada sola.",
  ],
  [fila("own", jk, null, false), "Todavía no conocemos sus Episodios."],
  [fila("chosen", jk, null), "Todavía no tiene Episodios. La elegiste tú."],
  [
    sin("pending"),
    "Todavía no ha hecho falta. Si AnimeAV1 no tiene un Episodio, la buscamos solos.",
  ],
  [sin("pending", av1), "Todavía no la hemos buscado. Este Anime sigue con jkanime."],
  [sin("unclear"), "Hay varias parecidas. Elige cuál es."],
  [sin("missing", av1), "No la encontramos. Este Anime sigue con jkanime."],
  [sin("missing"), "No la encontramos. Este Anime sigue con AnimeAV1."],
  [sin("none"), "Dijiste que no está aquí."],
])("lo que se dice de cada Ficha: %#", (one, text) => {
  const sitios = one.sitio === av1.sitio ? [one, fila("own")] : [fila("own", av1), one];
  expect(fichaText(one, sitios)).toBe(text);
});

test("un Episodio está en las Fichas que llegan hasta él, o de las que no se sabe", () => {
  const sitios = [fila("own", av1, episodios(1, 11)), fila("paired", jk)];
  expect(fichasCon(11, { sitios })).toEqual([av1, jk]);
  expect(fichasCon(12, { sitios })).toEqual([jk]);
  expect(fichasCon(11, { sitios: [fila("own", av1), sin("missing")] })).toEqual([av1]);
  const unlisted = [fila("own", av1), fila("paired", jk, episodios(12, 12), false)];
  expect(fichasCon(3, { sitios: unlisted })).toEqual([av1, jk]);
});

test("bajo el título se dice qué se puede hacer con ellas", () => {
  const about = "Lo que publica cada Sitio de este Anime.";
  expect(fichasIntro([fila("own", av1), fila("paired")])).toBe(
    `${about} Si una es de otro, cámbiala o quítala.`,
  );
  expect(fichasIntro([fila("own", av1), sin("none")])).toBe(about);
  expect(fichasIntro([sin("missing", av1), fila("own")])).toBe(
    `${about} El nombre y la portada salen de jkanime.`,
  );
});

test("la dirección distingue las que se llaman igual", () => {
  expect(fichaAddress(jk)).toBe("jkanime.net/faro");
  expect(fichaAddress(av1)).toBe("animeav1.com/media/faro-de-sal");
});

test.each([
  [1124, 1124, "Episodios del 1 al 1124, igual que en AnimeAV1.", false],
  [1123, 1124, "Episodios del 1 al 1123. En AnimeAV1 llega al 1124.", false],
  [1126, 1124, "Episodios del 1 al 1126. En AnimeAV1 llega al 1124.", false],
  [24, 1124, "Episodios del 1 al 24. En AnimeAV1 llega al 1124: puede ser otra temporada.", true],
  [1, 1, "Solo el Episodio 1, igual que en AnimeAV1.", false],
])("una candidata que llega al %i, frente a una que llega al %i", (last, known, text, isFar) => {
  expect(comparedText(episodios(1, last), fila("own", av1, episodios(1, known)))).toEqual({
    text,
    isFar,
  });
});

test("con una lista que nunca se leyó no se compara: no se sabe hasta dónde llega", () => {
  expect(comparedText(episodios(1, 24), fila("own", av1, episodios(12, 12), false))).toEqual({
    text: "Episodios del 1 al 24.",
    isFar: false,
  });
});

const detected = "El último se detectó hoy, 20:51.";
test.each([
  [fila("own", av1), `En AnimeAV1 hay Episodios del 1 al 12. ${detected}`],
  [fila("paired", av1, episodios(1, 1)), `En AnimeAV1 solo está el Episodio 1. ${detected}`],
  [fila("own", av1, episodios(12, 12), false), "De AnimeAV1 solo conocemos el Episodio 12."],
  [
    fila("own", av1, episodios(11, 12), false),
    "De AnimeAV1 solo conocemos algunos Episodios, hasta el 12.",
  ],
  [fila("own", av1, null), "En AnimeAV1 todavía no tiene Episodios."],
  [fila("own", av1, null, false), "De AnimeAV1 todavía no conocemos sus Episodios."],
])("la que ya hay, al elegir la otra: %#", (conocida, text) => {
  expect(conocidaText(conocida, () => "hoy, 20:51")).toBe(text);
});

test("sin Episodios en una de las dos no hay nada que comparar", () => {
  expect(comparedText(episodios(1, 12), fila("own", av1, null)).text).toBe(
    "Episodios del 1 al 12.",
  );
  expect(comparedText(null, fila("own", av1)).text).toBe(
    "Todavía no tiene Episodios. En AnimeAV1 llega al 12.",
  );
});

const lunes = "2026-12-21T12:00:00.000Z";
const jueves = "2026-12-24T12:00:00.000Z";
const conEpisodios = (...numbers: number[]): FichasDeAnime => ({
  sitios: [fila("own", av1, episodios(1, 12)), fila("paired", jk, episodios(1, 12))],
  episodios: numbers.map((number) => ({ number, detectedAt: lunes })),
});

test("los Episodios de un Anime son también los que solo tiene su otra Ficha", () => {
  const aLaVista = [
    { number: 1, detectedAt: jueves },
    { number: 3, detectedAt: null },
  ];
  expect(episodiosDeAnime(aLaVista, conEpisodios(1, 2, 12)).map(({ number }) => number)).toEqual([
    1, 2, 3, 12,
  ]);
  // Mientras no se saben sus Fichas, los que hay.
  expect(episodiosDeAnime(aLaVista, null)).toBe(aLaVista);
});

test("un Episodio se detectó cuando lo tuvo la primera de sus Fichas, o cuando ella ya iba más adelante", () => {
  const aLaVista = [
    { number: 1, detectedAt: jueves },
    { number: 3, detectedAt: null },
    { number: 13, detectedAt: jueves },
    { number: 14, detectedAt: null },
  ];
  // La otra se salta el 3, pero el lunes ya tenía el 12.
  expect(episodiosDeAnime(aLaVista, conEpisodios(1, 12))).toEqual([
    { number: 1, detectedAt: lunes },
    { number: 3, detectedAt: lunes },
    { number: 12, detectedAt: lunes },
    { number: 13, detectedAt: jueves },
    { number: 14, detectedAt: null },
  ]);
});

test("con la Ficha elegida, el Anime tiene sus Episodios y los de la del otro Sitio, y no los de la que quita", () => {
  const conQuitada: FichasDeAnime = {
    sitios: [fila("own", av1, episodios(1, 4)), fila("chosen", jk, episodios(1, 30))],
    episodios: [1, 2, 4, 30].map((number) => ({ number, detectedAt: lunes })),
  };
  const elegida: FichaRef = { sitio: "jkanime", slug: "otra" };
  const leidos = [1, 2, 3, 31].map((number) => ({ number, detectedAt: null }));

  const con = conFichaElegida(elegida, leidos, conQuitada);
  expect(con.episodios.map(({ detectedAt }) => detectedAt)).toEqual([lunes, lunes, lunes, null]);
  expect(con.deOtras.map(({ number }) => number)).toEqual([1, 2, 4]);
  expect(con.emparejados).toEqual([av1, elegida]);
});

test("un Episodio que ninguna Ficha tiene no está, aunque las dos tengan uno anterior y otro posterior", () => {
  const aLaVista = [{ number: 13, detectedAt: null }];
  const isAvailable = availableIn(episodiosDeAnime(aLaVista, conEpisodios(9, 11, 12)), true);
  expect([9, 10, 11, 12, 13, 14].filter(isAvailable)).toEqual([9, 11, 12, 13]);
  // Sin saberlas no se dice que falte ninguno.
  expect(availableIn([], false)(10)).toBe(true);
});

test("los que solo tiene en Sitios apagados se ven, y no se pueden pedir ahora", () => {
  const fichas = { ...conEpisodios(9, 11, 12), noDisponibles: [12] };
  expect(episodiosDeAnime([], fichas).map(({ number }) => number)).toEqual([9, 11, 12]);
  expect(noDisponiblesDe([], fichas)).toEqual([12]);
  // Lo acaba de leer en el Sitio que queda, y la API todavía no lo sabía.
  expect(noDisponiblesDe([{ number: 12, detectedAt: null }], fichas)).toEqual([]);
  expect([noDisponiblesDe([], null), noDisponiblesDe([], conEpisodios(12))]).toEqual([[], []]);
});

test("al quitar la principal se dice de dónde sale todo desde entonces", () => {
  const { sitios } = conEpisodios();
  expect(removalText("jkanime", "Faro de Sal", sitios)).toBe(
    "La app deja de buscar ahí los Episodios de Faro de Sal, y no vuelve a emparejarla sola. Tus archivos y tu historial se conservan.",
  );
  expect(removalText("animeav1", "Faro de Sal", sitios)).toBe(
    "El nombre, la portada y los Episodios de Faro de Sal pasan a salir de jkanime, y la app no vuelve a emparejarla sola. Tus archivos y tu historial se conservan.",
  );
});

/** Un Episodio de Faro de Sal que bajó bien de una Ficha que ya no es suya, o `null` si sigue siéndolo. */
const bajado = (number: number, quitada: FichaRef | null = jk): Terminada => ({
  ...{ ...av1, number, title: "Faro de Sal", startEpisodio: 1, last: null },
  exitosa: {
    ...{ path: `D:\\Anime\\${number}.mp4`, problem: null, alreadyOnDisk: false },
    ...{ finishedAt: lastDetectedAt, quitada },
    origen: { sitio: "animeav1", videoServer: null },
  },
});
const offer = (
  terminadas: Terminada[],
  { otra = false, has = (_number: number): boolean => true, enCola = [] as number[] } = {},
) =>
  quitadasOffer(av1, has, {
    ...{ terminadas, current: null, pausados: [], apartados: [], sinSitio: [] },
    emparejados: otra ? [[av1, { sitio: "jkanime", slug: "faro-tv" }]] : [],
    cola: [
      {
        ...{ ...av1, title: "Faro de Sal", startEpisodio: 1, fichas: [av1] },
        episodios: enCola.map((number) => ({
          number,
          isAgain: true,
          isRequested: true,
          readyAt: null,
        })),
      },
    ],
  });

test("dos Episodios de la Ficha que quitó", () => {
  expect(offer([bajado(10), bajado(9), bajado(8, null)])).toEqual({
    title: "2 Episodios salieron de la Ficha que quitaste",
    text: "El 9 y 10 pueden ser de otro Anime. Al volver a descargarlos, cada archivo se reemplaza cuando el nuevo está entero.",
    keep: "Dejarlos así",
    redownload: { text: "Volver a descargar los 2", numbers: [9, 10] },
  });
});

test("uno solo, y de una que cambió por otra", () => {
  expect(offer([bajado(9)], { otra: true })).toEqual({
    title: "1 Episodio salió de la Ficha que cambiaste",
    text: "El 9 puede ser de otro Anime. Al volver a descargarlo, el archivo se reemplaza cuando el nuevo está entero.",
    keep: "Dejarlo así",
    redownload: { text: "Volver a descargarlo", numbers: [9] },
  });
});

test("más de tres seguidos se dicen como un tramo, y si no lo son, uno a uno", () => {
  expect(offer([9, 10, 11, 12, 13, 14].map((n) => bajado(n)))?.text).toMatch(
    /^Del 9 al 14 pueden ser de otro Anime\./,
  );
  expect(offer([1, 3, 5, 8].map((n) => bajado(n)))?.text).toMatch(/^El 1, 3, 5 y 8 pueden/);
});

test("solo se ofrece volver a bajar los que alguna de sus Fichas tiene", () => {
  expect(offer([bajado(9), bajado(10)], { has: (number) => number === 9 })).toMatchObject({
    title: "2 Episodios salieron de la Ficha que quitaste",
    text: "El 9 y 10 pueden ser de otro Anime. El 10 no está en las Fichas que quedan. Al volver a descargar el 9, el archivo se reemplaza cuando el nuevo está entero.",
    redownload: { text: "Volver a descargar el 9", numbers: [9] },
  });
  expect(offer([bajado(9)], { has: () => false })).toEqual({
    title: "1 Episodio salió de la Ficha que quitaste",
    text: "El 9 puede ser de otro Anime, y no está en las Fichas que quedan.",
    keep: "Dejarlo así",
    redownload: null,
  });
});

test("lo que ya se pidió otra vez no se ofrece, y sin ninguno no hay aviso", () => {
  expect(offer([bajado(9)], { enCola: [9] })).toBeNull();
  expect(offer([bajado(9, null)])).toBeNull();
});

const seguimiento = (
  fichas: FichaRef[],
  startEpisodio: number,
  createdAt: string,
): Seguimiento => ({
  ...{ ...av1, title: "Faro de Sal", imageUrl: null, startEpisodio, createdAt, fichas },
  ...{ lastEpisodio: null, recentEpisodios: [], isSoloEnRespaldo: false },
});

test("si la candidata también se sigue, sola, manda el inicio del Seguimiento más antiguo", () => {
  const own = seguimiento([av1], 25, "2026-12-02T10:00:00.000Z");
  const before = "2026-12-01T10:00:00.000Z";
  expect(oldestWith(own, undefined)?.startEpisodio).toBe(25);
  expect(oldestWith(own, seguimiento([jk], 3, before))?.startEpisodio).toBe(3);
  expect(oldestWith(own, seguimiento([jk], 3, "2026-12-03T10:00:00.000Z"))?.startEpisodio).toBe(25);
  // La de otro Anime con dos Fichas deja su Seguimiento allí.
  const otra: FichaRef = { sitio: "animeav1", slug: "otro" };
  expect(oldestWith(own, seguimiento([otra, jk], 3, before))?.startEpisodio).toBe(25);
  expect(oldestWith(undefined, undefined)).toBeUndefined();
});

test.each([
  // Lo que se acaba de leer, desde qué Ficha, y lo que dice la API de las que tiene.
  [
    "la de jkanime dice otra cosa: vale la de AnimeAV1",
    "finished",
    jk,
    [av1, jk],
    "airing",
    "airing",
  ],
  ["la de AnimeAV1 se acaba de leer", "finished", av1, [av1, jk], "airing", "finished"],
  ["la de AnimeAV1 no lo dice", undefined, av1, [av1, jk], "airing", "airing"],
  ["solo lo dice la de jkanime", "finished", jk, [av1, jk], undefined, "finished"],
  ["solo está en jkanime, y se acaba de leer", "finished", jk, [jk], "airing", "finished"],
] as const)(
  "el Estado y el Tipo de un Anime: %s",
  (_case, leido, abierta, fichas, guardado, expected) => {
    const sitios = [av1, jk].map((one) =>
      fichas.some(({ sitio }) => sitio === one.sitio) ? fila("own", one) : sin("pending", one),
    );
    // Los dos, con la misma regla.
    const tipos = { airing: "series", finished: "ona" } as const;
    const dicho = (estado: keyof typeof tipos | undefined) => ({
      ...{ estado, tipo: estado && tipos[estado] },
    });
    const deAnime: FichasDeAnime = { sitios, episodios: [], ...dicho(guardado) };
    expect(dichoDeAnime(abierta.sitio, dicho(leido), deAnime)).toEqual(dicho(expected));
    // Mientras no se sabe qué Fichas tiene, lo que se leyó.
    expect(dichoDeAnime(abierta.sitio, dicho(leido), null)).toEqual(dicho(leido));
  },
);
