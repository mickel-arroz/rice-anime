import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnimeNuevo, FichaRef, VistoEnIndice } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { noVistos, type VistosState } from "../shared/vistos.ts";
import { createAnimesNuevos } from "./animes-nuevos.ts";
import { createAjusteDeAvisos } from "./avisos-animes-nuevos.ts";
import { enJkanime } from "./testing.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "avisos-"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const enAnimeav1 = (slug: string): FichaRef => ({ sitio: "animeav1", slug });

/** Un Anime nuevo con esas Fichas. La primera es la que se muestra. */
const nuevo = (title: string, fichas = [enAnimeav1(title.toLowerCase())]): AnimeNuevo => ({
  ...(fichas[0] as FichaRef),
  ...{ fichas, title, imageUrl: null, since: "2026-12-24T10:00:00.000Z" },
});

/** Un Visto con esas Fichas. */
const visto = (...fichas: [FichaRef, ...FichaRef[]]): VistoEnIndice => ({
  ...{ fichas, calificacion: 4.5, markedAt: "2026-12-24T12:00:00.000Z" },
});

/** Ya cargaron, y no hay ninguno. */
const sinVistos: VistosState = { ...noVistos, vistos: [] };

/** La app de un Usuario en un Dispositivo, en segundo plano. `reopen` la cierra y la vuelve a abrir. */
function setUp({ usuario = "ana" } = {}) {
  const pc = { isInFront: false, notified: [] as [string, string][] };
  const api = { animes: [] as AnimeNuevo[], isDown: false };
  /** Los Vistos que se conocen aquí, y la carga en curso. */
  const vistos = { state: sinVistos, loading: Promise.resolve() };
  // El de la PC: es el mismo para todos sus Usuarios.
  const ajuste = createAjusteDeAvisos({
    file: join(dir, "avisos.json"),
    onEnabled: () => void nuevos.reload(),
  });
  const open = () =>
    createAnimesNuevos({
      request: async () => {
        if (api.isDown) throw new Error("Sin conexión");
        return Response.json(api.animes);
      },
      vistos: { getState: () => vistos.state, loaded: () => vistos.loading },
      ...{ onChange: () => {}, onFailure: () => {} },
      avisos: {
        file: join(dir, `${usuario}.json`),
        ajuste,
        isInFront: () => pc.isInFront,
        notify: (...text) => pc.notified.push(text),
      },
    });
  let nuevos = open();
  const app = {
    pc,
    api,
    vistos,
    ajuste,
    get nuevos() {
      return nuevos;
    },
    /** Se completa una Revisión, aquí o en otro Dispositivo, que deja esos en la API. */
    async revisar(...animes: AnimeNuevo[]) {
      api.animes = animes;
      await nuevos.revisionCompleted();
    },
    /** Una Sincronización, u otra carga cualquiera. */
    async sincronizar(...animes: AnimeNuevo[]) {
      api.animes = animes;
      await nuevos.reload();
    },
    reopen() {
      nuevos.dispose();
      nuevos = open();
    },
    /** Lo que salió desde la última vez que se preguntó. */
    avisos: () => pc.notified.splice(0),
  };
  return app;
}

/** Ya se completó una Revisión con F7 en ese Dispositivo. */
async function setUpUsada(options?: Parameters<typeof setUp>[0]) {
  const app = setUp(options);
  await app.revisar();
  return app;
}

const [gravedad, orbita, sastre] = [
  nuevo("Cero Gravedad", [enAnimeav1("cero-gravedad")]),
  nuevo("Órbita Baja", [enAnimeav1("orbita-baja")]),
  nuevo("El Sastre de Nubes", [enAnimeav1("sastre")]),
] as const;

test("tras una Revisión avisa del Anime nuevo por su nombre, y una sola vez", async () => {
  const app = await setUpUsada();
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([["Anime nuevo", "Cero Gravedad"]]);

  await app.sincronizar(gravedad);
  await app.revisar(gravedad);
  app.reopen();
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);
});

test("con varios dice cuántos son y nombra los dos más nuevos, y solo cuenta los que no conocía", async () => {
  const app = await setUpUsada();
  await app.revisar(gravedad, orbita);
  expect(app.avisos()).toEqual([["2 Animes nuevos", "Cero Gravedad y Órbita Baja"]]);

  await app.revisar(nuevo("Uno"), nuevo("Dos"), gravedad, nuevo("Tres"), nuevo("Cuatro"), orbita);
  expect(app.avisos()).toEqual([["4 Animes nuevos", "Uno, Dos y 2 más"]]);
});

