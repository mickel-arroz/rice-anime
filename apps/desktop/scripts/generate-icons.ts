/**
 * Genera los iconos de la app y el favicon a partir de `brand/logo.svg`. Los archivos generados
 * se versionan: solo hay que correrlo (`pnpm --filter @rice-anime/desktop icons`) si cambia el
 * logo o la paleta.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { palette } from "../src/shared/palette.ts";

const root = resolve(import.meta.dirname, "..");
const logo = readFileSync(resolve(root, "brand/logo.svg"), "utf8");
const paths = logo.match(/<path [^>]*>/g)?.join("");
if (!paths) throw new Error("brand/logo.svg no tiene trazos");

/** El azul de la marca no cambia con el acento del modo claro. */
const light = { tile: "#3346C8", glyph: palette.onAccent.light };
/** El trazo, en el azul oscuro de la marca, y no en el negro del tema oscuro. */
const dark = { tile: palette.accent.dark, glyph: "#10132A" };

/** Cómo se dibuja el logo, en unidades de su caja de 24x24. */
interface Drawing {
  /** Cuánto del fondo ocupa la caja. */
  scale: number;
  stroke: number;
  /** Altura del logo que cae en el centro del fondo. El dibujo va de 3 a 20: su centro es 11.5. */
  centerY: number;
}
const regular: Drawing = { scale: 0.72, stroke: 2, centerY: 11.5 };
/** De 20 a 32 px: menos aire y trazo más grueso, para que se lea. */
const small: Drawing = { scale: 0.86, stroke: 2.4, centerY: 11.5 };
/** A 16 px los trazos miden 2 px justos y caen sobre la cuadrícula de píxeles. */
const tiny: Drawing = { scale: 1, stroke: 3, centerY: 12 };

function drawingFor(size: number) {
  if (size <= 16) return tiny;
  return size <= 32 ? small : regular;
}

/** Cómo colocar los trazos en el centro de un lienzo de 100x100, con un fondo de lado `side`. */
function placeLogo({ scale, centerY }: Drawing, side = 100) {
  const zoom = (side * scale) / 24;
  return `translate(${round(50 - 12 * zoom)} ${round(50 - centerY * zoom)}) scale(${round(zoom)})`;
}

/** Icono en un lienzo de 100x100. `margin` es el aire transparente alrededor del fondo. */
function iconSvg(drawing: Drawing, { margin = 0, themed = false } = {}) {
  const side = 100 - margin * 2;
  const style = themed
    ? `<style>@media (prefers-color-scheme:dark){.t{fill:${dark.tile}}.g{stroke:${dark.glyph}}}</style>`
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>rice-anime</title>${style}` +
    `<rect class="t" x="${margin}" y="${margin}" width="${side}" height="${side}" rx="${round(side * 0.225)}" fill="${light.tile}"/>` +
    `<g class="g" transform="${placeLogo(drawing, side)}" fill="none" stroke="${light.glyph}" stroke-width="${drawing.stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>\n`
  );
}

function round(value: number) {
  return Number(value.toFixed(3));
}

/** La marca de la esquina: dice el estado con su forma, y no solo con su color. */
type Badge = "circle" | "square";

/**
 * El icono de la bandeja. Lleva los colores del tema oscuro, que se ven en una barra clara o en una
 * oscura. Con `template` es la plantilla de la barra de menús de macOS: solo cuenta lo opaco, y el
 * sistema pone el color.
 */
function trayPng(size: number, badge?: Badge, { template = false } = {}) {
  const drawing = template ? { ...regular, scale: 1 } : drawingFor(size);
  /** En píxeles enteros, para que los bordes salgan nítidos. */
  const units = (part: number) => (Math.max(1, Math.round(size * part)) * 100) / size;
  const side = units(0.4);
  const gap = units(0.06);
  const shape = (grow: number, fill: string) => {
    const from = 100 - side - grow;
    const radius = badge === "circle" ? side / 2 + grow : side * 0.12;
    return badge
      ? `<rect x="${from}" y="${from}" width="${side + grow * 2}" height="${side + grow * 2}" rx="${radius}" fill="${fill}"/>`
      : "";
  };
  const badgeColor = badge === "circle" ? palette.accent.dark : palette.alert.dark;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    // Un hueco alrededor de la marca la separa del logo sobre cualquier fondo.
    `<mask id="hueco"><rect width="100" height="100" fill="#fff"/>${shape(gap, "#000")}</mask><g mask="url(#hueco)">` +
    (template ? "" : `<rect width="100" height="100" rx="22.5" fill="${dark.tile}"/>`) +
    `<g transform="${placeLogo(drawing)}" fill="none" stroke="${template ? "#000" : dark.glyph}" stroke-width="${drawing.stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></g>` +
    `${shape(0, template ? "#000" : badgeColor)}</svg>`;
  return new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
}

function png(size: number, margin = 0) {
  const svg = iconSvg(drawingFor(size), { margin });
  return new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
}

/** ICO con un PNG por tamaño, que Windows admite desde Vista. */
function ico(sizes: number[], draw: (size: number) => Buffer = png) {
  const images = sizes.map((size) => draw(size));
  const header = Buffer.alloc(6 + sizes.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  images.forEach((image, index) => {
    const entry = 6 + index * 16;
    // Un byte por lado: 256 se escribe como 0.
    header.writeUInt8((sizes[index] ?? 0) % 256, entry);
    header.writeUInt8((sizes[index] ?? 0) % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

/** ICNS: cada bloque lleva un tipo de 4 letras, su largo y un PNG. */
function icns(entries: [type: string, size: number][]) {
  // La plantilla de macOS deja 100 px de aire en un lienzo de 1024.
  const margin = 9.766;
  const blocks = entries.map(([type, size]) => block(type, png(size, margin)));
  return block("icns", Buffer.concat(blocks));
}

function block(type: string, data: Buffer) {
  const header = Buffer.alloc(8);
  header.write(type, "ascii");
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
}

function write(path: string, data: string | Buffer) {
  const file = resolve(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  console.log(path);
}

// `build/` es donde electron-builder busca los iconos por convención.
write("build/icon.ico", ico([16, 20, 24, 32, 40, 48, 64, 128, 256]));
write(
  "build/icon.icns",
  icns([
    ["ic11", 32], // 16x16@2x
    ["ic12", 64], // 32x32@2x
    ["ic07", 128],
    ["ic13", 256], // 128x128@2x
    ["ic08", 256],
    ["ic14", 512], // 256x256@2x
    ["ic09", 512],
    ["ic10", 1024], // 512x512@2x
  ]),
);
write("build/icon.png", png(512));
for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
  write(`build/icons/${size}x${size}.png`, png(size));
}
// La bandeja: un `.ico` para Windows, un PNG para Linux y la plantilla de macOS, a 1x y a 2x.
const trayIcons = [["normal"], ["descargando", "circle"], ["verificacion", "square"]] as const;
for (const [name, badge] of trayIcons) {
  write(
    `build/bandeja/${name}.ico`,
    ico([16, 20, 24, 32, 40, 48], (size) => trayPng(size, badge)),
  );
  write(`build/bandeja/${name}.png`, trayPng(32, badge));
  write(`build/bandeja/${name}-mac.png`, trayPng(18, badge, { template: true }));
  write(`build/bandeja/${name}-mac@2x.png`, trayPng(36, badge, { template: true }));
}
write("src/renderer/public/favicon.svg", iconSvg(small, { themed: true }));
