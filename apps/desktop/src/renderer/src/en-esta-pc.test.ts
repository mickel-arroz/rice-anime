import { expect, test } from "vitest";
import {
  type Fallida,
  noDescargas,
  pendientesEnEstaPc,
  type Terminada,
} from "../../shared/descargas.ts";
import {
  type EnEstaPcState,
  enColaCount,
  enEstaPc,
  fallidasAtendidas,
  firstOf,
  hasPendientes,
  lastDownloaded,
  pideAtencion,
  recientes,
  sinDescargaInfo,
  tallyText,
} from "./en-esta-pc.ts";

const karin = { sitio: "jkanime", slug: "karin", title: "Karin", startEpisodio: 1 } as const;
/** Un Anime con una sola Ficha. */
const solo = { ...karin, fichas: [{ sitio: "jkanime" as const, slug: "karin" }] };
const finishedAt = "2026-12-24T20:00:00.000Z";
const failed: Fallida = {
  ...{ status: "failed", attempts: 4, finishedAt },
  fallo: { reason: "network", sitios: [], path: null, saved: null },
};
const cancelled = { status: "cancelled", finishedAt } as const;
type Problem = "missing" | "changed" | null;
/** Un Episodio que bajó, y cómo está su archivo. */
const downloaded = (
  number: number,
  problem: Problem = null,
  last: Terminada["last"] = null,
): Terminada => ({
  ...{ ...karin, number, last },
  exitosa: {
    path: `D:\\Anime\\Karin\\${number}.mp4`,
    problem,
    alreadyOnDisk: false,
    origen: { sitio: "jkanime", videoServer: null },
    finishedAt,
    quitada: null,
  },
});
const apartado = (number: number) => ({
  ...{ ...karin, number },
  cause: { name: "verification", sitio: "jkanime" } as const,
  enPrincipal: "no-episodio" as const,
});
const never = (number: number, last: Terminada["last"]): Terminada => ({
  ...{ ...karin, number, exitosa: null, last },
});

test("de cada Episodio manda lo pendiente; después, el archivo que está bien, y si no, lo último", () => {
  const found = enEstaPc(karin, {
    current: { ...karin, number: 1, stage: { name: "verifying" } },
    cola: [
      { ...solo, episodios: [{ number: 2, isAgain: true, isRequested: true, readyAt: null }] },
    ],
    apartados: [apartado(11), { ...apartado(12), slug: "bleach" }],
    sinSitio: [
      { ...karin, number: 13 },
      { ...karin, number: 14, slug: "bleach" },
    ],
    emparejados: [],
    pausados: [],
    terminadas: [
      downloaded(1),
      downloaded(2),
      downloaded(3, null, failed),
      downloaded(4, "missing"),
      downloaded(5, "changed"),
      never(6, failed),
      never(7, cancelled),
      downloaded(8, "missing", failed),
      downloaded(9, "missing", cancelled),
      { ...downloaded(10), slug: "bleach" },
      { ...downloaded(11), sitio: "animeav1" },
    ],
  });
  const states = [...found.values()].map(({ number, state }) => [number, state]);

  expect(states).toEqual([
    [1, "downloading"],
    [2, "queued"],
    [11, "apart"],
    [13, "no-sitio"],
    [3, "downloaded"],
    [4, "missing"],
    [5, "changed"],
    [6, "failed"],
    [7, "cancelled"],
    [8, "failed"],
    [9, "cancelled"],
  ]);
  // En la cola cuentan también el que baja y los que están aparte.
  expect(enColaCount([...found.values()])).toBe(4);
  expect(found.get(3)).toMatchObject({ last: failed });
  expect(found.get(11)).toMatchObject({
    apartado: { cause: { name: "verification", sitio: "jkanime" } },
  });
});

test("le faltan los no especiales desde el de inicio que nunca bajaron aquí ni están en cola", () => {
  const enCola = (slug: string, number: number) => ({
    ...{ ...solo, slug },
    episodios: [{ number, isAgain: false, isRequested: false, readyAt: null }],
  });
  const fuentes = {
    current: { ...karin, number: 3, stage: { name: "verifying" } } as const,
    cola: [enCola("karin", 4), enCola("bleach", 2)],
    apartados: [apartado(10), { ...apartado(8), slug: "bleach" }],
    sinSitio: [{ ...karin, number: 11 }],
    emparejados: [],
    pausados: [],
    terminadas: [
      downloaded(5),
      downloaded(6, "missing", failed),
      never(7, failed),
      never(8, cancelled),
      { ...downloaded(9), slug: "bleach" },
      { ...downloaded(9), sitio: "animeav1" as const },
    ],
  };
  const numbers = [1, 2, 3, 4, 5, 5.5, 6, 7, 8, 9, 10, 11];

  const enTotal = { faltan: [2, 7, 8, 9], enCola: [3, 4, 10, 11] };
  expect(pendientesEnEstaPc(karin, numbers, 2, fuentes)).toEqual(enTotal);
  const nada = { faltan: [], enCola: [] };
  expect(pendientesEnEstaPc(karin, numbers, undefined, fuentes)).toEqual(nada);
  // Sin saber qué está en la cola tampoco se sabe qué falta; sí lo que baja y lo que espera.
  const sinCola = pendientesEnEstaPc(karin, numbers, 2, { ...fuentes, cola: null });
  expect(sinCola).toEqual({ faltan: [], enCola: [3, 10, 11] });
});