test("hay uno como máximo por Revisión: ni antes de que se complete, ni en las cargas de después", async () => {
  const app = await setUpUsada();
  // Subió los Últimos agregados, y todavía lee las Fichas de los nuevos.
  await app.sincronizar(gravedad);
  expect(app.avisos()).toEqual([]);
  await app.revisar(gravedad, orbita);
  expect(app.avisos()).toEqual([["2 Animes nuevos", "Cero Gravedad y Órbita Baja"]]);

  // Lo que faltó leer llega después: es para la siguiente.
  await app.sincronizar(sastre, gravedad, orbita);
  expect(app.avisos()).toEqual([]);
  await app.revisar(sastre, gravedad, orbita);
  expect(app.avisos()).toEqual([["Anime nuevo", "El Sastre de Nubes"]]);
});

test("la primera vez no avisa de los que ya estaban, tampoco de los que trae su primera Revisión", async () => {
  const app = setUp();
  await app.sincronizar();
  await app.revisar(gravedad);
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);

  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("la primera vez sigue siéndolo si la app se cierra antes de que se complete una Revisión", async () => {
  const app = setUp();
  await app.sincronizar(gravedad);
  app.reopen();
  await app.sincronizar(gravedad);
  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([]);
});

test("una carga que falla no es una lista vacía: avisa cuando por fin se conoce", async () => {
  const app = setUp();
  app.api.isDown = true;
  await app.revisar(gravedad);
  app.api.isDown = false;
  await app.sincronizar(gravedad);
  // Era la primera, y ya estaba.
  expect(app.avisos()).toEqual([]);

  app.api.isDown = true;
  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([]);
  app.api.isDown = false;
  await app.sincronizar(orbita, gravedad);
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("si varias cargas coinciden, solo cuenta la última y avisa una vez", async () => {
  const app = await setUpUsada();
  app.api.animes = [gravedad];
  await Promise.all([app.nuevos.revisionCompleted(), app.nuevos.reload(), app.nuevos.reload()]);
  expect(app.avisos()).toEqual([["Anime nuevo", "Cero Gravedad"]]);
});

test("en primer plano no avisa, y los que se muestran ya no se avisan después", async () => {
  const app = await setUpUsada();
  app.pc.isInFront = true;
  await app.revisar(gravedad);
  await app.sincronizar(orbita, gravedad);
  app.pc.isInFront = false;
  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([]);
});

test("cuentan como vistos los que llegaron en segundo plano, si se abre la ventana antes del aviso", async () => {
  const app = await setUpUsada();
  await app.sincronizar(gravedad);
  app.nuevos.windowFocused();
  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("no repite un Anime que cambia de Ficha, tampoco si después pierde la primera", async () => {
  const app = await setUpUsada();
  const [enAnime, enJk] = [enAnimeav1("cero-gravedad"), enJkanime("zero-gravity")];
  await app.revisar(nuevo("Cero Gravedad", [enJk]));
  expect(app.avisos()).toHaveLength(1);

  // Se empareja, y se muestra con la de AnimeAV1. Después el Usuario le quita la de jkanime.
  await app.sincronizar(nuevo("Cero Gravedad", [enAnime, enJk]));
  await app.revisar(nuevo("Cero Gravedad", [enAnime]));
  expect(app.avisos()).toEqual([]);
});

test("no avisa de uno que vuelve porque se dejó de seguir, aunque aquí nunca hubiera salido", async () => {
  const app = await setUpUsada();
  app.nuevos.followed([{ fichas: [enAnimeav1("cero-gravedad"), enJkanime("zero-gravity")] }]);
  await app.revisar(nuevo("Cero Gravedad", [enJkanime("zero-gravity")]));
  expect(app.avisos()).toEqual([]);
});

test("no avisa de un Visto, lo reconoce por cualquiera de sus Fichas, y al quitarlo tampoco es noticia", async () => {
  const app = await setUpUsada();
  const [enAnime, enJk] = [enAnimeav1("cero-gravedad"), enJkanime("zero-gravity")];
  app.vistos.state = { version: 1, vistos: [visto(enAnime, enJk)], failed: false };
  await app.revisar(nuevo("Cero Gravedad", [enJk]), orbita);
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);

  app.vistos.state = { version: 1, vistos: [], failed: false };
  await app.revisar(nuevo("Cero Gravedad", [enJk]), orbita);
  expect(app.avisos()).toEqual([]);
});

test("si los Vistos se están cargando, los espera antes de avisar", async () => {
  const app = await setUpUsada();
  const { promise, resolve } = Promise.withResolvers<void>();
  app.vistos.loading = promise;
  const revised = app.revisar(gravedad, orbita);
  await vi.waitFor(() => expect(app.nuevos.getState().animes).toHaveLength(2));
  // Lo marcó en otro Dispositivo.
  app.vistos.state = { version: 1, vistos: [visto(enAnimeav1("cero-gravedad"))], failed: false };
  resolve();
  await revised;
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("si una Revisión se completa mientras se esperan los Vistos, avisa de lo suyo, y no de la lista anterior", async () => {
  const app = await setUpUsada();
  const { promise, resolve } = Promise.withResolvers<void>();
  app.vistos.loading = promise;
  const synced = app.sincronizar(gravedad);
  await vi.waitFor(() => expect(app.nuevos.getState().animes).toHaveLength(1));
  const revised = app.revisar(orbita, gravedad);
  resolve();
  await Promise.all([synced, revised]);
  expect(app.avisos()).toEqual([["2 Animes nuevos", "Órbita Baja y Cero Gravedad"]]);
});

test("si los Vistos no llegaron a cargarse, no avisa hasta que se sepan", async () => {
  const app = await setUpUsada();
  app.vistos.state = { ...noVistos, failed: true };
  await app.revisar(gravedad, orbita);
  expect(app.avisos()).toEqual([]);

  app.vistos.state = { version: 1, vistos: [visto(enAnimeav1("cero-gravedad"))], failed: false };
  await app.sincronizar(gravedad, orbita);
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("si el Usuario sale mientras se esperan los Vistos, no se olvida que era la primera vez", async () => {
  const app = setUp();
  const { promise, resolve } = Promise.withResolvers<void>();
  app.vistos.loading = promise;
  const revised = app.revisar(gravedad);
  await vi.waitFor(() => expect(app.nuevos.getState().animes).toHaveLength(1));
  app.reopen();
  resolve();
  await revised;
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);
});

test("apagado no avisa, y al encenderlo tampoco de los que llegaron mientras tanto", async () => {
  const app = await setUpUsada();
  app.ajuste.setEnabled(false);
  await app.revisar(gravedad);
  // Este lo dejó otro Dispositivo, y aquí todavía no se sabe.
  app.api.animes = [orbita, gravedad];
  app.ajuste.setEnabled(true);
  await vi.waitFor(() => expect(app.nuevos.getState().animes).toHaveLength(2));
  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([]);

  await app.revisar(sastre, orbita, gravedad);
  expect(app.avisos()).toEqual([["Anime nuevo", "El Sastre de Nubes"]]);
});

test("si se enciende sin conexión, los de antes tampoco se avisan al recuperarla, ni al reabrir la app", async () => {
  const app = await setUpUsada();
  app.ajuste.setEnabled(false);
  app.api.isDown = true;
  app.ajuste.setEnabled(true);
  await app.nuevos.reload();
  app.reopen();
  app.api.isDown = false;
  await app.revisar(gravedad);
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);

  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("encenderlo no adelanta el final de la primera vez", async () => {
  const app = setUp();
  app.ajuste.setEnabled(false);
  app.ajuste.setEnabled(true);
  await app.sincronizar();
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);
});

test("al encenderlo tampoco se avisa a otro Usuario de la PC de los que llegaron mientras tanto", async () => {
  const beto = await setUpUsada({ usuario: "beto" });
  beto.nuevos.dispose();
  const ana = await setUpUsada({ usuario: "ana" });
  ana.ajuste.setEnabled(false);
  await ana.revisar(gravedad);
  ana.ajuste.setEnabled(true);
  ana.nuevos.dispose();

  // Entra Beto, y se completa otra Revisión.
  const deVuelta = setUp({ usuario: "beto" });
  await deVuelta.sincronizar(gravedad);
  await deVuelta.revisar(gravedad);
  expect(deVuelta.avisos()).toEqual([]);

  await deVuelta.revisar(orbita, gravedad);
  expect(deVuelta.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("lo que recuerda es de cada Usuario", async () => {
  const ana = await setUpUsada({ usuario: "ana" });
  await ana.revisar(gravedad);
  expect(ana.avisos()).toHaveLength(1);

  // Es su primera vez en la misma PC, aunque para Ana ya no lo sea.
  const beto = setUp({ usuario: "beto" });
  await beto.revisar(gravedad);
  expect(beto.avisos()).toEqual([]);
  await beto.revisar(orbita, gravedad);
  expect(beto.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);

  ana.reopen();
  await ana.revisar(orbita, gravedad);
  expect(ana.avisos()).toEqual([["Anime nuevo", "Órbita Baja"]]);
});

test("al salir el Usuario, lo que se estaba cargando ya no avisa", async () => {
  const app = await setUpUsada();
  app.api.animes = [gravedad];
  const loading = app.nuevos.revisionCompleted();
  app.nuevos.dispose();
  await loading;
  expect(app.avisos()).toEqual([]);
});

test("ya está escrito cuando avisa: si la app se corta ahí, al volver no se repite", async () => {
  const app = await setUpUsada();
  const { notified } = app.pc;
  vi.spyOn(notified, "push").mockImplementationOnce(() => {
    throw new Error("Se cortó");
  });
  await app.revisar(gravedad).catch(() => {});
  app.reopen();
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);
});

test("un archivo dañado es como la primera vez", async () => {
  const app = await setUpUsada();
  writeFileSync(join(dir, "ana.json"), '{"vistas":');
  app.reopen();
  await app.revisar(gravedad);
  expect(app.avisos()).toEqual([]);
  await app.revisar(orbita, gravedad);
  expect(app.avisos()).toHaveLength(1);
});

test("no crece sin límite, y olvida primero lo más antiguo", async () => {
  const app = await setUpUsada();
  await app.revisar(gravedad);
  for (let month = 0; month < 12; month++) {
    await app.revisar(
      ...Array.from({ length: 250 }, (_, index) => nuevo(`anime-${month}-${index}`)),
    );
  }
  app.avisos();
  expect(statSync(join(dir, "ana.json")).size).toBeLessThan(100_000);

  app.reopen();
  await app.revisar(nuevo("anime-11-0"), nuevo("anime-5-0"));
  expect(app.avisos()).toEqual([]);
});

test("“Avisar de Animes nuevos” viene encendido, se recuerda y solo cuenta como encenderlo si estaba apagado", () => {
  const onEnabled = vi.fn();
  const open = () => createAjusteDeAvisos({ file: join(dir, "avisos.json"), onEnabled });
  const ajuste = open();
  expect(ajuste.isEnabled()).toBe(true);
  ajuste.setEnabled(true);
  ajuste.setEnabled(false);
  expect(onEnabled).not.toHaveBeenCalled();

  const reopened = open();
  expect(reopened.isEnabled()).toBe(false);
  reopened.setEnabled(true);
  expect(onEnabled).toHaveBeenCalledOnce();
  expect(open().isEnabled()).toBe(true);
});

test("no avisa de uno que se descartó aquí, aunque la API todavía lo traiga o se deshaga después", async () => {
  const app = await setUpUsada();
  await app.sincronizar(nuevo("Karin"));
  await app.nuevos.setDescartado(nuevo("Karin"), true);

  await app.revisar(nuevo("Karin"), nuevo("Bleach"));
  expect(app.avisos()).toEqual([["Anime nuevo", "Bleach"]]);
  await app.nuevos.setDescartado(nuevo("Karin"), false);
  await app.revisar(nuevo("Karin"), nuevo("Bleach"));
  expect(app.avisos()).toEqual([]);
});

test("no avisa de uno que se descartó y se deshizo en otro Dispositivo, tampoco más tarde", async () => {
  const app = await setUpUsada();
  await app.revisar({ ...nuevo("Karin"), isRestored: true }, nuevo("Bleach"));
  expect(app.avisos()).toEqual([["Anime nuevo", "Bleach"]]);

  await app.revisar(nuevo("Karin"), nuevo("Bleach"));
  expect(app.avisos()).toEqual([]);
});
