import { expect, test } from "vitest";
import { findAv1Samples, inspectBoxes, readMp4 } from "./mp4.ts";
import { sampleHls, sampleMp4, withPrograms } from "./testing.ts";
import { dir, prepareDescargas } from "./testing-descargas.ts";

prepareDescargas();

const read = (bytes: Buffer) =>
  readMp4(async (at, length) => bytes.subarray(at, at + length), bytes.length);

test("dice cuánto dura cada pista, y si el archivo llegó entero", withPrograms, async () => {
  const mp4 = sampleMp4(dir, "320x180");
  expect(await read(mp4)).toEqual({
    isWhole: true,
    tracks: [
      { kind: "video", seconds: expect.closeTo(1, 1), longestSeconds: expect.closeTo(1 / 24, 2) },
    ],
  });
  for (const length of [20, mp4.length >> 1, mp4.length - 1]) {
    expect(await read(mp4.subarray(0, length))).toMatchObject({ isWhole: false });
  }
  // Lo que algunos dejan detrás no le quita nada.
  expect(await read(Buffer.concat([mp4, Buffer.alloc(50)]))).toMatchObject({ isWhole: true });
});

test("distingue un segmento cortado de uno con algo detrás", withPrograms, () => {
  const segment = sampleHls(dir, "v", { streams: "audio", fmp4: true })["/v-1.m4s"] ?? Buffer.of();
  expect(inspectBoxes(segment)).toBe("whole");
  expect(inspectBoxes(segment.subarray(0, -1))).toBe("cut");
  expect(inspectBoxes(Buffer.concat([segment, Buffer.alloc(30)]))).toBe("extra");
});

/** Una caja con esos números de 32 bits, o con otras cajas dentro. */
function box(type: string, ...content: (number | Buffer)[]) {
  const data = Buffer.concat(
    content.map((one) => {
      if (typeof one !== "number") return one;
      const bytes = Buffer.alloc(4);
      bytes.writeUInt32BE(one);
      return bytes;
    }),
  );
  const header = Buffer.alloc(8);
  header.writeUInt32BE(header.length + data.length);
  header.write(type, 4, "latin1");
  return Buffer.concat([header, data]);
}

test("en un video de más de 4 GB, dice dónde está cada imagen AV1", async () => {
  // Dos grupos de dos imágenes, y otro de una, más allá de los 4 GB.
  const table = box(
    "stbl",
    box("stsd", 0, 1, box("av01")),
    box("stsc", 0, 2, 1, 2, 1, 3, 1, 1),
    box("stsz", 0, 0, 5, 10, 20, 30, 40, 50),
    box("co64", 0, 3, 0, 1000, 0, 2000, 1, 0),
  );
  const mp4 = box("moov", box("trak", box("mdia", box("minf", table))));

  const tracks = await findAv1Samples(
    async (at, length) => mp4.subarray(at, at + length),
    mp4.length,
  );

  expect(tracks?.map((samples) => [...samples])).toEqual([
    [
      { position: 1000, sizeBytes: 10 },
      { position: 1010, sizeBytes: 20 },
      { position: 2000, sizeBytes: 30 },
      { position: 2030, sizeBytes: 40 },
      { position: 2 ** 32, sizeBytes: 50 },
    ],
  ]);
});
