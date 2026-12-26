import { EventEmitter } from "node:events";
import { expect, test } from "vitest";
import { canReceiveAppLinks, receiveAppLinks, reopenArgs } from "./app-links.ts";

const link = "rice-anime://login?code=c&state=s";

/** Lo que Electron hace llegar: los argumentos de arranque y los eventos de `app`. */
function openApp(argv: string[]) {
  const app = new EventEmitter();
  const received: (string | undefined)[] = [];
  receiveAppLinks({ app, argv, onOpen: (opened) => received.push(opened) });
  return { app, received };
}

test("Windows y Linux: el enlace que abre la app llega en sus argumentos", () => {
  const { received } = openApp(["rice-anime.exe", "--flag", link]);

  expect(received).toEqual([link]);
});

test("al volver a abrirse no repite el enlace ni sigue oculta", () => {
  const argv = ["electron.exe", "C:\\app", "--hidden", "--flag", link];

  expect(reopenArgs(argv)).toEqual(["C:\\app", "--flag"]);
});

test("abrir la app sin enlace no avisa nada", () => {
  expect(openApp(["rice-anime.exe", "."]).received).toEqual([]);
});

test("Windows y Linux: con la app abierta, el enlace llega por la segunda instancia", () => {
  const { app, received } = openApp(["rice-anime.exe"]);

  // Chromium puede agregar y reordenar argumentos: el enlace no siempre es el último.
  app.emit("second-instance", {}, ["rice-anime.exe", link, "--otro-argumento"], "C:/");

  expect(received).toEqual([link]);
});

test("abrir la app otra vez sin enlace también avisa, para mostrar la ventana", () => {
  const { app, received } = openApp(["rice-anime.exe"]);

  app.emit("second-instance", {}, ["rice-anime.exe"], "C:/");

  expect(received).toEqual([undefined]);
});

test("si el sistema la arranca otra vez al iniciar la sesión, no avisa; con un enlace, sí", () => {
  const { app, received } = openApp(["rice-anime.exe"]);

  app.emit("second-instance", {}, ["rice-anime.exe", "--hidden"], "C:/");
  expect(received).toEqual([]);
  app.emit("second-instance", {}, ["rice-anime.exe", "--hidden", link], "C:/");
  expect(received).toEqual([link]);
});

test("macOS: el enlace llega por open-url, esté o no abierta la app", () => {
  const { app, received } = openApp(["rice-anime"]);
  let prevented = false;

  app.emit("open-url", { preventDefault: () => (prevented = true) }, link);

  expect(received).toEqual([link]);
  expect(prevented).toBe(true);
});

test("instalada, la app recibe enlaces en todos los sistemas; sin instalar, solo en Windows", () => {
  const systems = ["win32", "darwin", "linux"] as const;

  expect(systems.map((system) => canReceiveAppLinks(true, system))).toEqual([true, true, true]);
  expect(systems.map((system) => canReceiveAppLinks(false, system))).toEqual([true, false, false]);
});
