import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { powershell } from "../powershell.ts";

/** Hace de GitHub CLI: anota cómo lo llaman y guarda lo que recibe. */
const fakeGh = `
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
appendFileSync(join(__dirname, "llamadas.txt"), args.join(" ") + "\\n");
if (args[1] === "list") console.log(process.env.YA_GUARDADOS ?? "");
if (args[1] === "set") {
  if (process.env.FALLA === args[2]) process.exit(1);
  writeFileSync(join(__dirname, args[2]), readFileSync(0));
}
`;

describe.skipIf(process.platform !== "win32")("cargar el certificado en GitHub", () => {
  let folder: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "rice-anime-gh-"));
    await writeFile(join(folder, "gh.cjs"), fakeGh);
    await writeFile(join(folder, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  const load = (env: Record<string, string> = {}) =>
    powershell("$env:PATH = $env:GH_FALSO + ';' + $env:PATH; & $env:SCRIPT -Repo alguien/prueba", {
      GH_FALSO: folder,
      SCRIPT: join(import.meta.dirname, "cargar-certificado.ps1"),
      ...env,
    });
  const saved = (name: string) => readFile(join(folder, name), "utf8");

  test("guarda un certificado que se abre con su contraseña, y no muestra ninguno de los dos", async () => {
    const output = await load();
    const pfx = await saved("WIN_CSC_LINK");
    const clave = await saved("WIN_CSC_KEY_PASSWORD");

    const subject = await powershell(
      `(New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList ([Convert]::FromBase64String($env:PFX)), $env:CLAVE).Subject`,
      // gh quita el salto de línea del final.
      { PFX: pfx.replace(/\r\n$/, ""), CLAVE: clave.replace(/\r\n$/, "") },
    );
    expect(subject).toBe("CN=rice-anime");

    const calls = await saved("llamadas.txt");
    expect(calls).toContain("secret set WIN_CSC_LINK --repo alguien/prueba");
    for (const secret of [pfx.trim(), clave.trim()]) {
      expect(output).not.toContain(secret);
      expect(calls).not.toContain(secret);
    }
  });

  test("si uno de los dos no se guarda, lo dice", async () => {
    await expect(load({ FALLA: "WIN_CSC_LINK" })).rejects.toThrow(
      "No se pudo guardar WIN_CSC_LINK",
    );
  });

  test("no reemplaza el que ya hay sin preguntar", async () => {
    // Sin nadie que conteste, la pregunta falla.
    await expect(load({ YA_GUARDADOS: "WIN_CSC_LINK" })).rejects.toThrow();
    expect(await saved("llamadas.txt")).not.toContain("secret set");
  });
});
