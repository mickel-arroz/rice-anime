import {
  type AnimeEnCola,
  type FichaUpload,
  hasFicha,
  type IndiceDeVistos,
  sitiosSinCabecera,
  type TandaDeVistos,
  type VistoQuitado,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { solicitud, visto } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";
import { open as openPc, type TestApi, upTo, wait } from "./testing-fichas.ts";

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

const imageUrl = "https://cdn.animeav1.com/covers/1.jpg";

/** Un Dispositivo que marca Animes como Vistos. */
const open = async (api: TestApi, email?: string) => {
  const pc = await openPc(api, email);
  return {
    ...pc,
    /** Alguien leyó esa Ficha en su Sitio, que dice que está así. */
    dice: async (ficha: string, estado: FichaUpload["estado"], numbers = upTo(12)) => {
      const { status } = await pc.send("PUT", `/fichas/${ficha}`, {
        ...{ title: "Karin", description: null, tipo: "series", estado },
        imageUrl: ficha.startsWith("animeav1/") ? imageUrl : null,
        episodios: numbers.map((number) => ({ number })),
        listed: { count: numbers.length, last: numbers.at(-1) ?? null },
      });
      expect(status).toBe(204);
    },
    /** Lo marca. Devuelve el estado de la respuesta. */
    mark: async (ficha: string, calificacion: unknown = 4.5) =>
      (await pc.send("PUT", `/vistos/${ficha}`, { calificacion })).status,
    /** Cambia la Calificación. Devuelve el estado de la respuesta. */
    rate: async (ficha: string, calificacion: unknown) =>
      (await pc.send("PATCH", `/vistos/${ficha}`, { calificacion })).status,
    /** "Ya lo terminé". Devuelve el estado de la respuesta. */
    terminar: async (ficha: string) => (await pc.send("POST", `/vistos/${ficha}/terminado`)).status,
    /** Le quita la marca. Devuelve el Seguimiento con el que queda, o `null`. */
    unmark: async (ficha: string) => {
      const response = await pc.send("DELETE", `/vistos/${ficha}`);
      expect(response.status).toBe(200);
      return ((await response.json()) as VistoQuitado).seguimiento;
    },
    /** Los de la lista, con lo que dice de cada uno el índice, que tiene los mismos. */
    vistos: async () => {
      const { vistos } = await pc.read<TandaDeVistos>("/vistos/tanda?orden=marked&cuantos=100");
      const indice = (await pc.read<IndiceDeVistos>("/vistos")).vistos;
      expect(indice).toHaveLength(vistos.length);
      return vistos.map((one) => ({
        ...one,
        ...indice.find(({ fichas: [first] }) => first && hasFicha(one, first)),
      }));
    },
    /** La cola con todo: qué se pidió a mano y qué se vuelve a descargar. */
    colaEntera: () => pc.read<AnimeEnCola[]>("/descargas"),
    setDownloads: (enabled: boolean) => pc.send("PUT", "/dispositivo/descarga", { enabled }),
    /** Alguien completa una Revisión. */
    revise: async () => {
      // Ya toca otra.
      wait(24 * 60 * 60_000);
      const ultimos = [
        { sitio: "jkanime", slug: "toriko", title: "Toriko", number: 1, imageUrl: null },
      ];
      for (const [method, path, body] of [
        ["POST", "/revision/lock"],
        ["PUT", "/revision/inicio", { ultimos, nuevos: [] }],
        ["POST", "/revision/end", { result: "completed" }],
      ] as const) {
        expect((await pc.send(method, path, body)).ok).toBe(true);
      }
      wait();
    },
  };
};

/** Karin, finalizado en AnimeAV1. */
async function setUp() {
  // Con los Sitios de siempre, la versión de los Vistos cuenta desde 0.
  const api = await createTestApi({ conoce: sitiosSinCabecera.join() });
  const pc = await open(api);
  await pc.dice("animeav1/karin", "finished");
  return { api, pc };
}

test("marcar uno que se sigue lo pasa de los Seguimientos a los Vistos, con su Calificación y su Episodio de inicio", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 3);
  expect(await pc.vistos()).toEqual([]);
  wait();
  const markedAt = new Date().toISOString();

  const response = await pc.send("PUT", "/vistos/animeav1/karin", { calificacion: 4.5 });

  expect(response.status).toBe(200);
  const marked = {
    fichas: [{ sitio: "animeav1", slug: "karin" }],
    ...{ calificacion: 4.5, markedAt, startEpisodio: 3 },
  };
  expect(await response.json()).toEqual({ version: 1, visto: marked });
  expect(await pc.vistos()).toEqual([
    {
      ...{ ...marked, sitio: "animeav1", slug: "karin" },
      ...{ title: "Karin", imageUrl, tipo: "series", estado: "finished" },
    },
  ]);
  expect(await pc.seguimientos()).toEqual([]);
});

