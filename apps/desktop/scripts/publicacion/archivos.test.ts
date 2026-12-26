import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checkArtifacts, isSigned, writeChecksums } from "./archivos.ts";

const contents = {
  "rice-anime-1.2.0-win-x64.exe": "instalador",
  "rice-anime-1.2.0-win-x64.exe.blockmap": "bloques",
  "rice-anime-1.2.0-mac-universal.dmg": "imagen",
  "rice-anime-1.2.0-linux-x86_64.AppImage": "appimage",
  "rice-anime-1.2.0-linux-amd64.deb": "paquete",
};

const sha512 = (text: string) => createHash("sha512").update(text).digest("base64");
/** Con la forma que escribe electron-builder. */
const metadata = (version: string, files: Record<string, string>) => {
  const entries = Object.entries(files);
  const [first] = entries;
  return `version: ${version}
files:
${entries.map(([url, text]) => `  - url: ${url}\n    sha512: ${sha512(text)}\n    size: ${text.length}\n`).join("")}path: ${first?.[0]}
sha512: ${sha512(first?.[1] ?? "")}
releaseDate: '2026-12-24T12:00:00.000Z'
`;
};

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-publicacion-"));
  const { "rice-anime-1.2.0-win-x64.exe": exe } = contents;
  const {
    "rice-anime-1.2.0-linux-x86_64.AppImage": appImage,
    "rice-anime-1.2.0-linux-amd64.deb": deb,
  } = contents;
  const all = {
    ...contents,
    "latest.yml": metadata("1.2.0", { "rice-anime-1.2.0-win-x64.exe": exe }),
    "latest-linux.yml": metadata("1.2.0", {
      "rice-anime-1.2.0-linux-x86_64.AppImage": appImage,
      "rice-anime-1.2.0-linux-amd64.deb": deb,
    }),
  };
  for (const [name, text] of Object.entries(all)) await writeFile(join(dir, name), text);
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test("acepta los instaladores de los tres sistemas con sus metadatos", async () => {
  await expect(checkArtifacts(dir, "1.2.0")).resolves.toBeUndefined();
});

test.each([...Object.keys(contents), "latest.yml", "latest-linux.yml"])(
  "falla si falta %s",
  async (name) => {
    await rm(join(dir, name));
    await expect(checkArtifacts(dir, "1.2.0")).rejects.toThrow(name);
  },
);

test("falla si sobra un archivo, como el de otra versión", async () => {
  await writeFile(join(dir, "rice-anime-1.1.0-win-x64.exe"), "viejo");
  await expect(checkArtifacts(dir, "1.2.0")).rejects.toThrow("rice-anime-1.1.0-win-x64.exe");
});

test("falla si los instaladores no son de la versión del tag", async () => {
  await expect(checkArtifacts(dir, "1.3.0")).rejects.toThrow("rice-anime-1.3.0-win-x64.exe");
});

test("falla si los metadatos anuncian otra versión", async () => {
  const file = join(dir, "latest.yml");
  await writeFile(file, (await readFile(file, "utf8")).replace("1.2.0", "1.1.0"));
  await expect(checkArtifacts(dir, "1.2.0")).rejects.toThrow("latest.yml");
});

test.each([
  "rice-anime-1.2.0-win-x64.exe",
  "rice-anime-1.2.0-linux-x86_64.AppImage",
  "rice-anime-1.2.0-linux-amd64.deb",
])("falla si %s cambió después de empaquetarlo", async (name) => {
  await writeFile(join(dir, name), "firmado después");
  await expect(checkArtifacts(dir, "1.2.0")).rejects.toThrow(name);
});

test("falla si los metadatos de Linux no anuncian la AppImage", async () => {
  await writeFile(
    join(dir, "latest-linux.yml"),
    metadata("1.2.0", { "rice-anime-1.2.0-linux-amd64.deb": "paquete" }),
  );
  await expect(checkArtifacts(dir, "1.2.0")).rejects.toThrow("latest-linux.yml");
});

test("SHA256SUMS lleva todos los archivos, con el formato de sha256sum", async () => {
  await writeChecksums(dir);

  const lines = (await readFile(join(dir, "SHA256SUMS"), "utf8")).split("\n");
  // `printf imagen | sha256sum`
  expect(lines).toContain(
    "3559fb35e3328cffef7f38fb08562f74bee14e53c17302479714634ecac7f129  rice-anime-1.2.0-mac-universal.dmg",
  );
  expect(lines.filter(Boolean).map((line) => line.slice(66))).toEqual([
    "latest-linux.yml",
    "latest.yml",
    "rice-anime-1.2.0-linux-amd64.deb",
    "rice-anime-1.2.0-linux-x86_64.AppImage",
    "rice-anime-1.2.0-mac-universal.dmg",
    "rice-anime-1.2.0-win-x64.exe",
    "rice-anime-1.2.0-win-x64.exe.blockmap",
  ]);
});

/** Lo justo de un ejecutable de Windows: dónde está su firma y cuánto ocupa. */
function executable(format: 0x10b | 0x20b, signatureSize: number) {
  const bytes = Buffer.alloc(512);
  bytes.write("MZ");
  bytes.writeUInt32LE(0x80, 0x3c);
  bytes.write("PE\0\0", 0x80);
  bytes.writeUInt16LE(format, 0x98);
  bytes.writeUInt32LE(signatureSize, 0x98 + (format === 0x20b ? 112 : 96) + 4 * 8 + 4);
  return bytes;
}

test.each([0x10b, 0x20b] as const)("sabe si un ejecutable (%i) va firmado", async (format) => {
  const file = join(dir, "programa.exe");
  await writeFile(file, executable(format, 1500));
  expect(await isSigned(file)).toBe(true);
  await writeFile(file, executable(format, 0));
  expect(await isSigned(file)).toBe(false);
});

test("lo que no es un ejecutable de Windows no pasa por uno sin firmar", async () => {
  await expect(isSigned(join(dir, "latest.yml"))).rejects.toThrow("latest.yml");
});
