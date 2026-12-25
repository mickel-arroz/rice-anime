import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { leerFirma } from "../scripts/firma/certificado-de-prueba.ts";
import { digest, installers } from "../scripts/publicacion/archivos.ts";
import { packageVersion } from "../scripts/version.ts";
import { distDir, unpackedProgram } from "./packaged-app.ts";

test.skip(process.platform !== "win32", "Solo se firma en Windows");

const program = () => unpackedProgram();
const resources = () => join(dirname(program()), "resources");
const installer = join(distDir, installers(packageVersion(process.env)).windows);
/** `true` o `false`; quien empaqueta sabe si dio un certificado. */
const { FIRMADO } = process.env;

test("la app y su instalador salen firmados si había certificado, y si no, sin firma", async () => {
  test.skip(!FIRMADO, "FIRMADO no dice qué esperar");
  const app = await leerFirma(program());
  expect(await leerFirma(installer)).toEqual(app);
  if (FIRMADO === "true") expect(app).toMatchObject({ nombre: "CN=rice-anime", intacta: true });
  else expect(app).toBeNull();
});

test("ffmpeg, ffprobe y yt-dlp van tal como se publicaron, sin nuestra firma", async () => {
  const prepared = resolve(import.meta.dirname, "../tools/win32-x64");
  for (const tool of ["ffmpeg.exe", "ffprobe.exe", "yt-dlp/yt-dlp.exe"]) {
    expect(await digest(join(resources(), "tools", tool), "sha256", "hex"), tool).toBe(
      await digest(join(prepared, tool), "sha256", "hex"),
    );
  }
});

test("la app instalada no exigirá una firma de confianza a las actualizaciones", async () => {
  const config = await readFile(join(resources(), "app-update.yml"), "utf8");
  expect(config).toContain("provider: github");
  expect(config).not.toContain("publisherName");
});

test("las actualizaciones anuncian el instalador ya firmado", async () => {
  const latest = await readFile(join(distDir, "latest.yml"), "utf8");
  expect(latest).toContain(`sha512: ${await digest(installer, "sha512", "base64")}`);
});