test("se marca uno que no se sigue, y entonces no hay Episodio de inicio al que volver", async () => {
  const { pc } = await setUp();
  expect(await pc.mark("animeav1/karin", 1)).toBe(200);
  const [marked] = await pc.vistos();
  expect(marked).toMatchObject({ calificacion: 1 });
  expect(marked).not.toHaveProperty("startEpisodio");
});

test("repetirlo, incluso a la vez, no lo duplica, y no olvida desde qué Episodio se seguía ni cuándo se marcó", async () => {
  const { api, pc } = await setUp();
  await pc.follow("animeav1/karin", 3);
  const [{ createdAt } = { createdAt: "" }] = await pc.seguimientos();
  wait();
  expect(await Promise.all([pc.mark("animeav1/karin", 4), pc.mark("animeav1/karin", 4)])).toEqual([
    200, 200,
  ]);
  const [first] = await pc.vistos();
  wait();
  expect(await pc.mark("animeav1/karin", 2.5)).toBe(200);

  expect(await pc.vistos()).toEqual([{ ...first, calificacion: 2.5, startEpisodio: 3 }]);
  // La fecha del Seguimiento también se guarda: con ella volvería a "Estoy viendo".
  const [row] = await api.db.select().from(visto);
  expect(row?.followedAt?.toISOString()).toBe(createdAt);
});

test("si se volvió a seguir, marcarlo otra vez guarda el nuevo Episodio de inicio", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 3);
  await pc.mark("animeav1/karin");
  await pc.follow("animeav1/karin", 7);
  // Seguirlo de nuevo no le quita la marca.
  expect(await pc.vistos()).toHaveLength(1);

  await pc.mark("animeav1/karin");

  expect(await pc.vistos()).toMatchObject([{ startEpisodio: 7 }]);
  expect(await pc.seguimientos()).toEqual([]);
});

test("al terminarlo otra vez pasa a recién marcado, y repetirlo no lo mueve más", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/bleach", "finished");
  await pc.mark("animeav1/karin", 3);
  wait();
  await pc.mark("jkanime/bleach");
  wait();
  await pc.follow("animeav1/karin");
  wait();
  const markedAt = new Date().toISOString();
  await pc.mark("animeav1/karin", 3);
  wait();
  await pc.mark("animeav1/karin", 3);

  const all = await pc.vistos();
  expect(all.map(({ slug }) => slug)).toEqual(["karin", "bleach"]);
  expect(all[0]).toMatchObject({ calificacion: 3, markedAt });
});

test("Ya lo terminé conserva la Calificación que tenga, aunque la cambiara otro Dispositivo, y pasa a recién marcado", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 3);
  await pc.mark("animeav1/karin", 3);
  await pc.follow("animeav1/karin", 7);
  await pc.rate("animeav1/karin", 5);
  wait();
  const markedAt = new Date().toISOString();

  const response = await pc.send("POST", "/vistos/animeav1/karin/terminado");

  expect(response.status).toBe(200);
  const fichas = [{ sitio: "animeav1", slug: "karin" }];
  expect(await response.json()).toEqual({
    version: 3,
    visto: { fichas, calificacion: 5, markedAt, startEpisodio: 7 },
  });
  expect(await pc.seguimientos()).toEqual([]);

  // Repetirlo no cambia nada: ya no se sigue.
  const finished = await pc.vistos();
  wait();
  expect(await pc.terminar("animeav1/karin")).toBe(200);
  expect(await pc.vistos()).toEqual(finished);
});

test("Ya lo terminé vale desde cualquiera de sus Fichas", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.mark("animeav1/karin", 2);
  await pc.pair("animeav1/karin", "jkanime/karin");
  await pc.follow("jkanime/karin", 4);
  expect(await pc.terminar("jkanime/karin")).toBe(200);
  expect(await pc.vistos()).toMatchObject([{ calificacion: 2, startEpisodio: 4 }]);
  expect(await pc.seguimientos()).toEqual([]);
});

test("si otro Dispositivo le quitó la marca, Ya lo terminé falla: no lo marca, y se sigue viendo", async () => {
  const { pc } = await setUp();
  await pc.mark("animeav1/karin", 3);
  await pc.follow("animeav1/karin", 7);
  await pc.unmark("animeav1/karin");

  expect(await pc.terminar("animeav1/karin")).toBe(404);

  expect(await pc.vistos()).toEqual([]);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 7 }]);
});

