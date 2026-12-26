import { maxMp4IndexBytes } from "@rice-anime/shared";

/** Lo que dura una pista. */
export interface Track {
  kind: "video" | "audio";
  seconds: number;
  /** Lo que dura su muestra más larga: si es mucho, ahí falta un trozo. */
  longestSeconds: number;
}

interface Box {
  type: string;
  headerBytes: number;
  /** Con su cabecera. */
  sizeBytes: number;
}

/** La caja que empieza ahí, o `null` si no hay ninguna. `leftBytes` es lo que queda de archivo. */
function readBox(header: Buffer, leftBytes: number): Box | null {
  if (header.length < 8) return null;
  const type = header.toString("latin1", 4, 8);
  if (!/^[a-zA-Z0-9 ]{4}$/.test(type)) return null;
  const short = header.readUInt32BE(0);
  // Un 0 es "hasta el final", y un 1, que el tamaño va después, en 64 bits.
  if (short === 0) return { type, headerBytes: 8, sizeBytes: leftBytes };
  if (short !== 1) return short < 8 ? null : { type, headerBytes: 8, sizeBytes: short };
  if (header.length < 16) return null;
  const sizeBytes = Number(header.readBigUInt64BE(8));
  return sizeBytes < 16 ? null : { type, headerBytes: 16, sizeBytes };
}

/** Un segmento fMP4: si está entero, cortado, o entero con algo detrás. */
export function inspectBoxes(bytes: Buffer): "whole" | "cut" | "extra" {
  let hasMedia = false;
  for (let at = 0; at < bytes.length; ) {
    const box = readBox(bytes.subarray(at, at + 16), bytes.length - at);
    if (!box) return hasMedia ? "extra" : "cut";
    at += box.sizeBytes;
    if (at > bytes.length) return "cut";
    hasMedia ||= box.type === "mdat";
  }
  return hasMedia ? "whole" : "cut";
}

/** Las cajas de dentro de otra, por su tipo. */
function childrenOf(bytes: Buffer, type: string) {
  const found: Buffer[] = [];
  for (let at = 0; at < bytes.length; ) {
    const box = readBox(bytes.subarray(at, at + 16), bytes.length - at);
    if (!box) break;
    if (box.type === type) found.push(bytes.subarray(at + box.headerBytes, at + box.sizeBytes));
    at += box.sizeBytes;
  }
  return found;
}

/** La primera de ese tipo, o una vacía. */
const childOf = (bytes: Buffer, type: string) => childrenOf(bytes, type)[0] ?? Buffer.of();

/** La tabla con las muestras de una pista. */
const sampleTableOf = (track: Buffer) => childOf(childOf(childOf(track, "mdia"), "minf"), "stbl");

/** Lo que dura la muestra más larga, en las unidades de la pista. */
function longestSample(track: Buffer) {
  const times = childOf(sampleTableOf(track), "stts");
  let longest = 0;
  for (let at = 8; at + 8 <= times.length; at += 8) {
    longest = Math.max(longest, times.readUInt32BE(at + 4));
  }
  return longest;
}

/** Las pistas de video y de audio del índice, por lo que suman sus muestras. */
function tracksOf(index: Buffer): Track[] {
  return childrenOf(index, "trak").flatMap((track) => {
    const media = childOf(track, "mdia");
    const kind = childOf(media, "hdlr").toString("latin1", 8, 12);
    const [header] = childrenOf(media, "mdhd");
    if (!header || (kind !== "vide" && kind !== "soun")) return [];
    const isLong = header[0] === 1;
    if (header.length < (isLong ? 32 : 20)) return [];
    const scale = header.readUInt32BE(isLong ? 20 : 12);
    const duration = isLong ? Number(header.readBigUInt64BE(24)) : header.readUInt32BE(16);
    return {
      kind: kind === "vide" ? ("video" as const) : ("audio" as const),
      seconds: duration / scale,
      longestSeconds: longestSample(track) / scale,
    };
  });
}

type Read = (position: number, length: number) => Promise<Uint8Array>;

/** Las cajas de fuera de un archivo, y dónde empieza cada una. Si algo no parece una, ahí terminan. */
async function* topBoxes(read: Read, fileBytes: number) {
  for (let at = 0; at < fileBytes; ) {
    const box = readBox(Buffer.from(await read(at, 16)), fileBytes - at);
    if (!box) return;
    yield { ...box, at };
    at += box.sizeBytes;
  }
}

/** Lo que hay en el índice. Uno enorme no se lee: queda vacío. */
async function readIndex(read: Read, { at, headerBytes, sizeBytes }: Box & { at: number }) {
  if (sizeBytes > maxMp4IndexBytes) return Buffer.of();
  return Buffer.from(await read(at + headerBytes, sizeBytes - headerBytes));
}

/** Dónde está una muestra: una imagen, o un trozo de sonido. */
export interface Sample {
  position: number;
  sizeBytes: number;
}

/**
 * Las muestras de cada pista de video AV1. En un MP4 hecho de fragmentos no están en el índice, y no salen.
 */
export async function findAv1Samples(read: Read, sizeBytes: number) {
  for await (const box of topBoxes(read, sizeBytes)) {
    if (box.type !== "moov") continue;
    return childrenOf(await readIndex(read, box), "trak").flatMap((track) => {
      const table = sampleTableOf(track);
      const formats = childOf(table, "stsd").subarray(8);
      return childrenOf(formats, "av01").length > 0 ? [samplesOf(table)] : [];
    });
  }
  return [];
}

/** Las muestras de una pista: el índice dice dónde empieza cada grupo, y cuántas van seguidas en él. */
function* samplesOf(table: Buffer): Generator<Sample> {
  const [sizes] = childrenOf(table, "stsz");
  const [groups] = childrenOf(table, "stsc");
  const [long] = childrenOf(table, "co64");
  const offsets = long ?? childrenOf(table, "stco")[0];
  if (!sizes || !groups || !offsets) return;
  const commonBytes = sizes.readUInt32BE(4);
  const count = sizes.readUInt32BE(8);
  const lastRun = groups.readUInt32BE(4) - 1;
  let sample = 0;
  let run = 0;
  for (let group = 0; group < offsets.readUInt32BE(4) && sample < count; group++) {
    // Cada tanda dice desde qué grupo vale, contando desde el 1.
    while (run < lastRun && groups.readUInt32BE(8 + 12 * (run + 1)) <= group + 1) run++;
    let position = long
      ? Number(long.readBigUInt64BE(8 + 8 * group))
      : offsets.readUInt32BE(8 + 4 * group);
    for (let left = groups.readUInt32BE(12 + 12 * run); left > 0 && sample < count; left--) {
      const sizeBytes = commonBytes || sizes.readUInt32BE(12 + 4 * sample);
      yield { position, sizeBytes };
      position += sizeBytes;
      sample++;
    }
  }
}

/** Si un MP4 está entero, y sus pistas. No lo decodifica: solo lee su índice. */
export async function readMp4(
  read: Read,
  sizeBytes: number,
): Promise<{ isWhole: boolean; tracks: Track[] }> {
  let tracks: Track[] = [];
  const seen = new Set<string>();
  for await (const box of topBoxes(read, sizeBytes)) {
    if (box.at + box.sizeBytes > sizeBytes) return { isWhole: false, tracks };
    if (box.type === "moov") tracks = tracksOf(await readIndex(read, box));
    seen.add(box.type);
  }
  return { isWhole: seen.has("moov") && seen.has("mdat"), tracks };
}
