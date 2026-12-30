import { animeav1, type FichasDeAnime, jkanime, type Seguimiento } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openFileDb } from "./db/file-db.ts";
import respuestas from "./fixtures/respuestas-parejas.json" with { type: "json" };
import { primeraDiferencia } from "./testing-diferencia.ts";
import { createOldDb, openUpdated } from "./testing-migracion.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

/** La 1.2.0 tenía las migraciones de la 0000 a la 0023. */
const anterior = { migrations: 24, data: ["base-f6.sql", "base-parejas.sql"] };
const pc = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001";
const laptop = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002";

// La hora a la que se grabaron las respuestas.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-23T10:00:00.000Z") });
});
afterEach(() => void vi.useRealTimers());

/** Sin lo que la 1.2.0 no decía, y que a la app de entonces no le molesta: en qué Sitios ya se buscó un Anime. */
const withoutAdded = (answer: unknown) =>
  JSON.parse(JSON.stringify(answer), (key, value) => (key === "buscadoEn" ? undefined : value));

test.each([
  ["ana pc", "ana@example.com", pc],
  ["ana laptop", "ana@example.com", laptop],
  ["beto pc", "beto@example.com", pc],
] as const)(
  "con los datos de la 1.2.0, la API responde lo mismo que antes: %s",
  async (name, email, id) => {
    const { api, open } = await openUpdated(anterior);
    const { get } = await open(email, id);

    for (const [path, before] of Object.entries(respuestas[name])) {
      expect(primeraDiferencia(withoutAdded(await get(path)), before), path).toBeNull();
    }
    expect(api.errors).toEqual([]);
  },
);

test("la migración no cambia ninguna fila ni ninguna tabla", async () => {
  const { file, db } = await createOldDb(anterior);
  const readAll = async (from: typeof db) => {
    const tables = await from.all<{ name: string; sql: string }>(
      sql`select name, sql from sqlite_master where type = 'table' and name not glob '__*' order by name`,
    );
    return Promise.all(
      tables.map(async (table) => [
        table,
        (await from.$client.execute(`select * from "${table.name}"`)).rows.map((row) => ({
          ...row,
        })),
      ]),
    );
  };
  const before = await readAll(db);
  db.$client.close();

  const updated = await openFileDb(file);

  expect(await readAll(updated)).toEqual(before);
  expect(await updated.all(sql`pragma foreign_key_check`)).toEqual([]);
  updated.$client.close();
});

test("a lo que ya estaba emparejado, solo o a mano, se le une una Ficha de otro Sitio", async () => {
  const activos = [animeav1, tercerSitio, jkanime];
  const { api, open } = await openUpdated(anterior, {
    activos,
    conoce: "animeav1,animeflv,jkanime",
  });
  const [ana, beto] = [await open("ana@example.com", pc), await open("beto@example.com", pc)];
  const upload = {
    ...{ title: "Mushishi", imageUrl: null, description: null, tipo: null, estado: null },
    episodios: [{ number: 1 }, { number: 2 }],
    listed: { count: 2, last: 2 },
  };
  await ana.send("PUT", "/fichas/animeflv/mushishi", upload);
  const pair = await ana.send("PUT", "/emparejamientos/jkanime/mushishi/animeflv", {
    ...{ found: "one", slug: "mushishi" },
  });
  expect(await pair.json()).toEqual({ result: "paired" });

  const slugs = async ({ get }: typeof ana, ficha: string) =>
    ((await get(`/fichas/${ficha}/anime`)) as FichasDeAnime).sitios.map(
      ({ ficha }) => ficha?.slug ?? null,
    );
  // Ana había separado la de jkanime, y es con esa con la que se emparejó.
  expect(await slugs(ana, "animeav1/mushishi")).toEqual(["mushishi", null, null]);
  expect(await slugs(ana, "jkanime/mushishi")).toEqual([null, "mushishi", "mushishi"]);
  // Beto también, y tiene otra en su lugar.
  expect(await slugs(beto, "animeav1/mushishi")).toEqual(["mushishi", null, "mushishi-2"]);
  expect(await slugs(beto, "animeflv/mushishi")).toEqual([null, "mushishi", "mushishi"]);
  // Lo que seguían no cambia.
  for (const [usuario, name] of [[ana, "ana pc"] as const, [beto, "beto pc"] as const])
    expect(((await usuario.get("/seguimientos")) as Seguimiento[]).map(({ slug }) => slug)).toEqual(
      respuestas[name]["/seguimientos"].map(({ slug }) => slug),
    );
  expect(api.errors).toEqual([]);
});
