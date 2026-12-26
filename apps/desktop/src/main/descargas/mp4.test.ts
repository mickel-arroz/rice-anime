import { expect, test } from "vitest";
import { inspectBoxes, readMp4 } from "./mp4.ts";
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