test("hay algo pendiente si algo baja, está en cola o está aparte", () => {
  const current = { ...karin, number: 3, stage: { name: "verifying" } } as const;
  const enCola = {
    ...solo,
    episodios: [{ number: 4, isAgain: false, isRequested: false, readyAt: null }],
  };

  const nothing = { current: null, cola: [], apartados: [], sinSitio: [] };
  expect(hasPendientes({ ...nothing, current, cola: null })).toBe(true);
  expect(hasPendientes({ ...nothing, cola: [enCola] })).toBe(true);
  expect(hasPendientes({ ...nothing, apartados: [apartado(1)] })).toBe(true);
  expect(hasPendientes({ ...nothing, sinSitio: [{ ...karin, number: 1 }] })).toBe(true);
  expect(hasPendientes(nothing)).toBe(false);
  // Todavía no se sabe.
  expect(hasPendientes({ ...nothing, cola: null })).toBe(false);
});

test("las fallidas de un Anime que ya no sigue no cuentan, salvo las que pidió sin seguirlo", () => {
  const followed = never(1, failed);
  const unfollowed = { ...never(2, failed), slug: "bleach" };
  const asked = { ...never(3, failed), slug: "naruto", startEpisodio: null };
  const again = { ...downloaded(4, null, failed), slug: "bleach" };
  const terminadas = [followed, unfollowed, asked, again];

  // El archivo que ya había bajado sigue ahí.
  expect(fallidasAtendidas(terminadas, [solo])).toEqual([
    followed,
    asked,
    { ...again, last: null },
  ]);
  // Todavía no se sabe qué sigue.
  expect(fallidasAtendidas(terminadas, null)).toEqual(terminadas);
});

test("lo último que bajó es lo que sigue en su sitio, aunque después fallara volver a bajar otro", () => {
  const at = (one: Terminada, finishedAt: string): Terminada => ({
    ...one,
    exitosa: one.exitosa && { ...one.exitosa, finishedAt },
  });
  const terminadas = [
    never(4, failed),
    at(downloaded(1, null, failed), "2026-12-24T18:00:00.000Z"),
    at(downloaded(3, "missing"), "2026-12-24T20:00:00.000Z"),
    at(downloaded(2), "2026-12-24T19:00:00.000Z"),
  ];
  expect(lastDownloaded(terminadas)?.number).toBe(2);
  // Uno que se encontró en el disco no bajó.
  const { exitosa, ...one } = downloaded(5);
  const encontrado = { ...one, exitosa: exitosa && { ...exitosa, alreadyOnDisk: true } };
  expect(lastDownloaded([at(encontrado, "2026-12-24T21:00:00.000Z"), ...terminadas])?.number).toBe(
    2,
  );
  expect(lastDownloaded([never(4, failed)])).toBeUndefined();
});

const all = (...states: EnEstaPcState[]) => states.map((state, number) => ({ number, state }));

test("cuenta lo que hay en esta PC", () => {
  expect(tallyText(all("downloaded", "downloaded", "queued", "failed", "missing"))).toBe(
    "2 descargados, 1 en cola, 1 falló",
  );
  expect(tallyText(all("downloaded", "apart", "queued", "apart", "failed"))).toBe(
    "1 descargado, 1 en cola, 2 te esperan, 1 falló",
  );
  expect(tallyText(all("downloaded"))).toBe("1 descargado");
  expect(tallyText(all("missing"))).toBe("");
});

test("se abre en lo que más atención pide", () => {
  const order: EnEstaPcState[] = ["failed", "missing"];
  expect(firstOf(all("downloaded", "missing", "failed"), order)?.number).toBe(2);
  expect(firstOf(all("downloaded"), order)).toBeUndefined();
});

