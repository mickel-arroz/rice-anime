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

/** Cifrado falso con el contrato del `safeStorage` de Electron. */
function fakeCipher(overrides: Partial<SystemCipher> = {}): SystemCipher {
  return {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (text) => Buffer.concat([Buffer.from("v1"), flip(Buffer.from(text))]),
    decryptStringAsync: async (data) => {
      if (data.subarray(0, 2).toString() !== "v1") throw new Error("Error while decrypting");
      return { result: flip(data.subarray(2)).toString(), shouldReEncrypt: false };
    },
    getSelectedStorageBackend: () => "gnome_libsecret",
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
  const rotated = fakeCipher({
    decryptStringAsync: async () => ({ result: "mi-token", shouldReEncrypt: true }),
    encryptStringAsync: async () => Buffer.from("v2-cifrado"),
  });

  expect(await openStorage(rotated).load()).toBe("mi-token");

  expect(filesOnDisk()).not.toEqual(before);
  expect(filesOnDisk()).toEqual(["v2-cifrado"]);
});

test("sin cifrado del sistema no escribe el token en el disco", async () => {
  const storage = openStorage(fakeCipher({ isAsyncEncryptionAvailable: async () => false }));

  await storage.save("mi-token");

  expect(filesOnDisk()).toEqual([]);
  expect(await storage.getProtection()).toBe("not-stored");
});

test("avisa que el cifrado es débil solo en Linux sin llavero", async () => {
  const noKeyring = fakeCipher({ getSelectedStorageBackend: () => "basic_text" });

  expect(await openStorage(noKeyring, "linux").getProtection()).toBe("weak");
  expect(await openStorage(fakeCipher(), "linux").getProtection()).toBe("encrypted");
  expect(await openStorage(noKeyring, "win32").getProtection()).toBe("encrypted");
});
