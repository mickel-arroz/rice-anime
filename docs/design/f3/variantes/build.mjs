import { readFileSync, writeFileSync } from "node:fs";
const [font, out] = process.argv.slice(2);
const f = readFileSync(font).toString("base64");
const css = readFileSync(new URL("estilos.css", import.meta.url), "utf8");
const js = readFileSync(new URL("proto.js", import.meta.url), "utf8");
writeFileSync(out, `<!doctype html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PROTOTIPO F3 - rice-anime</title>
<style>
${css}
/* Geist Mono (latín) incrustada, para que se abra sin conexión. */
@font-face { font-family: "Geist Mono Variable"; font-weight: 100 900; src: url(data:font/woff2;base64,${f}) format("woff2"); }
</style>
</head>
<body>
<div id="root"></div>
<script>
${js}</script>
</body>
</html>
`);