test("si volvió a emisión, Ya lo terminé no hace nada", async () => {
  const { pc } = await setUp();
  await pc.mark("animeav1/karin", 3);
  await pc.follow("animeav1/karin", 7);
  await pc.dice("animeav1/karin", "airing");
  const before = await pc.vistos();
  wait();
  expect(await pc.terminar("animeav1/karin")).toBe(409);
  expect(await pc.vistos()).toEqual(before);
  expect(await pc.seguimientos()).toMatchObject([{ startEpisodio: 7 }]);
});

test("dejar de verlo no le quita la marca", async () => {
  const { pc } = await setUp();
  await pc.mark("animeav1/karin", 3);
  const marked = await pc.vistos();
  await pc.follow("animeav1/karin");
  expect((await pc.send("DELETE", "/seguimientos/animeav1/karin")).ok).toBe(true);
  expect(await pc.seguimientos()).toEqual([]);
  expect(await pc.vistos()).toEqual(marked);
});

test("cambiar la Calificación solo cambia eso, aunque lo vea otra vez o vuelva a emisión", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 3);
  await pc.mark("animeav1/karin", 4);
  const [marked] = await pc.vistos();
  await pc.follow("animeav1/karin", 7);
  const seguimientos = await pc.seguimientos();
  await pc.dice("animeav1/karin", "airing");
  wait();

  const response = await pc.send("PATCH", "/vistos/animeav1/karin", { calificacion: 2.5 });

  expect(response.status).toBe(200);
  const changed = { ...marked, estado: "airing", calificacion: 2.5 };
  const { fichas, calificacion, markedAt, startEpisodio } = changed;
  expect(((await response.json()) as { visto: unknown }).visto).toEqual({
    ...{ fichas, calificacion, markedAt, startEpisodio },
  });
  expect(await pc.vistos()).toEqual([changed]);
  expect(await pc.seguimientos()).toMatchObject(
    seguimientos.map(({ slug, startEpisodio, createdAt }) => ({ slug, startEpisodio, createdAt })),
  );
  // Repetirlo da lo mismo.
  expect(await pc.rate("animeav1/karin", 2.5)).toBe(200);
  expect(await pc.vistos()).toEqual([changed]);
});

test("se cambia desde cualquiera de sus Fichas, y cuenta la que se acaba de cambiar", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.mark("animeav1/karin", 2);
  wait();
  await pc.mark("jkanime/karin", 5);
  await pc.pair("animeav1/karin", "jkanime/karin");
  wait();
  expect(await pc.rate("animeav1/karin", 1.5)).toBe(200);
  expect(await pc.vistos()).toMatchObject([{ calificacion: 1.5 }]);
});

test("cambiar la de uno que no es Visto falla, y no lo marca", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await otro.mark("animeav1/karin", 4);
  expect(await pc.rate("animeav1/karin", 1)).toBe(404);
  expect(await pc.rate("animeav1/bleach", 1)).toBe(404);
  expect(await pc.vistos()).toEqual([]);
  expect(await otro.vistos()).toMatchObject([{ calificacion: 4 }]);
});

test("vale para todas las Fichas del Anime: quita el Seguimiento de cualquiera, y no hay un Visto por cada una", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.follow("jkanime/karin", 2);
  wait();
  await pc.follow("animeav1/karin", 5);
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");

  expect(await pc.mark("jkanime/karin", 3)).toBe(200);
  expect(await pc.seguimientos()).toEqual([]);
  expect(await pc.mark("animeav1/karin", 4)).toBe(200);

  expect(await pc.vistos()).toMatchObject([
    {
      ...{ sitio: "animeav1", calificacion: 4 },
      // El más antiguo de los dos.
      startEpisodio: 2,
      fichas: [
        { sitio: "animeav1", slug: "karin" },
        { sitio: "jkanime", slug: "karin" },
      ],
    },
  ]);
});

test("de dos Fichas marcadas antes de emparejarse, cuenta la que se calificó más tarde", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.mark("animeav1/karin", 2);
  wait();
  await pc.mark("jkanime/karin", 5);
  await pc.pair("animeav1/karin", "jkanime/karin");

  expect(await pc.vistos()).toMatchObject([{ sitio: "animeav1", calificacion: 5 }]);
});

test.each([
  ["en emisión", "airing", upTo(12)],
  ["sin Estado", null, upTo(12)],
  ["sin Episodios", "finished", []],
] as const)("uno %s no se puede marcar, y se sigue viendo", async (_case, estado, numbers) => {
  const { pc } = await setUp();
  await pc.dice("jkanime/bleach", estado, [...numbers]);
  await pc.follow("jkanime/bleach");

  expect(await pc.mark("jkanime/bleach")).toBe(409);

  expect(await pc.vistos()).toEqual([]);
  expect(await pc.seguimientos()).toHaveLength(1);
});

