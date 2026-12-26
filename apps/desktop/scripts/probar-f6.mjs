// Abre la app de F6 con los Sitios de verdad y datos de prueba propios, para la comprobación del dueño.
// Uso, desde la raíz del repo: node apps/desktop/scripts/probar-f6.mjs. Todo queda en la carpeta prueba-f6 de tu usuario.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "../../..");
const desktop = join(root, "apps/desktop");
const api = join(root, "apps/api/src");
const prueba = process.env.PRUEBA_F6 ?? join(homedir(), "prueba-f6");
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
run("1/3 Preparando (la primera vez baja unos 200 MB)...", "pnpm install --frozen-lockfile", root);
run("2/3 Programas de video...", "pnpm exec install-electron && pnpm tools", desktop);
run("3/3 Compilando la app...", "pnpm exec electron-vite build --mode smoke", desktop);

const env = { ...process.env, LOCAL_DB_PATH: join(prueba, "api.db"), PORT: "0" };
const seeded = execFileSync(process.execPath, [join(api, "seed-local.ts")], {
  env,
  encoding: "utf8",
});
const token = /RICE_ANIME_SESSION_TOKEN=(\S+)/.exec(seeded)?.[1] ?? "";
const server = spawn(process.execPath, [join(api, "local.ts")], {
  env,
  stdio: ["ignore", "pipe", "ignore"],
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
console.log(`\nAbriendo la app. Elige como carpeta: ${join(prueba, "Anime")}`);
console.log("Para terminar: icono de rice-anime junto al reloj, clic derecho, Salir.\n");
const log = openSync(join(prueba, "registro.txt"), "a");
const preload = process.env.PRUEBA_PRELOAD ? ["-r", process.env.PRUEBA_PRELOAD] : [];
const app = spawn(
  createRequire(join(desktop, "package.json"))("electron"),
  [...preload, desktop, `--user-data-dir=${join(prueba, "datos")}`],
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
