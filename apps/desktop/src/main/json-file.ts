import { readFileSync } from "node:fs";
import { replaceFile } from "./replace-file.ts";

/** Un dato de la app guardado en el disco. Si falta el archivo, o está dañado, empieza en `empty`. */
export function createJsonFile<T>(file: string, schema: { parse(data: unknown): T }, empty: T) {
  const read = () => {
    try {
      return schema.parse(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      return empty;
    }
  };
  let value: T | undefined;
  const get = () => {
    value ??= read();
    return value;
  };
  return {
    get,
    set(next: T) {
      value = next;
      replaceFile(file, JSON.stringify(next));
    },
  };
}

export type JsonFile<T> = ReturnType<typeof createJsonFile<T>>;
