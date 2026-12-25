// Toma el prototipo aprobado de F6 y le pone encima lo de F7.
//   node build.mjs                  las tres variantes, en variantes.html
//   node build.mjs --final <ruta>   solo la elegida, sin selector de variantes
import { readFileSync, writeFileSync } from "node:fs";
const here = (f) => new URL(f, import.meta.url);
const read = (f) => readFileSync(here(f), "utf8").replaceAll("\r\n", "\n");
let html = read("../../f6/prototipo.html");
const swap = (from, to) => { if (!html.includes(from)) throw new Error(`No está: ${from}`); html = html.replace(from, () => to); };
swap("function render()", "function renderF6()");
swap("function load(", "function loadF6(");
swap("function settings()", "function settingsF6()");
// La sección va entre la franja y las dos columnas.
swap('${X.strip()}<div class="columns">', '${X.strip()}${X.nuevos()}<div class="columns">');
// Una carátula que falta: el fondo liso de `AnimeImage`.
swap("const poster = (slug) => {", 'const poster = (slug) => {\n  if (animes[slug].blank) return \'<span class="blank7"></span>\';');

const at = process.argv.indexOf("--final");
const isFinal = at > 0;
const cut = html.indexOf("/* ---------- Barra del prototipo ---------- */");
if (cut < 0) throw new Error("No está la barra de F6");
const parts = isFinal ? ["comun.js", "a.js", "barra.js"] : ["comun.js", "a.js", "b.js", "c.js", "barra.js"];
html = `${html.slice(0, cut)}${parts.map(read).join("\n")}</script>\n</body>\n</html>\n`;
swap("PROTOTIPO F6 - rice-anime", "PROTOTIPO F7 - rice-anime");
swap("</style>", `${read("comun.css")}${isFinal ? "" : read("descartadas.css")}</style>`);
writeFileSync(isFinal ? process.argv[at + 1] : here("variantes.html"), html);