test("el Estado es el del Anime: manda el Sitio principal, aunque se marque desde la otra Ficha", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "airing");
  await pc.pair("animeav1/karin", "jkanime/karin");
  expect(await pc.mark("jkanime/karin")).toBe(200);

  // Si vuelve a emitirse, lo marcado sigue ahí.
  await pc.dice("animeav1/karin", "airing");
  expect(await pc.vistos()).toMatchObject([{ estado: "airing", calificacion: 4.5 }]);
  expect(await pc.mark("jkanime/karin", 1)).toBe(409);
  expect(await pc.vistos()).toMatchObject([{ calificacion: 4.5 }]);
});

test.each([0, 0.5, 5.5, 3.2, -1, "4", null])(
  "rechaza %j como Calificación",
  async (calificacion) => {
    const { pc } = await setUp();
    expect(await pc.mark("animeav1/karin", calificacion)).toBe(400);
    expect(await pc.vistos()).toEqual([]);
    await pc.mark("animeav1/karin", 4);
    expect(await pc.rate("animeav1/karin", calificacion)).toBe(400);
    expect(await pc.vistos()).toMatchObject([{ calificacion: 4 }]);
  },
);

test("la base misma impide una Calificación que no vale", async () => {
  const { api, pc } = await setUp();
  await pc.mark("animeav1/karin");
  for (const calificacion of [0.5, 5.5, 3.2]) {
    await expect(api.db.update(visto).set({ calificacion })).rejects.toThrow();
  }
  for (const calificacion of [1, 1.5, 5]) await api.db.update(visto).set({ calificacion });
});

test("no se puede marcar un Anime que no está en el Catálogo, ni con un slug inválido", async () => {
  const { pc } = await setUp();
  expect(await pc.mark("animeav1/bleach")).toBe(404);
  expect(await pc.mark("animeav1/a.b")).toBe(400);
});

test("un Usuario no ve ni cambia lo de otro, y lo suyo llega a sus otros Dispositivos", async () => {
  const { api, pc } = await setUp();
  await pc.follow("animeav1/karin");
  const otro = await open(api);
  await otro.follow("animeav1/karin");
  await pc.mark("animeav1/karin", 4);

  expect(await otro.vistos()).toEqual([]);
  expect(await otro.seguimientos()).toHaveLength(1);
  await otro.mark("animeav1/karin", 1);
  expect(await pc.vistos()).toMatchObject([{ calificacion: 4 }]);

  const laptop = await open(api, pc.email);
  expect(await laptop.vistos()).toEqual(await pc.vistos());
});

test("los Vistos van del más reciente al más antiguo", async () => {
  const { pc } = await setUp();
  for (const ficha of ["jkanime/bleach", "animeav1/karin", "jkanime/toriko"]) {
    await pc.dice(ficha, "finished");
    wait();
    await pc.mark(ficha);
  }
  expect((await pc.vistos()).map(({ slug }) => slug)).toEqual(["toriko", "karin", "bleach"]);
});

test("sin sesión responde 401 y no cambia nada", async () => {
  const { api, pc } = await setUp();
  const body = JSON.stringify({ calificacion: 5 });
  expect((await api.app.request("/vistos")).status).toBe(401);
  for (const method of ["PUT", "PATCH", "DELETE"]) {
    const response = await api.app.request("/vistos/animeav1/karin", { method, body });
    expect(response.status).toBe(401);
  }
  expect(await pc.vistos()).toEqual([]);
});

/* Lo que estaba en la Cola termina de bajar. */

test("lo que estaba en la cola sigue ahí al marcarlo, en el mismo orden, y ya no depende de seguirlo", async () => {
  const { pc } = await setUp();
  await pc.dice("animeav1/bleach", "finished", [1, 2]);
  await pc.dice("animeav1/toriko", "finished", [1]);
  for (const slug of ["toriko", "karin", "bleach"]) await pc.follow(`animeav1/${slug}`);
  const antes = [
    "animeav1/bleach 1, 2",
    `animeav1/karin ${upTo(12).join(", ")}`,
    "animeav1/toriko 1",
  ];
  expect(await pc.cola()).toEqual(antes);

  expect(await pc.mark("animeav1/karin")).toBe(200);

  expect(await pc.cola()).toEqual(antes);
  const karin = (await pc.colaEntera()).find(({ slug }) => slug === "karin");
  expect(karin?.startEpisodio).toBeNull();
  expect(karin?.episodios.every(({ isRequested }) => isRequested)).toBe(true);
  // Lo que salga después ya no le toca.
  wait();
  await pc.dice("animeav1/karin", "finished", upTo(13));
  expect(await pc.cola()).toEqual(antes);
});

