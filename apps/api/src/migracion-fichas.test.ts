import { randomUUID } from "node:crypto";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach, beforeEach, expect, inject, test, vi } from "vitest";
import { createDb } from "./db/db.ts";
import { openFileDb } from "./db/file-db.ts";
import respuestas from "./fixtures/respuestas-f5.json" with { type: "json" };
import { createTestApi } from "./testing.ts";

/** Las migraciones que tenía F5: de la 0000 a la 0013. */
const f5Count = 14;
const pc = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001";
const laptop = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002";
const vieja = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0003";

// La hora a la que se grabaron las respuestas.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-23T10:00:00.000Z") });
});
afterEach(() => void vi.useRealTimers());

/** Un archivo con una base como la deja F5, con datos. */
async function createF5Db() {
  const folder = join(inject("dbDir"), `f5-${randomUUID()}`);
  await cp(join(import.meta.dirname, "../migrations"), folder, { recursive: true });
  const journalFile = join(folder, "meta/_journal.json");
  const journal = JSON.parse(await readFile(journalFile, "utf8"));
  const entries = journal.entries.slice(0, f5Count);
  await writeFile(journalFile, JSON.stringify({ ...journal, entries }));

  const file = join(folder, "f5.db");
  const db = createDb(createClient({ url: pathToFileURL(file).href }));
  await migrate(db, { migrationsFolder: folder });
  await db.$client.executeMultiple(
    await readFile(join(import.meta.dirname, "fixtures/base-f5.sql"), "utf8"),
  );
  return { file, db };
}

/** La API de ahora con aquella base, ya puesta al día. */
async function setUp() {
  const f5 = await createF5Db();
  f5.db.$client.close();
  (await openFileDb(f5.file)).$client.close();
  const api = await createTestApi({ from: f5.file });
  const open = async (email: string, id: string) => {
    const { token } = await api.seedSession({ email });
    const send = (method: string, path: string, body?: unknown) =>
      api.requestAs(token, path, {
        method,
        headers: { "x-dispositivo-id": id },
        body: JSON.stringify(body),
      });
    return { send, get: async (path: string) => (await send("GET", path)).json() };
  };
  return { api, open };
}

const reasons: Record<string, string> = {
  "jkanime-unresponsive": "sitio-unresponsive",
  "jkanime-changed": "sitio-changed",
  "jkanime-verification": "sitio-verification",
};

/** El Servidor de video de las Descargas de aquella base que lo tienen guardado. */
const videoServers: Record<keyof typeof respuestas, Record<string, string>> = {
  "ana pc": { "karin 2 completed": "Mp4upload", "bleach 2 cancelled": "VOE" },
  "ana laptop": { "karin 1 failed": "Mega" },
  "beto pc": { "karin 1 completed": "Mp4upload" },
};

/** Lo que se añadió a algunas respuestas: ningún Anime está emparejado todavía. */
const addedTo = (
  name: keyof typeof respuestas,
  path: string,
  one: { slug: string; number: number; result: string; episodios: object[] },
) => {
  const historial = /^\/descargas\/([^/]+)$/.exec(path)?.[1];
  if (historial) {
    const videoServer = videoServers[name][`${historial} ${one.number} ${one.result}`] ?? null;
    return { sitio: "jkanime", slug: historial, videoServer };
  }
  const fichas = [{ sitio: "jkanime", slug: one.slug }];
  if (path === "/seguimientos") return { fichas, isSoloEnRespaldo: false };
  if (path !== "/descargas") return {};
  // Nada de aquello acaba de salir.
  return { fichas, episodios: one.episodios.map((episodio) => ({ ...episodio, readyAt: null })) };
};

/** Desde cuándo se puede "Revisar ahora": 15 minutos después de la última de la base. */
const manualAt = "2026-12-23T08:10:00.000Z";

/**
 * Una respuesta de F5 como tiene que ser ahora: dice de qué Sitio es, sus motivos no lo nombran, y el
 * estado de la Revisión dice desde cuándo se puede pedir otra.
 */
const asNow = (name: keyof typeof respuestas, path: string, respuesta: unknown): unknown => {
  const now = JSON.parse(JSON.stringify(respuesta), (key, value) => {
    if (key === "reason") return reasons[value] ?? value;
    if (!value || typeof value !== "object") return value;
    if ("nextAt" in value) return { ...value, manualAt };
    return "slug" in value ? { sitio: "jkanime", ...value } : value;
  });
  return Array.isArray(now) ? now.map((one) => ({ ...one, ...addedTo(name, path, one) })) : now;
};

