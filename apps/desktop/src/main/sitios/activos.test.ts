import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { animeav1, jkanime, type Sitio, sitiosActivos } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fakeApi, fakeStorage, openSession, signedIn } from "../testing-session.ts";
import { createActivos } from "./activos.ts";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-activos-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const file = () => join(dir, "sitios-activos.json");
const jk = { id: "jkanime", isLibre: false };
const av1 = { id: "animeav1", isLibre: true };
const ids = (activos: readonly Sitio[]) => activos.map(({ id }) => id);

/** Abre la app con la sesión ya iniciada y esa API. `deLaApp`: los que trae esa versión. */
function abrir(api = fakeApi("t1"), deLaApp?: readonly Sitio[]) {
  const onChange = vi.fn();
  const activos = createActivos({ file: file(), onChange, deLaApp });
  /** Cuántas veces había cambiado la lista cada vez que cambió la sesión. */
  const cambios: number[] = [];
  const { session, settled, states } = openSession(fakeStorage("t1"), api, {
    onSitiosActivos: activos.learn,
    onChange: (state) => {
      states.push(state);
      cambios.push(onChange.mock.calls.length);
    },
  });
  const entrar = async () => {
    await session.getState();
    await settled().toMatchObject({ status: "signed-in" });
  };
  return { api, activos, onChange, session, settled, cambios, entrar };
}

test("usa el orden y el tipo que dice la API, con el nombre y las direcciones de la app", async () => {
  const app = abrir();
  const url = "https://otro.example/";
  app.api.sitiosActivos = [
    { ...jk, isLibre: true, name: "Otro", url, imagesUrl: url },
    { ...av1, isLibre: false },
  ];
  expect(app.activos.get()).toEqual(sitiosActivos);
  await app.entrar();

  expect(app.activos.get()).toEqual([
    { ...jkanime, isLibre: true },
    { ...animeav1, isLibre: false },
  ]);
  // Ya se sabía al entrar, y viene en lo que se pide siempre.
  expect(app.cambios).toEqual([0, 1]);
  expect(app.api.requests).toEqual(["GET /me Bearer t1", "PUT /dispositivo Bearer t1"]);
  await app.settled().toEqual(signedIn);
});

test("si cambia con la app abierta, se sabe en la siguiente comprobación de la sesión", async () => {
  const app = abrir();
  app.api.sitiosActivos = [av1, jk];
  await app.entrar();
  expect(app.onChange).not.toHaveBeenCalled();

  app.api.sitiosActivos = [jk];
  await app.session.refresh();
  expect(ids(app.activos.get())).toEqual(["jkanime"]);
  expect(app.onChange).toHaveBeenCalledTimes(1);

  // La misma otra vez no es un cambio: quien la usa recibe el mismo objeto.
  const before = app.activos.get();
  await app.session.refresh();
  expect(app.activos.get()).toBe(before);
  expect(app.onChange).toHaveBeenCalledTimes(1);
});

test("sin conexión, al abrir otra vez, usa la última que se supo", async () => {
  const first = abrir();
  first.api.sitiosActivos = [jk, av1];
  await first.entrar();

  first.api.failure = "offline";
  const second = abrir(first.api);
  expect(ids(second.activos.get())).toEqual(["jkanime", "animeav1"]);
  await second.session.getState();
  await second.settled().toEqual({ status: "unreachable" });
  expect(ids(second.activos.get())).toEqual(["jkanime", "animeav1"]);
});

test("recuerda también la que coincide con la que trae la app: la de otra versión puede ser distinta", async () => {
  const first = abrir();
  first.api.sitiosActivos = [av1, jk];
  await first.entrar();

  expect(ids(abrir(undefined, [jkanime]).activos.get())).toEqual(["animeav1", "jkanime"]);
});

test("se ignora lo que no se entiende, sin perder lo demás", async () => {
  const app = abrir();
  const rotos = [null, 7, "jkanime", {}, { id: "animeav1" }, { id: "animeav1", isLibre: "no" }];
  app.api.sitiosActivos = [{ id: "nuevo", isLibre: true }, ...rotos, jk, { ...jk, isLibre: true }];
  await app.entrar();

  expect(app.activos.get()).toEqual([jkanime]);
});

test.each([
  ["no los conoce", [{ id: "nuevo", isLibre: true }]],
  ["no hay ninguno", []],
  ["no es una lista", { animeav1: true }],
  ["es la API anterior", undefined],
])("si no queda ninguno porque %s, entra y sigue con los que usaba", async (_why, lista) => {
  const first = abrir();
  first.api.sitiosActivos = lista;
  await first.entrar();
  // La primera vez, los que trae la app.
  expect(first.activos.get()).toEqual(sitiosActivos);

  first.api.sitiosActivos = [jk];
  await first.session.refresh();
  first.api.sitiosActivos = lista;
  await first.session.refresh();
  expect(ids(first.activos.get())).toEqual(["jkanime"]);
  expect(ids(abrir().activos.get())).toEqual(["jkanime"]);
});

test.each(["", "{", "null", "{}", "[]", '["jkanime"]', '[{"id":"nuevo","isLibre":true}]'])(
  "una lista recordada dañada no impide abrir, y se arregla con la siguiente: %s",
  async (text) => {
    await writeFile(file(), text);
    const app = abrir();
    expect(app.activos.get()).toEqual(sitiosActivos);

    app.api.sitiosActivos = [jk];
    await app.entrar();
    // Windows puede no dejar reemplazar un archivo recién escrito: entonces se guarda en la siguiente.
    await vi.waitFor(async () => {
      await app.session.refresh();
      expect(JSON.parse(await readFile(file(), "utf8"))).toEqual([jk]);
    });
  },
);

test("si no se puede guardar, se usa igual y se entra", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const app = abrir();
  await rm(dir, { recursive: true });
  app.api.sitiosActivos = [jk];
  await app.entrar();

  expect(ids(app.activos.get())).toEqual(["jkanime"]);
});

test("si no se pudo guardar, lo intenta otra vez en la siguiente comprobación", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const app = abrir();
  await rm(dir, { recursive: true });
  app.api.sitiosActivos = [jk];
  await app.entrar();

  await mkdir(dir);
  await vi.waitFor(async () => {
    await app.session.refresh();
    expect(JSON.parse(await readFile(file(), "utf8"))).toEqual([jk]);
  });
  expect(app.onChange).toHaveBeenCalledTimes(1);
});