test("no vuelve a pedir lo que ya bajó, falló o se canceló, ni lo anterior al Episodio de inicio, ni un especial", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/bleach", "finished", [...upTo(7), 7.5]);
  await pc.follow("jkanime/bleach", 2);
  wait();
  await pc.finish("jkanime/bleach", 2, "completed");
  await pc.finish("jkanime/bleach", 3, "cancelled");
  await pc.finish("jkanime/bleach", 4, "failed");
  expect(await pc.cola()).toEqual(["jkanime/bleach 5, 6, 7"]);
  wait();

  await pc.mark("jkanime/bleach");

  expect(await pc.cola()).toEqual(["jkanime/bleach 5, 6, 7"]);
  wait();
  await pc.revise();
  expect(await pc.cola()).toEqual(["jkanime/bleach 5, 6, 7"]);
});

test("uno que falla después de marcarlo espera a Reintentar, y no vuelve tras cada Revisión", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 11);
  // Ya había fallado, y la Revisión lo devolvió a la cola.
  await pc.finish("animeav1/karin", 11, "failed");
  wait();
  await pc.revise();
  expect(await pc.cola()).toEqual(["animeav1/karin 11, 12"]);
  await pc.mark("animeav1/karin");
  expect(await pc.cola()).toEqual(["animeav1/karin 11, 12"]);
  wait();

  await pc.finish("animeav1/karin", 11, "failed");
  await pc.finish("animeav1/karin", 12, "completed");
  wait();
  await pc.revise();
  expect(await pc.cola()).toEqual([]);

  expect(await pc.ask("animeav1/karin", 11, "retry")).toBe(204);
  expect(await pc.cola()).toEqual(["animeav1/karin 11"]);
});

test("las que ya eran Solicitudes se conservan, también si habían fallado y volvieron a la cola", async () => {
  const { api, pc } = await setUp();
  await pc.follow("animeav1/karin", 11);
  await pc.finish("animeav1/karin", 11, "completed");
  wait();
  // Una de antes del inicio, uno que ya bajó, y uno que se pidió, falló y volvió con la Revisión.
  await pc.askSueltos("animeav1/karin", [1]);
  await pc.ask("animeav1/karin", 11, "redownload");
  await pc.finish("animeav1/karin", 12, "failed");
  wait();
  await pc.ask("animeav1/karin", 12, "retry");
  wait();
  await pc.finish("animeav1/karin", 12, "failed");
  wait();
  await pc.revise();
  const antes = await pc.colaEntera();
  expect(await pc.cola()).toEqual(["animeav1/karin 1, 11, 12"]);
  const pedidas = async () =>
    (await api.db.select().from(solicitud)).filter(({ number }) => number !== 12);
  const antesPedidas = await pedidas();

  await pc.mark("animeav1/karin");

  expect((await pc.colaEntera())[0]?.episodios).toEqual(antes[0]?.episodios);
  expect(await pedidas()).toEqual(antesPedidas);
});

test("cada Dispositivo que descarga conserva lo suyo; el que no, el desvinculado y el de otro Usuario no reciben nada", async () => {
  const { api, pc } = await setUp();
  const laptop = await open(api, pc.email);
  const manual = await open(api, pc.email);
  await manual.setDownloads(false);
  const viejo = await open(api, pc.email);
  const otro = await open(api);
  await pc.follow("animeav1/karin", 11);
  await otro.follow("animeav1/karin", 12);
  await laptop.finish("animeav1/karin", 11, "completed");
  expect((await pc.send("DELETE", `/dispositivos/${viejo.id}`)).ok).toBe(true);
  wait();

  await laptop.mark("animeav1/karin");

  expect(await pc.cola()).toEqual(["animeav1/karin 11, 12"]);
  expect(await laptop.cola()).toEqual(["animeav1/karin 12"]);
  expect(await manual.cola()).toEqual([]);
  const recibieron = new Set(
    (await api.db.select().from(solicitud)).map((one) => one.dispositivoId),
  );
  expect(recibieron).toEqual(new Set([pc.id, laptop.id]));
  expect((await otro.colaEntera())[0]?.episodios).toMatchObject([
    { number: 12, isRequested: false },
  ]);
});

