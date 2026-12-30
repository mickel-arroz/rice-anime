import {
  type IndiceDeVistos,
  sitiosSinCabecera,
  type TandaDeVistos,
  type VistoGuardado,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { open as openPc, type TestApi, wait } from "./testing-fichas.ts";

/* La lista "Vistos", de tanda en tanda. */

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

interface Anime {
  title?: string;
  tipo?: "series" | "movie" | null;
  estado?: "finished" | "airing";
  imageUrl?: string | null;
  calificacion?: number;
}

const open = async (api: TestApi, email?: string) => {
  const pc = await openPc(api, email);
  const dice = (
    ficha: string,
    { title = ficha, tipo = "series", estado = "finished", imageUrl = null }: Anime = {},
  ) =>
    pc.send("PUT", `/fichas/${ficha}`, {
      ...{ title, tipo, estado, imageUrl, description: null },
      episodios: [{ number: 1 }],
      listed: { count: 1, last: 1 },
    });
  const rate = async (method: "PUT" | "PATCH", ficha: string, calificacion: number) => {
    const response = await pc.send(method, `/vistos/${ficha}`, { calificacion });
    expect(response.status).toBe(200);
    return (await response.json()) as VistoGuardado;
  };
  return {
    ...pc,
    dice,
    /** Se lee en su Sitio y se marca, un rato después de lo anterior. */
    marcar: async (ficha: string, anime: Anime = {}) => {
      wait(60_000);
      expect((await dice(ficha, anime)).status).toBe(204);
      return rate("PUT", ficha, anime.calificacion ?? 4);
    },
    calificar: (ficha: string, calificacion: number) => rate("PATCH", ficha, calificacion),
    indice: () => pc.read<IndiceDeVistos>("/vistos"),
    /** Una tanda; `query` es lo que va tras `?`. */
    tanda: (query: string) => pc.read<TandaDeVistos>(`/vistos/tanda?${query}`),
    status: async (query: string) => (await pc.send("GET", `/vistos/tanda?${query}`)).status,
    /** El índice, si ya se tiene esa versión. */
    siCambio: async (version: number) =>
      api.app.request("/vistos", {
        headers: { authorization: `Bearer ${pc.token}`, "if-none-match": `"${version}"` },
      }),
  };
};
const setUp = async () => {
  // Con los Sitios de siempre, la versión de los Vistos cuenta desde 0.
  const api = await createTestApi({ conoce: sitiosSinCabecera.join() });
  return { api, pc: await open(api) };
};
type Pc = Awaited<ReturnType<typeof open>>;

const slugs = ({ vistos }: Pick<TandaDeVistos, "vistos">) => vistos.map(({ slug }) => slug);
/** Todas las tandas, de principio a fin, pidiendo cada una detrás de la anterior. */
async function bajar(pc: Pc, query: string) {
  const tandas = [await pc.tanda(query)];
  for (let last = tandas[0]; last && last.siguen > 0; last = tandas.at(-1)) {
    const { sitio, slug } = last.vistos.at(-1) ?? {};
    tandas.push(await pc.tanda(`${query}&despues=${sitio}/${slug}&version=${last.version}`));
  }
  return tandas;
}

test.each(["marked", "rated", "az"])(
  "por %s llegan de 20 en 20, sin repetir ni saltarse ninguno, y dicen cuántos siguen",
  async (orden) => {
    const { pc } = await setUp();
    for (let number = 0; number < 45; number++) {
      await pc.marcar(`animeav1/anime-${number}`, { calificacion: 1 + (number % 9) / 2 });
    }
    const tandas = await bajar(pc, `orden=${orden}`);
    expect(tandas.map(({ vistos, siguen }) => [vistos.length, siguen])).toEqual([
      [20, 20],
      [20, 5],
      [5, 0],
    ]);
    const all = tandas.flatMap(slugs);
    expect(new Set(all).size).toBe(45);
    if (orden === "marked") {
      expect(all).toEqual(Array.from({ length: 45 }, (_, index) => `anime-${44 - index}`));
    }
  },
  30_000,
);

const variados: [slug: string, anime: Anime][] = [
  ["karin", { title: "Karin", calificacion: 4 }],
  ["nandu", { title: "Ñandú", calificacion: 5, tipo: "movie" }],
  ["ajin", { title: "Ajin", calificacion: 2.5 }],
  ["angel", { title: "ángel", calificacion: 4 }],
  ["nube", { title: "Nube", calificacion: 4.5 }],
  ["zorro", { title: "¡Zorro!", calificacion: 3, tipo: null }],
  ["azul", { title: "AZUL", calificacion: 4 }],
];

test("se ordenan por nombre como en español, y los empates de la Calificación también", async () => {
  const { pc } = await setUp();
  for (const [slug, anime] of variados) await pc.marcar(`jkanime/${slug}`, anime);
  // La Ñ va tras la N, y ni las tildes ni las mayúsculas cambian el orden.
  const az = ["zorro", "ajin", "angel", "azul", "karin", "nube", "nandu"];
  expect(slugs(await pc.tanda("orden=az"))).toEqual(az);
  expect((await bajar(pc, "orden=az&cuantos=1")).flatMap(slugs)).toEqual(az);
  const rated = ["nandu", "nube", "angel", "azul", "karin", "zorro", "ajin"];
  expect(slugs(await pc.tanda("orden=rated"))).toEqual(rated);
  expect((await bajar(pc, "orden=rated&cuantos=2")).flatMap(slugs)).toEqual(rated);
});

test("los filtros miran todos los Vistos, y se combinan con el orden", async () => {
  const { pc } = await setUp();
  for (const [slug, anime] of variados) await pc.marcar(`jkanime/${slug}`, anime);
  for (const [query, expected] of [
    ["orden=marked&calificaciones=four", ["azul", "nube", "angel", "karin"]],
    ["orden=az&calificaciones=five,less", ["ajin", "nandu"]],
    ["orden=marked&calificaciones=three", ["zorro"]],
    ["orden=rated&tipos=movie", ["nandu"]],
    // De uno que no se sabe, no se puede decir que sea una serie.
    ["orden=marked&tipos=series,movie", ["azul", "nube", "angel", "ajin", "nandu", "karin"]],
    ["orden=az&calificaciones=four&tipos=movie", []],
  ] as const) {
    expect((await bajar(pc, `${query}&cuantos=1`)).flatMap(slugs)).toEqual(expected);
  }
});

test("el Tipo y el título son los del Anime, también desde su otra Ficha", async () => {
  const { pc } = await setUp();
  await pc.marcar("jkanime/karin", { title: "Zeta", tipo: "movie" });
  await pc.marcar("jkanime/bleach", { title: "Beta", tipo: "movie" });
  await pc.dice("animeav1/karin", { title: "Zeta", tipo: "series" });
  expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("paired");
  // El Sitio principal le cambia el nombre.
  await pc.dice("animeav1/karin", { title: "Alfa", tipo: "series" });

  expect((await pc.tanda("orden=az")).vistos).toMatchObject([
    { sitio: "animeav1", slug: "karin", title: "Alfa" },
    { sitio: "jkanime", slug: "bleach" },
  ]);
  expect(slugs(await pc.tanda("orden=marked&tipos=movie"))).toEqual(["bleach"]);
  const { version } = await pc.indice();
  for (const orden of ["az", "marked"]) {
    const despues = orden === "az" ? "animeav1/karin" : "jkanime/bleach";
    const [resto] = slugs(await pc.tanda(`orden=${orden}&despues=${despues}&version=${version}`));
    expect(resto).toBe(orden === "az" ? "bleach" : "karin");
  }
});

test("si algo cambió desde la tanda anterior, no se sigue desde ella", async () => {
  const { api, pc } = await setUp();
  for (const slug of ["a", "b", "c"]) await pc.marcar(`jkanime/${slug}`);
  const laptop = await open(api, pc.email);
  const { version } = await pc.tanda("orden=marked&cuantos=1");
  const siguiente = `orden=marked&cuantos=1&despues=jkanime/c&version=${version}`;
  expect(await pc.status(siguiente)).toBe(200);
  await laptop.calificar("jkanime/a", 1);
  expect(await pc.status(siguiente)).toBe(409);
});

test("la versión cambia con todo lo que cambia un Visto, y solo la de quien lo tiene", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await pc.marcar("jkanime/karin");
  await otro.marcar("jkanime/bleach");
  await pc.dice("animeav1/karin", { title: "jkanime/karin" });
  let { version } = await pc.indice();
  const deOtro = await otro.indice();
  const changes: [string, () => unknown][] = [
    ["calificar", () => pc.calificar("jkanime/karin", 2)],
    ["marcar otro", () => pc.marcar("jkanime/toriko")],
    ["quitar", () => pc.send("DELETE", "/vistos/jkanime/toriko")],
    ["volver a emisión", () => pc.dice("jkanime/karin", { estado: "airing" })],
    ["otro título", () => pc.dice("jkanime/karin", { estado: "airing", title: "Karin" })],
    [
      "otra portada",
      () =>
        pc.dice("jkanime/karin", {
          ...{ estado: "airing", title: "Karin" },
          imageUrl: "https://cdn.jkdesa.com/karin.jpg",
        }),
    ],
    [
      "emparejarlo",
      async () => {
        await pc.dice("animeav1/karin", { title: "Karin" });
        expect(await pc.pair("jkanime/karin", "animeav1/karin")).toBe("paired");
      },
    ],
    ["separarlo", () => pc.choose("animeav1/karin", "jkanime")],
  ];
  for (const [name, change] of changes) {
    expect((await pc.siCambio(version)).status, name).toBe(304);
    await change();
    const response = await pc.siCambio(version);
    expect(response.status, name).toBe(200);
    const indice = (await response.json()) as IndiceDeVistos;
    expect(indice.version, name).toBeGreaterThan(version);
    version = indice.version;
  }
  // Leer otra vez lo mismo no es un cambio.
  await pc.dice("animeav1/karin", { title: "Karin" });
  expect((await pc.siCambio(version)).status).toBe(304);
  expect(await otro.indice()).toEqual(deOtro);
});

