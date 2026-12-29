import type { Ficha, FichasDeAnime, FichaUpload, RevisionLock } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createTestApi } from "./testing.ts";
import { alta, open as openRevisor, waitToRevise } from "./testing-animes-nuevos.ts";
import { open as openPc, type TestApi, upTo, wait } from "./testing-fichas.ts";

/* El tipo y el estado de un Anime: los dice su Sitio, y salen en los Seguimientos y en los Animes nuevos. */

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }));
afterEach(() => void vi.useRealTimers());

type Dicho = Pick<FichaUpload, "tipo" | "estado">;
const enEmision = { tipo: "series", estado: "airing" } as const;
const finalizado = { tipo: "series", estado: "finished" } as const;

const open = async (api: TestApi) => {
  const pc = await openPc(api);
  const upload = async (path: string, dicho: Dicho, numbers: number[]) => {
    const response = await pc.send("PUT", path, {
      ...{ title: "Karin", imageUrl: null, description: null, ...dicho },
      episodios: numbers.map((number) => ({ number })),
      listed: { count: numbers.length, last: numbers.at(-1) ?? null },
    });
    return response.status;
  };
  return {
    ...pc,
    upload,
    /** Alguien leyó esa Ficha en su Sitio, que dice eso de ella. */
    dice: async (ficha: string, dicho: Dicho, numbers = upTo(12)) =>
      expect(await upload(`/fichas/${ficha}`, dicho, numbers)).toBe(204),
    /** Lo que se dice de lo que sigue. */
    dichos: async () => (await pc.seguimientos()).map(({ tipo, estado }) => ({ tipo, estado })),
  };
};

/** Karin, seguido en AnimeAV1, que dice eso de él. */
async function setUp(dicho: Dicho = enEmision, numbers = upTo(12)) {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.dice("animeav1/karin", dicho, numbers);
  await pc.follow("animeav1/karin");
  return { api, pc };
}

test("un Seguimiento dice el tipo y el estado de su Anime, y cambian si su Sitio dice otros", async () => {
  const { pc } = await setUp();
  expect(await pc.dichos()).toEqual([enEmision]);

  await pc.dice("animeav1/karin", { tipo: "ona", estado: "finished" });
  expect(await pc.dichos()).toEqual([{ tipo: "ona", estado: "finished" }]);

  // Vuelve a emitirse.
  await pc.dice("animeav1/karin", enEmision);
  expect(await pc.dichos()).toEqual([enEmision]);
});

test("si su Sitio deja de decirlo, o no se entiende, ya no se sabe", async () => {
  const { pc } = await setUp(finalizado);

  await pc.dice("animeav1/karin", { tipo: null, estado: null });

  expect(await pc.dichos()).toEqual([{ tipo: undefined, estado: undefined }]);
});

test("rechaza un tipo o un estado que no conoce", async () => {
  const { pc } = await setUp();
  const upload = (otro: object) =>
    pc.upload("/fichas/animeav1/karin", { ...finalizado, ...otro }, [1]);
  expect(await upload({ tipo: "musical" })).toBe(400);
  expect(await upload({ estado: "notyet" })).toBe(400);
  expect(await pc.dichos()).toEqual([enEmision]);
});

test("un Anime sin Episodios no tiene estado, diga lo que diga su Sitio", async () => {
  const { pc } = await setUp(enEmision, []);
  expect(await pc.dichos()).toEqual([{ tipo: "series", estado: undefined }]);

  // Vale cualquiera, también uno especial.
  await pc.dice("animeav1/karin", enEmision, [0.5]);
  expect(await pc.dichos()).toEqual([enEmision]);
});

test("con Fichas en los dos Sitios vale lo que dice la del principal y, si no lo dice, lo de la otra", async () => {
  const { pc } = await setUp({ tipo: "ona", estado: "airing" });
  await pc.dice("jkanime/karin", finalizado);
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  expect(await pc.dichos()).toEqual([{ tipo: "ona", estado: "airing" }]);

  // Cada uno por su lado.
  await pc.dice("animeav1/karin", { tipo: "ona", estado: null });
  expect(await pc.dichos()).toEqual([{ tipo: "ona", estado: "finished" }]);
  await pc.dice("animeav1/karin", { tipo: null, estado: "airing" });
  expect(await pc.dichos()).toEqual([enEmision]);
});

