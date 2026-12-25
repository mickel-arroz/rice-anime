import { closeSync, openSync, readdirSync, readSync } from "node:fs";
import { join, relative } from "node:path";

const names: Record<number, string> = {
  // PE (Windows)
  34404: "x64",
  43620: "arm64",
  // ELF (Linux)
  62: "x64",
  183: "arm64",
  // Mach-O (macOS)
  16777223: "x64",
  16777228: "arm64",
};
const nameOf = (machine: number) => names[machine] ?? `0x${machine.toString(16)}`;

/** Para qué arquitecturas es un ejecutable o una biblioteca, o `null` si el archivo no es nada de eso. */
export function architectures(file: string): string[] | null {
  const descriptor = openSync(file, "r");
  try {
    const read = (position: number, length: number) => {
      const buffer = Buffer.alloc(length);
      readSync(descriptor, buffer, 0, length, position);
      return buffer;
    };
    const head = read(0, 64);
    const magic = head.readUInt32BE(0);
    if (magic === 0x7f454c46) return [nameOf(head.readUInt16LE(18))];
    if (magic === 0xcffaedfe) return [nameOf(head.readUInt32LE(4))];
    if (magic === 0xcafebabe) {
      const count = head.readUInt32BE(4);
      const table = read(8, count * 20);
      return Array.from({ length: count }, (_, i) => nameOf(table.readUInt32BE(i * 20))).sort();
    }
    if (head.toString("latin1", 0, 2) === "MZ") {
      const pe = read(head.readUInt32LE(60), 6);
      if (pe.toString("latin1", 0, 4) === "PE\0\0") return [nameOf(pe.readUInt16LE(4))];
    }
    return null;
  } finally {
    closeSync(descriptor);
  }
}

/** Los ejecutables y bibliotecas de una carpeta, sin seguir los enlaces simbólicos. */
export const binaries = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => architectures(file) !== null)
    .map((file) => relative(folder, file));