test("también si el inicio de un Sitio dice otro Tipo o trae la portada que faltaba, y no si dice lo mismo", async () => {
  const { pc } = await setUp();
  await pc.marcar("animeav1/karin");
  const imageUrl = "https://cdn.animeav1.com/covers/1.jpg";
  const leer = async (tipo: string, imageUrl: string | null) => {
    wait(24 * 60 * 60_000);
    const ficha = { sitio: "animeav1", slug: "karin", title: "Karin" };
    for (const [method, path, body] of [
      ["POST", "/revision/lock"],
      [
        "PUT",
        "/revision/inicio",
        {
          ultimos: [{ ...ficha, number: 1, imageUrl: null }],
          nuevos: [{ ...ficha, imageUrl, tipo }],
        },
      ],
      ["POST", "/revision/end", { result: "completed" }],
    ] as const) {
      expect((await pc.send(method, path, body)).ok, path).toBe(true);
    }
  };
  let { version } = await pc.indice();
  for (const [tipo, image, isChange] of [
    ["series", null, false],
    ["movie", null, true],
    ["movie", imageUrl, true],
    ["movie", imageUrl, false],
  ] as const) {
    await leer(tipo, image);
    expect((await pc.siCambio(version)).status).toBe(isChange ? 200 : 304);
    ({ version } = await pc.indice());
  }
});

