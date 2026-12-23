import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { publicApiUrl } from "@rice-anime/shared";

export const productionEnvFile = resolve(import.meta.dirname, "../.env.production");

/** Qué se espera de cada valor. Los nombres son los de los secretos del Worker. */
const rules = {
  TURSO_DATABASE_URL: {
    isValid: (value: string) => /^(libsql|https):\/\/[^/]+/.test(value),
    expected: "tiene que empezar por libsql://",
  },
  TURSO_AUTH_TOKEN: { isValid: Boolean, expected: "" },
  BETTER_AUTH_URL: {
    isValid: (value: string) => publicApiUrl.safeParse(value).success,
    expected: "tiene que empezar por https:// y no llevar nada tras el dominio, ni una barra",
  },
  BETTER_AUTH_SECRET: {
    isValid: (value: string) => value.length >= 32,
    expected: "tiene que medir 32 caracteres o más",
  },
  GOOGLE_CLIENT_ID: {
    isValid: (value: string) => value.endsWith(".apps.googleusercontent.com"),
    expected: "tiene que terminar en .apps.googleusercontent.com",
  },
  GOOGLE_CLIENT_SECRET: { isValid: Boolean, expected: "" },
};

type Name = keyof typeof rules;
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
    return rules[name].isValid(value) ? [] : `${name}: ${rules[name].expected}`;
  });
  for (const name of Object.keys(values)) {
    if (!(name in rules)) problems.push(`${name}: sobra, no es un valor de la API`);
  }
  if (problems.length > 0) {
    throw new Error(`Revisa ${file}:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  }
  return values as ProductionEnv;
}