/** La ruta de ahora para una de F5. */
const pathNow = (path: string) =>
  path.replace(/^\/animes\//, "/fichas/jkanime/").replace(/^\/descargas\//, "/descargas/jkanime/");

test.each([
  ["ana pc", "ana@example.com", pc],
  ["ana laptop", "ana@example.com", laptop],
  ["beto pc", "beto@example.com", pc],
] as const)(
  "con los datos de F5, la API responde lo mismo que antes: %s",
  async (name, email, id) => {
    const { open } = await setUp();
    const { get } = await open(email, id);

    for (const [path, before] of Object.entries(respuestas[name])) {
      expect(await get(pathNow(path)), path).toEqual(asNow(name, path, before));
    }
  },
);

test("los datos de F5 siguen enlazados: ninguna fila queda huérfana ni apunta a una tabla vieja", async () => {
  const { api } = await setUp();
  const { db } = api;

  expect(await db.all(sql`pragma foreign_key_check`)).toEqual([]);
  expect(await db.all(sql`pragma integrity_check`)).toEqual([{ integrity_check: "ok" }]);
  const tables = await db.all<{ name: string; sql: string }>(
    sql`select name, sql from sqlite_master where type = 'table'`,
  );
  expect(tables.map(({ name }) => name)).not.toContain("anime");
  for (const { name, sql: created } of tables) expect(created, name).not.toMatch(/__new|\banime\b/);
  // Las claves foráneas vuelven a estar activas: una Descarga de un Episodio que no existe no entra.
  await expect(
    db.run(sql`insert into solicitud values ('ana', ${pc}, 'animeav1', 'karin', 1, 1)`),
  ).rejects.toThrow();
});

test("no se pierde ni cambia ninguna fila, tampoco las que ninguna ruta enseña", async () => {
  const f5 = await createF5Db();
  const read = async (query: string) =>
    (await f5.db.$client.execute(query)).rows.map((row) => ({ ...row }));
  /** De cada tabla, lo que no cambia de nombre ni de valor. */
  const queries = {
    episodio: "number, url, detected_at, special from episodio order by url",
    descarga:
      "id, user_id, dispositivo_id, number, result, video_server, attempts, size_bytes, started_at, finished_at from descarga order by id",
    solicitud:
      "user_id, dispositivo_id, number, requested_at from solicitud order by dispositivo_id, number",
    seguimiento: "user_id, start_episodio, created_at from seguimiento order by created_at",
    ultimos: "position, number, image_url from ultimo_agregado order by position",
    dispositivo: "* from dispositivo order by user_id, id",
    revision: "* from revision",
  };
  const readAll = async () =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(queries).map(async ([name, rest]) => [name, await read(`select ${rest}`)]),
      ),
    );
  const before = await readAll();

  await openFileDb(f5.file).then(({ $client }) => $client.close());

  expect(await readAll()).toEqual(before);
  expect(before.dispositivo).toHaveLength(4);
  expect(before.dispositivo).toContainEqual(expect.objectContaining({ id: vieja }));
  f5.db.$client.close();
});

test("si las claves foráneas estuvieran activas durante la migración, tampoco se pierde nada", async () => {
  const { file, db } = await createF5Db();
  const statements = (
    await readFile(join(import.meta.dirname, "../migrations/0014_fichas.sql"), "utf8")
  ).split("--> statement-breakpoint");
  await db.$client.execute("pragma foreign_keys = on");

  await db.$client.batch(statements, "write");

  db.$client.close();
  const api = await createTestApi({ from: file });
  const count = async (table: string) =>
    (await api.db.$client.execute(`select count(*) as rows from ${table}`)).rows[0]?.rows;
  expect(await count("ficha")).toBe(3);
  expect(await count("episodio")).toBe(9);
  expect(await count("descarga")).toBe(8);
  expect(await count("solicitud")).toBe(3);
  expect(await count("seguimiento")).toBe(3);
  expect(await count("ultimo_agregado")).toBe(2);
  expect(await api.db.all(sql`pragma foreign_key_check`)).toEqual([]);
});

test("después de migrar, lo nuevo se suma a lo que había", async () => {
  const { open } = await setUp();
  const { send, get } = await open("ana@example.com", pc);
  const karin = { sitio: "jkanime", slug: "karin" };

  const upload = { title: "Karin", imageUrl: null, description: null, episodios: [{ number: 5 }] };
  expect((await send("PUT", "/fichas/jkanime/karin", upload)).status).toBe(204);
  const report = {
    ...{ ...karin, number: 4, result: "completed", reason: null, videoServer: "VOE" },
    ...{ attempts: 1, sizeBytes: 10, startedAt: "2026-12-23T09:59:00.000Z" },
  };
  expect((await send("POST", "/descargas", report)).status).toBe(204);

  const cola = (await get("/descargas")) as { slug: string; episodios: { number: number }[] }[];
  expect(cola.map(({ slug, episodios }) => [slug, episodios.map(({ number }) => number)])).toEqual([
    ["bleach", [3]],
    ["karin", [2, 5]],
  ]);
});
