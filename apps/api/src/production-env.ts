import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { minAuthSecretLength, publicApiUrl } from "@rice-anime/shared";

const productionEnvFile = resolve(import.meta.dirname, "../.env.production");

const rule = (isValid: (value: string) => boolean, expected: string) => (value: string) =>
  isValid(value) ? undefined : expected;

/** Qué tiene de malo cada valor, si algo. Los nombres son los de los secretos del Worker. */
const rules = {
  // Con `wss://` la conexión no se puede compartir entre peticiones del Worker.
  TURSO_DATABASE_URL: rule(
    (value) => /^(libsql|https):\/\/[^/]+/.test(value),
    "tiene que empezar por libsql://",
  ),
  TURSO_AUTH_TOKEN: () => undefined,
  BETTER_AUTH_URL: (value: string) => publicApiUrl.safeParse(value).error?.issues[0]?.message,
  BETTER_AUTH_SECRET: rule(
    (value) => value.length >= minAuthSecretLength,
    `tiene que medir ${minAuthSecretLength} caracteres o más`,
  ),
  GOOGLE_CLIENT_ID: rule(
    (value) => value.endsWith(".apps.googleusercontent.com"),
    "tiene que terminar en .apps.googleusercontent.com",
  ),
  GOOGLE_CLIENT_SECRET: () => undefined,
};

type Name = keyof typeof rules;
/** Variables y secretos del Worker. */
export type ProductionEnv = Record<Name, string>;

/**
 * Lee los valores de producción. Solo mira el archivo, no las variables de la terminal, para que
 * las migraciones y el despliegue usen siempre lo mismo. Los errores nunca incluyen los valores.
 */
export function readProductionEnv(file = productionEnvFile): ProductionEnv {
  if (!existsSync(file)) {
    throw new Error(`No existe ${file}. Créalo copiando .env.production.example.`);
  }
  const values = parseEnv(readFileSync(file, "utf8"));
  const names = Object.keys(rules) as Name[];

  const problems = names.flatMap((name) => {
    const value = values[name];
    if (!value?.trim()) return `${name}: falta`;
    if (/\s/.test(value)) return `${name}: tiene espacios o saltos de línea`;
    const problem = rules[name](value);
    return problem ? `${name}: ${problem}` : [];
  });
  for (const name of Object.keys(values)) {
    if (!(name in rules)) problems.push(`${name}: sobra, no es un valor de la API`);
  }
  if (problems.length > 0) {
    throw new Error(`Revisa ${file}:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  }
  return values as ProductionEnv;
}
