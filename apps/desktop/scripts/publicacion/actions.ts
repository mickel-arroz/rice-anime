import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Ejecuta un programa y devuelve lo que escribe. Falla con su error si termina mal. */
async function output(program: string, args: string[]) {
  const { stdout } = await run(program, args, { maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

export type Gh = (...args: string[]) => Promise<string>;

/** GitHub CLI. Toma el repo y el token de `GH_REPO` y `GH_TOKEN`. */
export const gh: Gh = (...args) => output("gh", args);
export const git = (...args: string[]) => output("git", args);

export function required(env: NodeJS.ProcessEnv, name: string) {
  const value = env[name];
  if (!value) throw new Error(`Falta la variable ${name}`);
  return value;
}

/** Para el cuerpo de un script: si falla, el motivo sale en la página de la ejecución. */
export async function report(main: () => Promise<void>) {
  try {
    await main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const escaped = message.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
    console.error(`::error::${escaped}`);
    process.exitCode = 1;
  }
}
