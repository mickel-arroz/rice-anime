import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { powershell } from "../powershell.ts";
import { type Certificado, certificadoDePrueba, leerFirma } from "./certificado-de-prueba.ts";
import { firmar } from "./firmar.ts";

describe.skipIf(process.platform !== "win32")("firma de Windows", () => {
  let folder: string;
  let certificado: Certificado;
  let pfx: string;
  /** Un programa cualquiera, sin firmar. */
  let blank: string;

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "rice-anime firma "));
    certificado = await certificadoDePrueba();
    pfx = join(folder, "prueba.p12");
    await writeFile(pfx, certificado.pfx, "base64");
    blank = join(folder, "programa.exe");
    await powershell(
      "Add-Type -TypeDefinition 'class P { static void Main() {} }' -OutputType ConsoleApplication -OutputAssembly $env:ARCHIVO",
      { ARCHIVO: blank },
    );
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  async function program(name: string) {
    const file = join(folder, name);
    await copyFile(blank, file);
    return file;
  }

  test("el archivo queda firmado con el certificado que se le da", async () => {
    const file = await program("it's [una] app.exe");
    expect(await leerFirma(file)).toBeNull();

    await firmar({ path: file, cscInfo: { file: pfx, password: certificado.clave } });

    expect(await leerFirma(file)).toEqual({
      huella: certificado.huella,
      nombre: "CN=rice-anime",
      // Cambiar un solo byte la rompería.
      intacta: true,
    });
  });

  test("con otra contraseña falla, sin decir cuál se usó", async () => {
    const file = await program("otra.exe");
    const error = await firmar({
      path: file,
      cscInfo: { file: pfx, password: "clave-equivocada" },
    }).catch((error: Error) => error);
    expect(error).toBeInstanceOf(Error);
    expect(JSON.stringify([String(error), error])).not.toContain("clave-equivocada");
    expect(await leerFirma(file)).toBeNull();
  });

  test("un archivo que no se puede firmar hace fallar el empaquetado", async () => {
    const file = join(folder, "texto.exe");
    await copyFile(import.meta.filename, file);
    await expect(
      firmar({ path: file, cscInfo: { file: pfx, password: certificado.clave } }),
    ).rejects.toThrow("texto.exe");
  });

  test("sin certificado no toca el archivo", async () => {
    const file = await program("sin.exe");
    await firmar({ path: file, cscInfo: null });
    expect(await leerFirma(file)).toBeNull();
  });
});
