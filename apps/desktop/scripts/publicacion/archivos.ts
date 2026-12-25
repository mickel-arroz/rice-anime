import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

export const checksumsFile = "SHA256SUMS";

/** Los nombres que les pone `electron-builder.ts`. */
export const installers = (version: string) => ({
  windows: `rice-anime-${version}-win-x64.exe`,
  mac: `rice-anime-${version}-mac-universal.dmg`,
  deb: `rice-anime-${version}-linux-amd64.deb`,
  appImage: `rice-anime-${version}-linux-x86_64.AppImage`,
});

export async function digest(
  file: string,
  algorithm: "sha256" | "sha512",
  encoding: "hex" | "base64",
) {
  const hash = createHash(algorithm);
  await pipeline(createReadStream(file), hash);
  return hash.digest(encoding);
}

/**
 * Comprueba que en la carpeta está todo lo que se publica, y nada más, y que los metadatos con los
 * que se actualiza la app corresponden a esos archivos. Con unos que no correspondan, ninguna copia
 * instalada podría actualizarse.
 */
export async function checkArtifacts(dir: string, version: string) {
  const { windows, mac, deb, appImage } = installers(version);
  const metadata = { "latest.yml": [windows], "latest-linux.yml": [appImage, deb] };
  const expected = [windows, `${windows}.blockmap`, mac, deb, appImage, ...Object.keys(metadata)];

  const found = await readdir(dir);
  const missing = expected.filter((name) => !found.includes(name));
  if (missing.length > 0) throw new Error(`Faltan archivos por publicar: ${missing.join(", ")}`);
  const extra = found.filter((name) => !expected.includes(name));
  if (extra.length > 0) throw new Error(`Hay archivos que no se esperaban: ${extra.join(", ")}`);

  for (const [name, files] of Object.entries(metadata)) {
    const text = await readFile(join(dir, name), "utf8");
    const announced = /^version: (.+)$/m.exec(text)?.[1];
    if (announced !== version) throw new Error(`${name} anuncia la versión ${announced}`);

    const hashes = new Map(
      [...text.matchAll(/^ +- url: (.+)\n +sha512: (.+)$/gm)].map(([, url, hash]) => [url, hash]),
    );
    if ([...hashes.keys()].toSorted().join() !== files.toSorted().join()) {
      throw new Error(`${name} tendría que anunciar ${files.join(" y ")}`);
    }
    for (const file of files) {
      if (hashes.get(file) !== (await digest(join(dir, file), "sha512", "base64"))) {
        throw new Error(`${file} no es el que anuncia ${name}: cambió después de empaquetarlo`);
      }
    }
  }
}

/** Escribe `SHA256SUMS` con los archivos de la carpeta, como lo haría `sha256sum`. */
export async function writeChecksums(dir: string) {
  const lines: string[] = [];
  for (const name of (await readdir(dir)).toSorted()) {
    if (name !== checksumsFile) {
      lines.push(`${await digest(join(dir, name), "sha256", "hex")}  ${name}\n`);
    }
  }
  await writeFile(join(dir, checksumsFile), lines.join(""));
}

/** Si un ejecutable de Windows lleva una firma. No comprueba de quién. */
export async function isSigned(file: string) {
  const handle = await open(file);
  try {
    const { buffer: header } = await handle.read(Buffer.alloc(4096), 0, 4096, 0);
    const start = header.readUInt32LE(0x3c);
    if (start > 3000 || header.toString("latin1", start, start + 4) !== "PE\0\0") {
      throw new Error(`${file} no es un ejecutable de Windows`);
    }
    // La tabla de directorios empieza más tarde en los de 64 bits. El quinto es el de las firmas.
    const optional = start + 24;
    const directories = optional + (header.readUInt16LE(optional) === 0x20b ? 112 : 96);
    return header.readUInt32LE(directories + 4 * 8 + 4) > 0;
  } finally {
    await handle.close();
  }
}
