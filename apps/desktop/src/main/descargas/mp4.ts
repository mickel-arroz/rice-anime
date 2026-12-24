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

/** Lo que puede ocupar el índice de un video: el de un Episodio pesa cerca de 1 MB. */
const maxIndexBytes = 64 * 1024 ** 2;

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

/** Lo que dura la muestra más larga, en las unidades de la pista. */
function longestSample(media: Buffer) {
  const [info = Buffer.of()] = childrenOf(media, "minf");
  const [table = Buffer.of()] = childrenOf(info, "stbl");
  const [times = Buffer.of()] = childrenOf(table, "stts");
  let longest = 0;
  for (let at = 8; at + 8 <= times.length; at += 8) {
    longest = Math.max(longest, times.readUInt32BE(at + 4));
  }
  return longest;
}

/** Las pistas de video y de audio del índice, por lo que suman sus muestras. */
function tracksOf(index: Buffer): Track[] {
  return childrenOf(index, "trak").flatMap((track) => {
    const [media = Buffer.of()] = childrenOf(track, "mdia");
    const kind = childrenOf(media, "hdlr")[0]?.toString("latin1", 8, 12);
    const [header] = childrenOf(media, "mdhd");
    if (!header || (kind !== "vide" && kind !== "soun")) return [];
    const isLong = header[0] === 1;
    if (header.length < (isLong ? 32 : 20)) return [];
    const scale = header.readUInt32BE(isLong ? 20 : 12);
    const duration = isLong ? Number(header.readBigUInt64BE(24)) : header.readUInt32BE(16);
    return {
      kind: kind === "vide" ? ("video" as const) : ("audio" as const),
      seconds: duration / scale,
      longestSeconds: longestSample(media) / scale,
    };
  });
}

/** Si un MP4 está entero, y sus pistas. No lo decodifica: solo lee su índice. */
export async function readMp4(
  read: (position: number, length: number) => Promise<Uint8Array>,
  sizeBytes: number,
): Promise<{ isWhole: boolean; tracks: Track[] }> {
  const readBuffer = async (at: number, length: number) => Buffer.from(await read(at, length));
  let tracks: Track[] = [];
  const seen = new Set<string>();
  const hasAll = () => seen.has("moov") && seen.has("mdat");
  for (let at = 0; at < sizeBytes; ) {
    const box = readBox(await readBuffer(at, 16), sizeBytes - at);
    if (!box) return { isWhole: hasAll(), tracks };
    if (at + box.sizeBytes > sizeBytes) return { isWhole: false, tracks };
    if (box.type === "moov" && box.sizeBytes <= maxIndexBytes) {
      tracks = tracksOf(await readBuffer(at + box.headerBytes, box.sizeBytes - box.headerBytes));
    }
    seen.add(box.type);
    at += box.sizeBytes;
  }
  return { isWhole: hasAll(), tracks };
}
