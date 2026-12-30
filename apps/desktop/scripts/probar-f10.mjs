// Abre la app de F10 con los Sitios de verdad y datos de prueba propios, para la comprobación del dueño.
// Uso, desde la raíz del repo: node apps/desktop/scripts/probar-f10.mjs [--sin animeav1] [--borrar]
// Todo queda en la carpeta prueba-f10 del repo, que git no ve. No toca la app instalada ni producción.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parseArgs } from "node:util";

const root = join(import.meta.dirname, "../../..");
const desktop = join(root, "apps/desktop");
const api = join(root, "apps/api/src");
const prueba = join(root, "prueba-f10");

const { values } = parseArgs({
  options: { sin: { type: "string", multiple: true }, borrar: { type: "boolean" } },
});

if (values.borrar) {
  rmSync(prueba, { recursive: true, force: true, maxRetries: 5 });
  console.log(`Borrada ${prueba}, con sus videos.`);
  process.exit(0);
}

const { sitiosActivos } = await import("@rice-anime/shared");
const ids = sitiosActivos.map(({ id }) => id);
const apagados = values.sin ?? [];
const activos = ids.filter((id) => !apagados.includes(id));
if (apagados.some((id) => !ids.includes(id)) || activos.length === 0) {
  console.error(`Con --sin, uno de estos, y que quede alguno: ${ids.join(", ")}`);
  process.exit(1);
}

mkdirSync(join(prueba, "Anime"), { recursive: true });

const run = (text, command, cwd) => {
  console.log(text);
  const { status } = spawnSync(command, {
    cwd,
    shell: true,
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (status !== 0) throw new Error(`Falló: ${command}`);
};
run("1/3 Preparando...", "pnpm install --frozen-lockfile", root);
run("2/3 Programas de video...", "pnpm exec install-electron && pnpm tools", desktop);
run("3/3 Compilando la app...", "pnpm exec electron-vite build --mode smoke", desktop);

const env = {
  ...process.env,
  LOCAL_DB_PATH: join(prueba, "api.db"),
  PORT: "0",
  RICE_ANIME_SITIOS_ACTIVOS: activos.join(","),
};
const seeded = execFileSync(process.execPath, [join(api, "seed-local.ts")], {
  env,
  encoding: "utf8",
});
const token = /RICE_ANIME_SESSION_TOKEN=(\S+)/.exec(seeded)?.[1] ?? "";
const log = openSync(join(prueba, "registro.txt"), "a");
const server = spawn(process.execPath, [join(api, "local.ts")], {
  env,
  stdio: ["ignore", "pipe", log],
});
let said = "";
const apiUrl = await new Promise((resolve, reject) => {
  server.stdout.on("data", (chunk) => {
    said += chunk;
    const url = /API local en (\S+)\s/.exec(said)?.[1];
    if (url) resolve(url);
  });
  server.on("exit", () => reject(new Error(`La API no arrancó: ${said}`)));
});
console.log(`\nSitios activos: ${activos.join(", ")}`);
console.log(`Abriendo la app en la pantalla de la izquierda. Carpeta: ${join(prueba, "Anime")}`);
console.log("Para terminar: icono de rice-anime junto al reloj, clic derecho, Salir.\n");
const app = spawn(
  createRequire(join(desktop, "package.json"))("electron"),
  [
    "-r",
    process.env.PRUEBA_PRELOAD ?? join(import.meta.dirname, "pantalla-izquierda.cjs"),
    desktop,
    `--user-data-dir=${join(prueba, "datos")}`,
  ],
  {
    env: {
      ...process.env,
      RICE_ANIME_API_URL: apiUrl,
      RICE_ANIME_SESSION_TOKEN: token,
      RICE_ANIME_SKIP_PROTOCOL: "1",
    },
    // Lo que cuenta la app, para saber después por qué falló algo.
    stdio: ["ignore", log, log],
  },
);
app.on("exit", () => {
  server.kill();
  console.log("Cerrada. Tus datos de prueba siguen en", prueba);
  process.exit(0);
});
