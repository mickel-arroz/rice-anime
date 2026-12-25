import { spawn } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { certificadoDePrueba } from "./certificado-de-prueba.ts";

// Empaqueta con un certificado de usar y tirar, para probar la firma sin el del dueño del repo.

const { pfx, clave } = await certificadoDePrueba();
/** Basta un trozo: nadie lo escribiría entero en una sola línea. */
const secrets = { "La contraseña": clave, "El certificado": pfx.slice(200, 260) };

const child = spawn("pnpm run package", {
  shell: true,
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, WIN_CSC_LINK: pfx, WIN_CSC_KEY_PASSWORD: clave },
});
const output: Buffer[] = [];
for (const stream of [child.stdout, child.stderr]) {
  stream.on("data", (chunk: Buffer) => {
    output.push(chunk);
    process.stdout.write(chunk);
  });
}
const code = await new Promise((done) => child.on("close", done));
if (code !== 0) throw new Error(`El empaquetado terminó con el código ${code}`);

const dist = resolve(import.meta.dirname, "../../dist");
const written = (await readdir(dist)).filter((name) => /\.(ya?ml|json)$/.test(name));
const places = [
  { place: "la salida", content: Buffer.concat(output) },
  ...(await Promise.all(
    [...written, "win-unpacked/resources/app.asar"].map(async (name) => ({
      place: name,
      content: await readFile(join(dist, name)),
    })),
  )),
];
for (const { place, content } of places) {
  for (const [name, secret] of Object.entries(secrets)) {
    if (content.includes(secret)) throw new Error(`${name} aparece en ${place}`);
  }
}
console.log(
  `Ni el certificado ni su contraseña aparecen en: ${places.map((p) => p.place).join(", ")}`,
);