test.each([
  [6.5, {}, "Los especiales no se descargan solos."],
  [6, { inicio: undefined }, "No sigues este Anime."],
  [6, {}, "Es anterior al 9, tu Episodio de inicio."],
  [
    6,
    { inicio: { number: 9, isSoloNuevos: true } },
    "Sigues solo los nuevos: lo ya publicado no se descarga.",
  ],
  [9, {}, "Salió antes de que esta PC empezara a descargar."],
  [9, { isDownloading: false }, "Esta PC no descarga sola."],
  [9, { isColaKnown: false }, "No pudimos comprobar qué le toca a esta PC."],
])("dice por qué no baja el %d con %o", (number, more, text) => {
  const context = {
    inicio: { number: 9, isSoloNuevos: false },
    ...{ isDownloading: true, isColaKnown: true },
    ...more,
  };
  expect(sinDescargaInfo(number, context).text).toBe(text);
});

/** Karin también en AnimeAV1, con otro título. */
const enAnimeAV1 = { sitio: "animeav1", slug: "chibi-vampire" } as const;
const lasDos = [enAnimeAV1, ...solo.fichas];

test("lo de un Anime con dos Fichas es de las dos, y cada uno conserva su fallo", () => {
  const sitios = [{ sitio: "animeav1", found: "unresponsive", servidores: 0 } as const];
  const otro = {
    ...failed,
    fallo: { ...failed.fallo, reason: "sitio-unresponsive", sitios } as const,
  };
  const fuentes = {
    ...noDescargas,
    emparejados: [lasDos],
    current: { ...karin, number: 4, stage: { name: "verifying" } } as const,
    cola: [
      {
        ...{ ...solo, ...enAnimeAV1, fichas: lasDos },
        episodios: [{ number: 5, isAgain: false, isRequested: false, readyAt: null }],
      },
    ],
    apartados: [apartado(3)],
    terminadas: [
      downloaded(1),
      never(2, failed),
      { ...never(6, otro), ...enAnimeAV1 },
      { ...never(7, failed), slug: "bleach" },
    ],
  };
  for (const ficha of lasDos) {
    const found = [...enEstaPc(ficha, fuentes).values()];
    expect(found.map(({ number, state }) => [number, state])).toEqual([
      [4, "downloading"],
      [5, "queued"],
      [3, "apart"],
      [1, "downloaded"],
      [2, "failed"],
      [6, "failed"],
    ]);
    expect(found.slice(-2)).toMatchObject([{ last: failed }, { last: otro }]);
    expect(pendientesEnEstaPc(ficha, [1, 2, 3, 4, 5, 6, 7], 1, fuentes).faltan).toEqual([2, 6, 7]);
  }
});

test("lo que falló en una Ficha cuenta mientras siga el Anime, sea por cuál sea", () => {
  const terminadas = [never(1, failed)];
  expect(fallidasAtendidas(terminadas, [{ fichas: lasDos }])).toEqual(terminadas);
  expect(fallidasAtendidas(terminadas, [{ fichas: [enAnimeAV1] }])).toEqual([]);
});

test("el Detalle se abre en lo que pide atención, y un video que se borró no la pide", () => {
  expect(pideAtencion(all("downloaded", "missing", "queued", "cancelled"))).toBeUndefined();
  expect(pideAtencion(all("missing", "changed"))?.number).toBe(1);
  expect(pideAtencion(all("downloading", "failed", "apart"))?.number).toBe(2);
});

test("una de la cola en pausa lo dice, y sigue contando como que está en la cola", () => {
  const enCola = (number: number) => ({
    number,
    isAgain: false,
    isRequested: false,
    readyAt: null,
  });
  const all = [
    ...enEstaPc(karin, {
      ...noDescargas,
      cola: [{ ...solo, episodios: [enCola(1), enCola(2)] }],
      pausados: [{ ...karin, number: 2 }],
    }).values(),
  ];
  expect(all).toEqual([
    { number: 1, state: "queued", readyAt: null },
    { number: 2, state: "paused" },
  ]);
  expect(enColaCount(all)).toBe(2);
  expect(tallyText(all)).toBe("1 en cola, 1 en pausa");
});

test("en Descargas sale lo que terminó en los últimos 7 días, contando desde lo último de cada Episodio", () => {
  const now = new Date("2026-12-31T20:00:00.000Z");
  const old = "2026-12-24T19:59:59.000Z";
  const at = (one: Terminada, finishedAt: string): Terminada => ({
    ...one,
    exitosa: one.exitosa && { ...one.exitosa, finishedAt },
  });
  const terminadas = [
    downloaded(1),
    at(downloaded(2), old),
    // Hace mucho que bajó, y volver a descargarlo falló hace poco.
    at(downloaded(3, null, failed), "2026-11-01T00:00:00.000Z"),
    never(4, failed),
    never(5, { ...failed, finishedAt: old }),
    never(6, { ...cancelled, finishedAt: old }),
  ];
  expect(recientes(terminadas, now).map(({ number }) => number)).toEqual([1, 3, 4]);
});