test("funciona con cientos de Episodios repartidos en dos Fichas, y se marca desde cualquiera", async () => {
  const { pc } = await setUp();
  // De 200 en 200, que es lo que cabe en una petición.
  for (const last of [200, 400, 600]) {
    const numbers = upTo(last).slice(-200);
    if (last <= 400) await pc.dice("animeav1/karin", "finished", numbers);
    await pc.dice("jkanime/karin", "finished", numbers);
  }
  await pc.follow("jkanime/karin");
  expect(await pc.choose("jkanime/karin", "animeav1/karin")).toBeLessThan(300);
  const antes = await pc.cola();
  const deJkanime = upTo(600).slice(400);
  expect(antes).toEqual([
    `animeav1/karin ${upTo(400).join(", ")}`,
    `jkanime/karin ${deJkanime.join(", ")}`,
  ]);

  expect(await pc.mark("jkanime/karin")).toBe(200);

  expect(await pc.cola()).toEqual(antes);
  // Repetirlo tampoco cambia nada.
  wait();
  expect(await pc.mark("animeav1/karin", 2)).toBe(200);
  expect(await pc.cola()).toEqual(antes);
});

test("si no se puede marcar, no se pide nada; y Dejar de ver sigue quitándolos de la cola", async () => {
  const { api, pc } = await setUp();
  await pc.dice("jkanime/bleach", "airing", [1, 2]);
  await pc.follow("jkanime/bleach");
  expect(await pc.mark("jkanime/bleach")).toBe(409);
  expect(await api.db.select().from(solicitud)).toEqual([]);
  await pc.unfollow("jkanime/bleach");
  expect(await pc.cola()).toEqual([]);

  await pc.follow("animeav1/karin", 12);
  await pc.mark("animeav1/karin");
  expect(await pc.cola()).toEqual(["animeav1/karin 12"]);
  await pc.unfollow("animeav1/karin");
  expect(await pc.cola()).toEqual([]);
});

/* Quitar la marca: como si nunca la hubiera puesto. */

test("quitar la marca de uno que se seguía lo devuelve a los Seguimientos como estaba", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 3);
  const [antes] = await pc.seguimientos();
  wait();
  await pc.mark("animeav1/karin");
  wait();

  expect(await pc.unmark("animeav1/karin")).toEqual(antes);

  expect(await pc.vistos()).toEqual([]);
  // Con su Episodio de inicio y su fecha, que es su lugar en la lista.
  expect(await pc.seguimientos()).toEqual([antes]);
  // La Calificación también se fue.
  await pc.mark("animeav1/karin", 1);
  expect(await pc.vistos()).toMatchObject([{ calificacion: 1 }]);
});

test("quitar la de uno que no se seguía no lo pone en los Seguimientos", async () => {
  const { pc } = await setUp();
  await pc.mark("animeav1/karin");
  expect(await pc.unmark("animeav1/karin")).toBeNull();
  expect(await pc.vistos()).toEqual([]);
  expect(await pc.seguimientos()).toEqual([]);
});

test("si lo ve otra vez, quitar la marca no cambia su Seguimiento, tampoco desde otra Ficha", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.follow("animeav1/karin", 3);
  await pc.mark("animeav1/karin");
  await pc.pair("animeav1/karin", "jkanime/karin");
  wait();
  await pc.follow("jkanime/karin", 7);
  const antes = await pc.seguimientos();
  wait();

  expect(await pc.unmark("animeav1/karin")).toEqual(antes[0]);

  expect(antes).toMatchObject([{ startEpisodio: 7 }]);
  expect(await pc.seguimientos()).toEqual(antes);
  expect(await pc.vistos()).toEqual([]);
});

test("se quita desde cualquiera de sus Fichas, y también si volvió a emisión", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.follow("animeav1/karin", 3);
  await pc.mark("animeav1/karin");
  await pc.pair("animeav1/karin", "jkanime/karin");
  await pc.dice("animeav1/karin", "airing");

  expect(await pc.unmark("jkanime/karin")).toMatchObject({ startEpisodio: 3, estado: "airing" });
  expect(await pc.vistos()).toEqual([]);
});

test("lo que salió mientras era Visto baja al quitar la marca, y lo que ya bajó no vuelve a bajar", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 10);
  await pc.finish("animeav1/karin", 10, "completed");
  wait();
  await pc.mark("animeav1/karin");
  wait();
  // Estaba en la cola al marcarlo, y terminó de bajar.
  await pc.finish("animeav1/karin", 11, "completed");
  await pc.finish("animeav1/karin", 12, "cancelled");
  wait();
  await pc.dice("animeav1/karin", "airing", upTo(14));
  expect(await pc.cola()).toEqual([]);
  wait();

  await pc.unmark("animeav1/karin");

  expect(await pc.cola()).toEqual(["animeav1/karin 13, 14"]);
  expect((await pc.colaEntera())[0]?.startEpisodio).toBe(10);
});

