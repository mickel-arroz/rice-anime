// Toma el prototipo aprobado de F4 y le pone encima lo de F5.
import { readFileSync, writeFileSync } from "node:fs";
const here = (f) => new URL(f, import.meta.url);
let html = readFileSync(here("../../f4/prototipo.html"), "utf8").replaceAll("\r\n", "\n");
const swap = (from, to) => { if (!html.includes(from)) throw new Error(`No está: ${from}`); html = html.replace(from, () => to); };
for (const f of ["header", "strip", "settings", "load", "render"]) swap(`function ${f}(`, `function ${f}F4(`);
swap("PROTOTIPO F4 - rice-anime", "PROTOTIPO F5 - rice-anime");
swap("</style>", `${readFileSync(here("f5.css"), "utf8")}</style>`);
const cut = html.indexOf("/* ---------- Barras del prototipo ---------- */");
if (cut < 0) throw new Error("No está la barra de F4");
html = `${html.slice(0, cut)}${readFileSync(here("f5.js"), "utf8")}</script>\n</body>\n</html>\n`;
writeFileSync(here("variantes.html"), html);
