import { expect, test } from "vitest";
import type { Fallo } from "../../shared/descargas.ts";
import { falloInfo } from "./fallos.ts";

const infoOf = (fallo: Partial<Fallo> & Pick<Fallo, "reason">) =>
  falloInfo(
    { attempts: 4, fallo: { servidores: null, path: null, saved: null, ...fallo } },
    "Windows",
  );

test.each<[Partial<Fallo> & Pick<Fallo, "reason">, string, string]>([
  [
    { reason: "no-link", servidores: 5 },
    "Ningún Servidor de video dio un enlace",
    "Probamos los 5 que tiene jkanime para este Episodio.",
  ],
  [
    { reason: "no-link", servidores: 0 },
    "Ningún Servidor de video dio un enlace",
    "jkanime todavía no tiene ninguno para este Episodio.",
  ],
  [
    { reason: "network", saved: { receivedBytes: 71, totalBytes: 100 } },
    "Se cortó la conexión",
    "Pasó en los 4 intentos. La próxima vez sigue desde el 71 %.",
  ],
  [{ reason: "network" }, "Se cortó la conexión", "Pasó en los 4 intentos."],
  [
    { reason: "jkanime-verification", servidores: 5 },
    "jkanime pidió otra vez la verificación",
    "Sin ella no pudimos abrir sus reproductores, y los demás Servidores de video no dieron un enlace.",
  ],
  [
    { reason: "foreign-file", path: "05.mkv" },
    "Ya hay un archivo que no creó la app",
    "Es 05.mkv y no lo vamos a sobrescribir. Muévelo o cámbiale el nombre, y reintenta.",
  ],
])("dice el motivo de %o y deja reintentar", (fallo, title, text) => {
  expect(infoOf(fallo)).toEqual({ title, text, action: "retry" });
});

test("no ofrece reintentar lo que reintentar no arregla", () => {
  expect(infoOf({ reason: "path-too-long" })).toEqual({
    title: "La ruta es demasiado larga para Windows",
    text: "Pasa de 260 caracteres. Elige una Carpeta raíz más corta.",
    action: "change-folder",
  });
  expect(infoOf({ reason: "jkanime-changed" }).action).toBeNull();
});