test("quitarla con Episodios en la cola los deja una sola vez, y Dejar de ver los saca", async () => {
  const { pc } = await setUp();
  await pc.follow("animeav1/karin", 11);
  await pc.mark("animeav1/karin");
  await pc.unmark("animeav1/karin");
  expect(await pc.cola()).toEqual(["animeav1/karin 11, 12"]);
  await pc.unfollow("animeav1/karin");
  expect(await pc.cola()).toEqual([]);
});

test("repetirlo, incluso a la vez, no hace nada más", async () => {
  const { pc } = await setUp();
  // Sin nada que quitar.
  expect(await pc.unmark("animeav1/karin")).toBeNull();
  expect(await pc.unmark("animeav1/bleach")).toBeNull();
  await pc.follow("animeav1/karin", 3);
  const antes = await pc.seguimientos();
  await pc.mark("animeav1/karin");

  expect(await Promise.all([pc.unmark("animeav1/karin"), pc.unmark("animeav1/karin")])).toEqual([
    antes[0],
    antes[0],
  ]);
  expect(await pc.seguimientos()).toEqual(antes);

  // Lo que haga después ya no depende de la marca.
  await pc.unfollow("animeav1/karin");
  expect(await pc.unmark("animeav1/karin")).toBeNull();
  expect(await pc.seguimientos()).toEqual([]);
});

test("un Usuario solo quita la suya, y no vale un slug inválido", async () => {
  const { api, pc } = await setUp();
  const otro = await open(api);
  await otro.follow("animeav1/karin", 3);
  await otro.mark("animeav1/karin", 2);
  await pc.mark("animeav1/karin");

  expect(await pc.unmark("animeav1/karin")).toBeNull();

  expect(await otro.vistos()).toMatchObject([{ calificacion: 2 }]);
  expect(await pc.seguimientos()).toEqual([]);
  expect((await pc.send("DELETE", "/vistos/animeav1/a.b")).status).toBe(400);
});

/* Un Anime, un Visto: emparejar sus Fichas o corregirlas no pierde la marca. */

/**
 * Karin, marcado por separado en los dos Sitios y después emparejado. En jkanime se seguía desde antes, y en
 * AnimeAV1 se calificó más tarde.
 */
async function setUpDosVistos() {
  const { api, pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.follow("jkanime/karin", 2);
  const [masAntiguo] = await pc.seguimientos();
  wait();
  await pc.follow("animeav1/karin", 5);
  wait();
  await pc.mark("jkanime/karin", 2);
  wait();
  await pc.mark("animeav1/karin", 4);
  expect(await pc.vistos()).toHaveLength(2);
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  wait();
  return { api, pc, masAntiguo };
}

test("dos Vistos del mismo Anime se ven como uno, que dice el Episodio de inicio con el que de verdad vuelve", async () => {
  const { pc, masAntiguo } = await setUpDosVistos();
  expect(await pc.vistos()).toMatchObject([{ calificacion: 4, startEpisodio: 2 }]);

  const followed = await pc.unmark("animeav1/karin");

  expect(followed).toMatchObject({ startEpisodio: 2, createdAt: masAntiguo?.createdAt });
  expect(await pc.vistos()).toEqual([]);
  expect(await pc.seguimientos()).toEqual([followed]);
  // Se borraron los dos: separarlas no enseña ninguno, y repetirlo no hace nada más.
  expect(await pc.unmark("jkanime/karin")).toEqual(followed);
  await pc.choose("animeav1/karin", "jkanime");
  expect(await pc.vistos()).toEqual([]);
});

test("con dos Vistos, si lo ve otra vez y lo termina, vuelve con el último Episodio de inicio, como con uno", async () => {
  const { pc } = await setUpDosVistos();
  await pc.follow("animeav1/karin", 7);
  const [antes] = await pc.seguimientos();
  wait();

  await pc.mark("jkanime/karin", 3);

  expect(await pc.vistos()).toMatchObject([{ calificacion: 3, startEpisodio: 7 }]);
  expect(await pc.unmark("jkanime/karin")).toEqual(antes);
});

test("al quitar la Ficha desde la que se marcó, el Visto pasa entero a la que sigue", async () => {
  const { pc } = await setUp();
  await pc.dice("jkanime/karin", "finished");
  await pc.follow("jkanime/karin", 3);
  const [{ createdAt } = { createdAt: "" }] = await pc.seguimientos();
  wait();
  await pc.mark("jkanime/karin", 3.5);
  await pc.pair("jkanime/karin", "animeav1/karin");
  const [antes] = await pc.vistos();
  wait();

  expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);

  const [queda, ...otros] = await pc.vistos();
  expect(otros).toEqual([]);
  expect(queda).toEqual({
    ...antes,
    fichas: [{ sitio: "animeav1", slug: "karin" }],
    buscadoEn: ["jkanime"],
  });
  // La que se quitó ya es otro Anime, sin marca.
  expect(await pc.rate("jkanime/karin", 1)).toBe(404);
  expect(await pc.rate("animeav1/karin", 5)).toBe(200);
  expect(await pc.unmark("animeav1/karin")).toMatchObject({
    ...{ sitio: "animeav1", startEpisodio: 3, createdAt },
  });
});