test("el Detalle también sabe el tipo y el estado del Anime, con la misma regla", async () => {
  const { pc } = await setUp();
  const enJkanime = { tipo: "ona", estado: "finished" } as const;
  await pc.dice("jkanime/karin", enJkanime);
  await pc.pair("animeav1/karin", "jkanime/karin");
  const deAnime = async () => {
    const { tipo, estado } = await pc.read<FichasDeAnime>("/fichas/jkanime/karin/anime");
    return { tipo, estado };
  };

  // La Ficha, lo que dice su Sitio.
  expect(await pc.read<Ficha>("/fichas/jkanime/karin")).toMatchObject(enJkanime);
  expect(await deAnime()).toEqual(enEmision);
  await pc.dice("animeav1/karin", { tipo: "series", estado: null });
  expect(await deAnime()).toEqual({ tipo: "series", estado: "finished" });
  await pc.dice("animeav1/karin", { tipo: null, estado: "airing" });
  expect(await deAnime()).toEqual({ tipo: "ona", estado: "airing" });
});

test("uno finalizado se sigue revisando, y si sale otro Episodio se detecta, sin que cambie su Seguimiento", async () => {
  const { pc } = await setUp(finalizado);
  const [before] = await pc.seguimientos();
  const revise = async (dicho: Dicho, numbers: number[]) => {
    wait();
    const { fichas } = (await (
      await pc.send("POST", "/revision/lock/manual")
    ).json()) as RevisionLock;
    expect(fichas).toMatchObject([{ slug: "karin", alreadyRevised: false }]);
    const ultimo = {
      sitio: "animeav1",
      slug: "bleach",
      title: "Bleach",
      number: 1,
      imageUrl: null,
    };
    await pc.send("PUT", "/revision/inicio", { ultimos: [ultimo], nuevos: [] });
    expect(await pc.upload("/revision/fichas/animeav1/karin", dicho, numbers)).toBe(204);
    expect((await pc.send("POST", "/revision/end", { result: "completed" })).status).toBe(200);
  };

  await revise(finalizado, upTo(12));
  expect(await pc.seguimientos()).toEqual([before]);

  await revise(finalizado, upTo(13));
  expect(await pc.seguimientos()).toMatchObject([
    { startEpisodio: 1, createdAt: before?.createdAt, lastEpisodio: { number: 13 }, ...finalizado },
  ]);
  expect((await pc.cola()).join()).toMatch(/13$/);
});

test("cada Anime nuevo dice su tipo, y una lista que no lo trae no borra el que se sabía", async () => {
  const pc = await openRevisor(await createTestApi());
  const tipos = async () => (await pc.nuevos()).map(({ slug, tipo }) => [slug, tipo]);
  const [pelicula, otro] = [
    alta("pelicula", { tipo: "movie", addedAt: "2026-12-24T08:00:00.000Z" }),
    alta("otro", { tipo: undefined, addedAt: "2026-12-23T08:00:00.000Z" }),
  ];
  await pc.revise([pelicula, otro]);
  expect(await tipos()).toEqual([
    ["pelicula", "movie"],
    ["otro", undefined],
  ]);

  waitToRevise();
  await pc.take();
  await pc.upload([
    { ...pelicula, tipo: undefined },
    { ...otro, tipo: "special" },
  ]);
  expect(await tipos()).toEqual([
    ["pelicula", "movie"],
    ["otro", "special"],
  ]);
});

