// Toma el prototipo aprobado de F3 y le pone encima lo de F4.
import { readFileSync, writeFileSync } from "node:fs";
const here = (f) => new URL(f, import.meta.url);
let html = readFileSync(here("../../f3/prototipo.html"), "utf8");
const swap = (from, to) => { if (!html.includes(from)) throw new Error(`No está: ${from}`); html = html.replace(from, () => to); };
for (const f of ["detail", "header", "settings", "dock", "downloads", "render", "load", "next"]) swap(`function ${f}(`, `function ${f}F3(`);
swap("if (!n || !S.on ||", "if (!n ||");
swap("PROTOTIPO F3 - rice-anime", "PROTOTIPO F4 - rice-anime");
swap("</style>", `${readFileSync(here("f4.css"), "utf8")}</style>`);
const cut = html.indexOf("if (!clean) {\n  document.body.classList");
if (cut < 0) throw new Error("No está la barra de F3");
html = `${html.slice(0, cut)}${readFileSync(here("f4.js"), "utf8")}</script>\n</body>\n</html>\n`;
writeFileSync(here("variantes.html"), html);