test.each([
  ["la calificada más tarde", "jkanime/karin", "animeav1"],
  ["la que se seguía desde antes", "animeav1/karin", "jkanime"],
])(
  "con dos Vistos, al quitar %s la que sigue se queda con lo de los dos",
  async (_case, sigue, sitio) => {
    const { pc, masAntiguo } = await setUpDosVistos();

    expect(await pc.choose(sigue, sitio)).toBe(200);

    expect(await pc.vistos()).toMatchObject([
      { fichas: [{ sitio: sigue.split("/")[0] }], calificacion: 4, startEpisodio: 2 },
    ]);
    // Repetirlo no cambia nada.
    const antes = await pc.vistos();
    expect(await pc.choose(sigue, sitio)).toBe(200);
    expect(await pc.vistos()).toEqual(antes);
    expect(await pc.unmark(sigue)).toMatchObject({
      ...{ startEpisodio: 2, createdAt: masAntiguo?.createdAt },
    });
    expect(await pc.vistos()).toEqual([]);
  },
);

test("elegir a mano una Ficha marcada la une, y si era de otro Anime ese conserva su marca", async () => {
  const { pc } = await setUp();
  for (const slug of ["karin", "bleach"]) await pc.dice(`jkanime/${slug}`, "finished");
  await pc.mark("jkanime/karin", 2);
  wait();
  await pc.mark("animeav1/karin", 3);
  wait();
  expect(await pc.choose("jkanime/karin", "animeav1/karin")).toBe(200);
  expect(await pc.vistos()).toMatchObject([{ slug: "karin", calificacion: 3 }]);

  // La Ficha pasa a otro Anime, que no está marcado: su Visto se queda en el que la pierde.
  expect(await pc.choose("jkanime/bleach", "animeav1/karin")).toBe(200);

  expect(await pc.vistos()).toMatchObject([
    { calificacion: 3, fichas: [{ sitio: "jkanime", slug: "karin" }] },
  ]);
  expect(await pc.rate("jkanime/bleach", 1)).toBe(404);
});

test("cambiar una Ficha por otra no pierde la marca", async () => {
  const { pc } = await setUp();
  for (const slug of ["karin", "karin-tv"]) await pc.dice(`jkanime/${slug}`, "finished");
  await pc.mark("jkanime/karin", 2.5);
  await pc.pair("jkanime/karin", "animeav1/karin");

  expect(await pc.choose("animeav1/karin", "jkanime/karin-tv")).toBe(200);

  expect(await pc.vistos()).toMatchObject([
    {
      calificacion: 2.5,
      fichas: [
        { sitio: "animeav1", slug: "karin" },
        { sitio: "jkanime", slug: "karin-tv" },
      ],
    },
  ]);
});

test("si a la vez se sigue, al quitar una Ficha su Seguimiento y su cola quedan igual con marca que sin ella", async () => {
  const quedaDe = async (isMarcado: boolean) => {
    const { pc } = await setUp();
    await pc.dice("jkanime/karin", "finished");
    await pc.pair("animeav1/karin", "jkanime/karin");
    if (isMarcado) await pc.mark("jkanime/karin");
    await pc.follow("jkanime/karin", 9);
    const [{ createdAt } = { createdAt: "" }] = await pc.seguimientos();
    await pc.finish("jkanime/karin", 10, "completed");
    await pc.askSueltos("jkanime/karin", [1]);
    wait();
    expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);
    expect(await pc.vistos()).toHaveLength(isMarcado ? 1 : 0);
    expect(await pc.seguimientos()).toMatchObject([
      { sitio: "animeav1", startEpisodio: 9, createdAt },
    ]);
    return pc.cola();
  };
  const esperada = ["animeav1/karin 1, 9, 11, 12"];
  expect(await quedaDe(false)).toEqual(esperada);
  expect(await quedaDe(true)).toEqual(esperada);
});

test("corregir las Fichas no toca los Vistos de otro Usuario", async () => {
  const { api, pc } = await setUpDosVistos();
  const otro = await open(api);
  await otro.mark("jkanime/karin", 1);
  const antes = await otro.vistos();
  await pc.choose("animeav1/karin", "jkanime");
  expect(await otro.vistos()).toEqual(antes);
});
