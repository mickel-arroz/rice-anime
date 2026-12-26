import { describe, expect, test } from "vitest";
import { findBadTimecodes } from "./codigos-de-tiempo.ts";
import { badTimecode, contentLight } from "./testing.ts";

/** Un OBU de metadatos con un código de tiempo: sus campos en bits, y ceros hasta completar el byte. */
function timecode(...fields: string[]) {
  const bits = fields.join("").replaceAll(" ", "");
  const data = (bits.match(/.{1,8}/g) ?? []).map((byte) => Number.parseInt(byte.padEnd(8, "0"), 2));
  return Buffer.from([0x2a, data.length + 1, 5, ...data]);
}
/** Cómo se cuenta, si va entero, si hay un salto, si se perdió alguna, y el número de la imagen. */
const header = (isFull: boolean) => `01110 ${isFull ? 1 : 0} 0 0 000001010`;
const noOffset = "00000";

describe("un código de tiempo está bien escrito", () => {
  test.each([
    ["sin hora", timecode(header(false), "0", noOffset, "1")],
    ["con más ceros detrás", timecode(header(false), "0", noOffset, "1", "0".repeat(80))],
    ["solo con segundos", timecode(header(false), "1 111011 0", noOffset, "1")],
    ["sin horas", timecode(header(false), "1 111011 1 111011 0", noOffset, "1")],
    ["con todo, por partes", timecode(header(false), "1 111011 1 111011 1 10111", noOffset, "1")],
    ["entero", timecode(header(true), "111011 111011 10111", noOffset, "1")],
    ["con desfase", timecode(header(true), "111011 111011 10111", "00011 101", "1")],
  ])("%s", (_, obu) => {
    expect(findBadTimecodes(obu)).toEqual([]);
  });
});

describe("un código de tiempo está mal escrito", () => {
  test.each([
    ["como los de av1_nvenc", badTimecode],
    ["sin el 1 que lo cierra", timecode(header(false), "0", noOffset, "0")],
    ["con algo después de ese 1", timecode(header(false), "0", noOffset, "1", "0001")],
    ["cortado", Buffer.from("2a02050e", "hex")],
    ["con 60 segundos", timecode(header(true), "111100 000000 00000", noOffset, "1")],
    ["con 60 minutos", timecode(header(true), "000000 111100 00000", noOffset, "1")],
    ["con 24 horas", timecode(header(true), "000000 000000 11000", noOffset, "1")],
  ])("%s", (_, obu) => {
    expect(findBadTimecodes(obu)).toEqual([0]);
  });
});

test("en una imagen, encuentra cada uno y no confunde los demás OBU", () => {
  const opening = Buffer.from("1200", "hex");
  // Una pieza de la imagen cuyo contenido parece un código de tiempo, y con extensión en su cabecera.
  const frame = Buffer.concat([Buffer.from([0x36, 0, badTimecode.length]), badTimecode]);
  const parts = [opening, badTimecode, contentLight, frame, badTimecode];

  const last = opening.length + badTimecode.length + contentLight.length + frame.length;
  expect(findBadTimecodes(Buffer.concat(parts))).toEqual([opening.length, last]);
});

test("el último OBU puede no decir cuánto ocupa", () => {
  const withoutSize = Buffer.concat([Buffer.of(0x28), badTimecode.subarray(2)]);
  expect(findBadTimecodes(Buffer.concat([contentLight, withoutSize]))).toEqual([
    contentLight.length,
  ]);
});
