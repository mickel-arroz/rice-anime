import type { Seguimiento } from "@rice-anime/shared";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openFileDb } from "./db/file-db.ts";
import respuestas from "./fixtures/respuestas-f6.json" with { type: "json" };
import { primeraDiferencia } from "./testing-diferencia.ts";
import { createOldDb, openUpdated } from "./testing-migracion.ts";

/** F6 tenía las migraciones de la 0000 a la 0018. */
const f6 = { migrations: 19, data: "base-f6.sql" };
const pc = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001";
const laptop = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002";

// La hora a la que se grabaron las respuestas.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-23T10:00:00.000Z") });
});
afterEach(() => void vi.useRealTimers());

/**
 * Sin lo que F6 no decía, y que a la app de entonces no le molesta: cuándo salió el último Episodio de un
 * Seguimiento, cuál es el siguiente de una Ficha y en qué Sitios ya se buscó un Anime.
 */
const withoutAdded = (answer: unknown) =>
  JSON.parse(JSON.stringify(answer), (key, value) => {
    if (key === "expected" || key === "buscadoEn") return undefined;
    if (key !== "lastEpisodio" || value === null) return value;
    const { publishedAt: _, ...before } = value;
    return before;
  });

test.each([
  ["ana pc", "ana@example.com", pc],
  ["ana laptop", "ana@example.com", laptop],
  ["beto pc", "beto@example.com", pc],
] as const)(
  "con los datos de F6, la API responde lo mismo que antes: %s",
  async (name, email, id) => {
    const { api, open } = await openUpdated(f6);
    const { get } = await open(email, id);

    for (const [path, before] of Object.entries(respuestas[name])) {
      expect(primeraDiferencia(withoutAdded(await get(path)), before), path).toBeNull();
    }
    expect(api.errors).toEqual([]);
  },
);

test("las migraciones solo añaden: ninguna tabla de F6 pierde ni cambia una fila", async () => {
  const { file, db } = await createOldDb(f6);
  const namesOf = async (from: typeof db) =>
    (
      await from.all<{ name: string }>(
        sql`select name from sqlite_master where type = 'table' order by name`,
      )
    )
      .map(({ name }) => name)
      // La de Drizzle, con las migraciones que ya se aplicaron.
      .filter((name) => !name.startsWith("__"));
  const readAll = async (from: typeof db, tables: string[]) =>
    Object.fromEntries(
      await Promise.all(
        tables.map(async (table) => [
          table,
          (await from.$client.execute(`select * from "${table}"`)).rows.map((row) => ({ ...row })),
        ]),
      ),
    );
  const tables = await namesOf(db);
  const before = await readAll(db, tables);
  db.$client.close();

  const updated = await openFileDb(file);

  // De ninguna Ficha se sabía el tipo ni el estado.
  const sinDecir = { tipo: null, estado: null };
  expect(await readAll(updated, tables)).toEqual({
    ...before,
    ficha: before.ficha?.map((row: object) => ({ ...row, ...sinDecir })),
  });
  expect((await namesOf(updated)).filter((name) => !tables.includes(name))).toEqual([
    "anime_descartado",
    "anime_nuevo",
    "version_de_vistos",
    "visto",
  ]);
  expect(await updated.all(sql`pragma foreign_key_check`)).toEqual([]);
  updated.$client.close();
});

test("nada de lo que ya había es un Anime nuevo", async () => {
  const { open } = await openUpdated(f6);
  const { get } = await open("ana@example.com", pc);
  expect(await get("/animes-nuevos")).toEqual([]);
});

test("se descarta una Ficha que ya estaba, y se deshace", async () => {
  const { open } = await openUpdated(f6);
  const { send } = await open("ana@example.com", pc);
  const fichas = [{ sitio: "animeav1", slug: "karin" }];
  for (const isDiscarded of [true, false]) {
    const { status } = await send("PUT", "/animes-nuevos/descartes", { fichas, isDiscarded });
    expect(status).toBe(204);
  }
});

test("un Anime que ya se seguía se marca como Visto, con el Episodio de inicio que tenía", async () => {
  const { open } = await openUpdated(f6);
  const { send, get } = await open("ana@example.com", pc);
  expect(await get("/vistos")).toEqual({ version: 0, vistos: [] });
  const mark = async () =>
    (await send("PUT", "/vistos/jkanime/karin", { calificacion: 4.5 })).status;
  // De ninguna Ficha de entonces se sabía el estado.
  expect(await mark()).toBe(409);

  const upload = { title: "Karin", imageUrl: null, description: null, episodios: [], tipo: null };
  await send("PUT", "/fichas/animeav1/karin", { ...upload, estado: "finished" });

  expect(await mark()).toBe(200);
  expect(await get("/vistos")).toMatchObject({
    vistos: [
      {
        fichas: [
          { sitio: "animeav1", slug: "karin" },
          { sitio: "jkanime", slug: "karin" },
        ],
        ...{ calificacion: 4.5, startEpisodio: 2 },
      },
    ],
  });
  expect(await get("/seguimientos")).toMatchObject([{ slug: "bleach" }]);
});

test("lo que ya se seguía dice su tipo y su estado en cuanto se vuelve a leer", async () => {
  const { open } = await openUpdated(f6);
  const { send, get } = await open("ana@example.com", pc);
  const karin = async () =>
    ((await get("/seguimientos")) as Seguimiento[]).find(({ slug }) => slug === "karin");
  const before = await karin();
  expect(before?.estado).toBeUndefined();

  const dicho = { tipo: "series", estado: "finished" };
  const upload = { title: "Karin", imageUrl: null, description: null, episodios: [], ...dicho };
  expect((await send("PUT", "/fichas/animeav1/karin", upload)).status).toBe(204);

  expect(await karin()).toEqual({ ...before, ...dicho });
});
