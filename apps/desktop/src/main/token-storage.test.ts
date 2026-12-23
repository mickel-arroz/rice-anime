import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createTokenStorage, type SystemCipher } from "./token-storage.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "rice-anime-token-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const flip = (bytes: Uint8Array) => Buffer.from(bytes.map((byte) => byte ^ 0xff));

/**
 * Cifrado falso con el contrato del `safeStorage` de Electron. Lo cifrado empieza por una etiqueta
 * de Chromium que dice con qué clave se hizo.
 */
function fakeCipher(tag = "v10", overrides: Partial<SystemCipher> = {}): SystemCipher {
  return {
    encryptStringAsync: async (text) => Buffer.concat([Buffer.from(tag), flip(Buffer.from(text))]),
    decryptStringAsync: async (data) => {
      if (data.subarray(0, 3).toString() !== tag) throw new Error("Error while decrypting");
      return { result: flip(data.subarray(3)).toString(), shouldReEncrypt: false };
    },
    ...overrides,
  };
}

const openStorage = (cipher = fakeCipher(), platform: NodeJS.Platform = "win32") =>
  createTokenStorage({ file: join(dir, "session.bin"), cipher, platform });

const filesOnDisk = () => readdirSync(dir).map((name) => readFileSync(join(dir, name), "latin1"));

test("guarda el token cifrado y lo lee al reabrir la app", async () => {
  await openStorage().save("mi-token");

  expect(filesOnDisk()).toHaveLength(1);
  expect(filesOnDisk().join()).not.toContain("mi-token");
  expect(await openStorage().load()).toBe("mi-token");
});

test("después de borrarlo no queda nada en el disco", async () => {
  const storage = openStorage();
  await storage.save("mi-token");

  await storage.clear();

  expect(filesOnDisk()).toEqual([]);
  expect(await storage.load()).toBeNull();
});

test("un archivo que no se puede descifrar cuenta como no tener sesión", async () => {
  writeFileSync(join(dir, "session.bin"), "dañado");

  expect(await openStorage().load()).toBeNull();
});

test("vuelve a cifrar el token cuando el sistema cambió de clave", async () => {
  await openStorage().save("mi-token");
  const before = filesOnDisk();
  const rotated = fakeCipher("v10", {
    decryptStringAsync: async () => ({ result: "mi-token", shouldReEncrypt: true }),
    encryptStringAsync: async () => Buffer.from("v2-cifrado"),
  });

  expect(await openStorage(rotated).load()).toBe("mi-token");

  expect(filesOnDisk()).not.toEqual(before);
  expect(filesOnDisk()).toEqual(["v2-cifrado"]);
});

test("sin cifrado del sistema no escribe el token en el disco, y borra el que hubiera", async () => {
  await openStorage().save("mi-token");
  const storage = openStorage(
    fakeCipher("v10", {
      encryptStringAsync: async () => {
        throw new Error("Error while encrypting the text");
      },
    }),
  );

  await storage.save("otro-token");

  expect(filesOnDisk()).toEqual([]);
  expect(await storage.getProtection()).toBe("not-stored");
});

test("en Linux avisa que el cifrado es débil si ningún llavero dio una clave", async () => {
  // Con GNOME sin llavero en marcha, Electron sigue diciendo que eligió `gnome_libsecret`.
  expect(await openStorage(fakeCipher("v10"), "linux").getProtection()).toBe("weak");
  expect(await openStorage(fakeCipher("v11"), "linux").getProtection()).toBe("encrypted");
});

test.each(["win32", "darwin"] as const)("en %s la clave v10 es del sistema", async (platform) => {
  expect(await openStorage(fakeCipher("v10"), platform).getProtection()).toBe("encrypted");
});
