// Toma el prototipo aprobado de F5 y le pone encima lo de F6.
//   node build.mjs                  las tres variantes, en variantes.html
//   node build.mjs --final <ruta>   solo la elegida, sin selector de variantes
import { readFileSync, writeFileSync } from "node:fs";
const here = (f) => new URL(f, import.meta.url);
const read = (f) => readFileSync(here(f), "utf8").replaceAll("\r\n", "\n");
let html = read("../../f5/prototipo.html");
const swap = (from, to) => { if (!html.includes(from)) throw new Error(`No está: ${from}`); html = html.replace(from, () => to); };
for (const f of ["header", "strip", "aside", "watching", "results", "downloads", "stateOf", "inspect", "detail", "nowInfo", "load", "render"]) {
  if (html.includes(`function ${f}(`)) swap(`function ${f}(`, `function ${f}F5(`);
  else swap(`const ${f} = (`, `const ${f}F5 = (`);
}
swap("const dock = () =>", "const dockF5 = () =>");
// Los nombres de los estados: el de los Episodios apartados.
swap('queued: "En cola", failed: "Descarga fallida"', 'queued: "En cola", apart: "Te espera", failed: "Descarga fallida"');
swap('queued: ["en cola"],', 'queued: ["en cola"], apart: ["te espera", "te esperan"],');
swap('queued: "En cola", failed: "Falló"', 'queued: "En cola", apart: "Te espera", failed: "Falló"');
swap('"Se descargará" : "En cola", failed', '"Se descargará" : "En cola", apart: "Te espera", failed');
// De qué Sitio y Servidor de video salió.
swap("`Bajó ${r.when}`}. ${file(slug, n)}`", "`Bajó ${r.when}${cameFrom(r)}`}. ${file(slug, n)}`");
swap("La cola baja de uno en uno, del más antiguo al más nuevo.", "La cola baja de uno en uno, del más antiguo al más nuevo.${S.wait.length ? \" Los que te esperan no la detienen.\" : \"\"}");
html = html.replace('"La cola baja de uno en uno, del más antiguo al más nuevo.${', "`La cola baja de uno en uno, del más antiguo al más nuevo.${").replace('no la detienen." : ""}"', 'no la detienen." : ""}`');

const at = process.argv.indexOf("--final");
const isFinal = at > 0;
const cut = html.indexOf("/* ---------- Barra del prototipo ---------- */");
if (cut < 0) throw new Error("No está la barra de F5");
const parts = isFinal ? ["comun.js", "a.js", "barra.js"] : ["comun.js", "a.js", "b.js", "c.js", "barra.js"];
html = `${html.slice(0, cut)}${parts.map(read).join("\n")}</script>\n</body>\n</html>\n`;
swap("PROTOTIPO F5 - rice-anime", "PROTOTIPO F6 - rice-anime");
swap("</style>", `${read("comun.css")}${isFinal ? "" : read("descartadas.css")}</style>`);
writeFileSync(isFinal ? process.argv[at + 1] : here("variantes.html"), html);
