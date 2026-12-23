import { readFile, rename, rm, writeFile } from "node:fs/promises";
import type { SafeStorage } from "electron";
import type { TokenProtection } from "../shared/ipc.ts";
import type { TokenStorage } from "./session.ts";

/** La parte del `safeStorage` de Electron que se usa. Solo funciona con la app lista. */
export type SystemCipher = Pick<
  SafeStorage,
  | "isAsyncEncryptionAvailable"
  | "encryptStringAsync"
  | "decryptStringAsync"
  | "getSelectedStorageBackend"
>;

interface TokenStorageOptions {
  file: string;
  cipher: SystemCipher;
  platform: NodeJS.Platform;
}

/** Guarda el token en un archivo cifrado por el sistema: DPAPI, Keychain o libsecret. */
export function createTokenStorage({ file, cipher, platform }: TokenStorageOptions) {
  const clear = () => rm(file, { force: true, maxRetries: 3 });

  async function save(token: string) {
    // Sin cifrado, el token queda solo en memoria y la sesión termina al cerrar la app.
    if (!(await cipher.isAsyncEncryptionAvailable())) return clear();
    // Se reemplaza de una vez, para no dejar un archivo a medias si la app se cierra.
    const partial = `${file}.tmp`;
    await writeFile(partial, await cipher.encryptStringAsync(token), { mode: 0o600 });
    await rename(partial, file);
  }

  return {
    save,
    clear,

    async load() {
      try {
        const { result, shouldReEncrypt } = await cipher.decryptStringAsync(await readFile(file));
        // Si no se puede reescribir, el archivo anterior sigue sirviendo.
        if (shouldReEncrypt) await save(result).catch(() => {});
        return result;
      } catch {
        // No hay archivo, o el sistema ya no puede descifrarlo: toca iniciar sesión.
        return null;
      }
    },

    async getProtection(): Promise<TokenProtection> {
      if (!(await cipher.isAsyncEncryptionAvailable())) return "not-stored";
      // Sin llavero, Electron cifra con una clave fija que cualquiera puede conocer.
      if (platform === "linux" && cipher.getSelectedStorageBackend() === "basic_text") {
        return "weak";
      }
      return "encrypted";
    },
  } satisfies TokenStorage & { getProtection(): Promise<TokenProtection> };
}
