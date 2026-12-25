import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openFileDb } from "./db/file-db.ts";
import respuestas from "./fixtures/respuestas-f6.json" with { type: "json" };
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
      expect(await get(path), path).toEqual(before);
    }
    expect(api.errors).toEqual([]);
  },
);

test("la migración solo añade: ninguna tabla de F6 pierde ni cambia una fila", async () => {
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

  expect(await readAll(updated, tables)).toEqual(before);
  expect((await namesOf(updated)).filter((name) => !tables.includes(name))).toEqual([
    "anime_descartado",
    "anime_nuevo",
  ]);
  expect(await updated.all(sql`pragma foreign_key_check`)).toEqual([]);
  updated.$client.close();
});

test("nada de lo que ya había es un Anime nuevo", async () => {
  const { open } = await openUpdated(f6);
  const { get } = await open("ana@example.com", pc);
  expect(await get("/animes-nuevos")).toEqual([]);
});