test("cada cambio propio dice en qué versión quedó: la siguiente, si nadie más cambió nada", async () => {
  const { pc } = await setUp();
  expect((await pc.indice()).version).toBe(0);
  expect((await pc.marcar("jkanime/karin")).version).toBe(1);
  expect((await pc.calificar("jkanime/karin", 2)).version).toBe(2);
  const quitado = await pc.send("DELETE", "/vistos/jkanime/karin");
  expect(await quitado.json()).toEqual({ version: 3, seguimiento: null });
  expect(await pc.indice()).toEqual({ version: 3, vistos: [] });
});

test("sin cambios, preguntar por ellos es un solo viaje, además del de la sesión", async () => {
  const { api, pc } = await setUp();
  const { version } = await pc.marcar("jkanime/karin");
  expect(await api.tripsOf(() => pc.siCambio(version))).toBe(2);
  expect(await api.tripsOf(() => pc.indice())).toBe(2);
  expect(await api.tripsOf(() => pc.tanda("orden=marked"))).toBe(3);
});

test("un Usuario solo ve los suyos, y lo que no vale se rechaza", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await otro.marcar("jkanime/karin");
  expect(await pc.tanda("orden=az")).toEqual({ version: 0, vistos: [], siguen: 0 });
  for (const query of [
    "",
    "orden=otro",
    "orden=az&tipos=nada",
    "orden=az&calificaciones=six",
    "orden=az&cuantos=0",
    "orden=az&cuantos=101",
    "orden=az&despues=jkanime/karin",
    "orden=az&despues=jkanime&version=0",
  ]) {
    expect(await pc.status(query), query).toBe(400);
  }
  expect((await api.app.request("/vistos/tanda?orden=az")).status).toBe(401);
});
