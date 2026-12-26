import { readFile, rm } from "node:fs/promises";
import { maxSessionDeleteRetries } from "@rice-anime/shared";
import type { SafeStorage } from "electron";
import type { TokenProtection } from "../shared/ipc.ts";
import { replaceFile } from "./replace-file.ts";

/** Un texto que sobrevive, cifrado, entre aperturas de la app. */
export interface SecretFile {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
  clear(): Promise<void>;
}

/** La parte del `safeStorage` de Electron que se usa. Solo funciona con la app lista. */
export type SystemCipher = Pick<SafeStorage, "encryptStringAsync" | "decryptStringAsync">;

/**
 * Etiqueta con la que Chromium marca lo cifrado, en Linux, con su clave fija y pública
 * (`posix_key_provider.cc`). La usa cuando ningún llavero responde.
 */
const linuxFixedKeyTag = "v10";

interface TokenStorageOptions {
  file: string;
  cipher: SystemCipher;
  platform: NodeJS.Platform;
}

/** Guarda la sesión en un archivo cifrado por el sistema: DPAPI, Keychain o libsecret. */
export function createTokenStorage({ file, cipher, platform }: TokenStorageOptions) {
  const clear = () => rm(file, { force: true, maxRetries: maxSessionDeleteRetries });

  /**
   * `null` si el sistema no ofrece cifrado. Se sabe al intentarlo: `isAsyncEncryptionAvailable()`
   * responde que sí aunque no haya ninguna clave.
   */
  const encrypt = (text: string) => cipher.encryptStringAsync(text).catch(() => null);

  async function save(text: string) {
    // Sin cifrado, la sesión queda solo en memoria y termina al cerrar la app.
    const encrypted = await encrypt(text);
    if (!encrypted) return clear();
    replaceFile(file, encrypted);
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
      const sample = await encrypt("muestra");
      if (!sample) return "not-stored";
      // `getSelectedStorageBackend()` no sirve: solo mira el escritorio, no si el llavero responde.
      if (platform === "linux" && sample.subarray(0, 3).toString() === linuxFixedKeyTag) {
        return "weak";
      }
      return "encrypted";
    },
  } satisfies SecretFile & { getProtection(): Promise<TokenProtection> };
}