test("de un Anime nuevo sin tipo o estado se lee su Ficha una vez, aunque no los diga, y en jkanime solo por el tipo", async () => {
  const pc = await openRevisor(await createTestApi());
  const imageUrl = "https://cdn.jkdesa.com/assets/images/animes/image/uno.jpg";
  const enJkanime = { sitio: "jkanime", tipo: "ova", imageUrl } as const;
  const lista = [
    { ...alta("sin-tipo"), tipo: undefined },
    // En AnimeAV1 le falta el estado.
    alta("con-tipo", { tipo: "ova" }),
    alta("en-jkanime", enJkanime),
    { ...alta("en-jkanime-sin-tipo", enJkanime), tipo: undefined },
    // Ya no es nuevo.
    { ...alta("viejo", { addedAt: "2026-10-07T12:00:00.000Z" }), tipo: undefined },
  ];
  const ultimos = lista.map(({ sitio, slug, title }) => ({
    ...{ sitio, slug, title, number: 1, imageUrl: null },
    publishedAt: "2026-10-07T12:00:00.000Z",
  }));
  await pc.take();
  await pc.upload(lista, ultimos);
  expect(await pc.porLeer()).toEqual(["con-tipo", "en-jkanime-sin-tipo", "sin-tipo"]);

  await pc.readFicha("con-tipo", [1]);
  await pc.readFicha("sin-tipo", [1]);
  expect(await pc.porLeer()).toEqual(["en-jkanime-sin-tipo"]);
});

test("dos Fichas del mismo Anime nuevo sin emparejar: vale el tipo de la de AnimeAV1 o, si falta, el otro", async () => {
  const pc = await openRevisor(await createTestApi());
  const enJkanime = {
    ...{ sitio: "jkanime", slug: "karin", title: "Karin", imageUrl: null, tipo: "ova" },
  } as const;
  const enAnimeav1 = alta("karin", { title: "Karin", tipo: undefined });
  await pc.take();
  await pc.upload(
    [enJkanime, enAnimeav1],
    [
      { ...enJkanime, number: 1 },
      { ...enJkanime, sitio: "animeav1", number: 1 },
    ],
  );
  expect(await pc.nuevos()).toMatchObject([{ sitio: "animeav1", tipo: "ova" }]);

  await pc.upload([{ ...enAnimeav1, tipo: "special" }]);
  expect(await pc.nuevos()).toMatchObject([{ sitio: "animeav1", tipo: "special" }]);
});

test("cada Anime nuevo dice su estado, el de la Ficha de AnimeAV1 o, si no lo dice, el de la otra", async () => {
  const api = await createTestApi();
  const revisor = await openRevisor(api);
  const pc = await open(api);
  await revisor.revise([alta("karin", { title: "Karin" })]);
  const estados = async () => (await revisor.nuevos()).map(({ estado }) => estado);
  // Ningún Sitio lo ha dicho.
  expect(await estados()).toEqual([undefined]);

  await pc.dice("jkanime/karin", finalizado, [1]);
  // Sin emparejar, porque se llaman igual.
  expect(await estados()).toEqual(["finished"]);
  await pc.dice("animeav1/karin", enEmision, [1]);
  expect(await estados()).toEqual(["airing"]);

  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  expect(await estados()).toEqual(["airing"]);
  await pc.dice("animeav1/karin", { tipo: "series", estado: null }, [1]);
  expect(await estados()).toEqual(["finished"]);
});

test("un Anime dice lo mismo en los Animes nuevos que al seguirlo", async () => {
  const api = await createTestApi();
  const revisor = await openRevisor(api);
  const pc = await open(api);
  await revisor.revise([alta("karin", { title: "Karin" })]);
  await pc.dice("jkanime/karin", finalizado, [1]);
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");

  const nada = { tipo: null, estado: null };
  const casos = [enEmision, finalizado, nada, { ...nada, tipo: "ova" as const }].flatMap(
    (principal) => [nada, enEmision, finalizado].map((respaldo) => ({ principal, respaldo })),
  );
  type Leido = { [Name in keyof Dicho]?: Dicho[Name] | undefined };
  const dichosEn = async (read: () => Promise<Leido[]>) => {
    const dichos: Leido[] = [];
    for (const { principal, respaldo } of casos) {
      await pc.dice("animeav1/karin", principal, [1]);
      await pc.dice("jkanime/karin", respaldo, [1]);
      const [one] = await read();
      dichos.push({ tipo: one?.tipo, estado: one?.estado });
    }
    return dichos;
  };
  const enNuevos = await dichosEn(() => revisor.nuevos());
  await pc.follow("animeav1/karin");
  expect(enNuevos).toEqual(await dichosEn(pc.dichos));
  expect(enNuevos).toContainEqual({ tipo: "ova", estado: "finished" });
});
