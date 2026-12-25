import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * Corre algo en el PowerShell que trae Windows. Los valores van en `env`: en la línea de comandos los
 * vería cualquier otro programa.
 */
export async function powershell(script: string, env: Record<string, string> = {}) {
  const inherited = Object.entries(process.env).filter(
    // El de PowerShell 7, que es la consola de GitHub Actions, trae módulos que este no puede cargar.
    ([name]) => name.toLowerCase() !== "psmodulepath",
  );
  const { stdout } = await run(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      // En Windows, de fábrica, no se puede cargar ningún archivo `.ps1`.
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      `$ErrorActionPreference = "Stop"; [Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`,
    ],
    { env: { ...Object.fromEntries(inherited), ...env }, windowsHide: true },
  );
  return stdout.trim();
}
