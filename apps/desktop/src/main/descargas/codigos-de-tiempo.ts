import { imagesBlockBytes } from "@rice-anime/shared";
import type { PartialFile } from "../file-guard.ts";
import { findAv1Samples, type Sample } from "./mp4.ts";

/** Los tipos de OBU, las piezas de un video AV1, que importan aquí. */
const obuTypes = { metadata: 5, padding: 15 };
const timecodeMetadata = 5;

interface FixOptions {
  signal: AbortSignal;
  /** Se llama antes de tocarlo, cuando ya no se pierde nada de él: si esto se corta, basta con repetirlo. */
  onSafe(): void;
}

/**
 * Le quita a un MP4 los códigos de tiempo mal escritos que `av1_nvenc` pone en cada imagen. Un reproductor
 * que lee con la tarjeta gráfica, como VLC, los rechaza y deja la pantalla en negro.
 *
 * Los convierte en relleno, que todos se saltan. Cada uno es cambiar un byte en su sitio: el archivo pesa
 * lo mismo, no hace falta una copia, y sirve en todo momento, se corte donde se corte. Si algo falla lo
 * deja como esté: solo falla si se detiene `signal`.
 */
export async function removeBadTimecodes(
  file: Pick<PartialFile, "read" | "write" | "sync">,
  sizeBytes: number,
  { signal, onSafe }: FixOptions,
) {
  try {
    const tracks = await findAv1Samples(file.read, sizeBytes);
    if (!tracks) return;
    let hasFixed = false;
    for (const samples of tracks) {
      for await (const { position, bytes } of readSamples(file, samples, sizeBytes)) {
        signal.throwIfAborted();
        for (const at of findBadTimecodes(bytes)) {
          if (!hasFixed) {
            await file.sync();
            onSafe();
            hasFixed = true;
          }
          const header = ((bytes[at] ?? 0) & ~(0xf << 3)) | (obuTypes.padding << 3);
          await file.write(Uint8Array.of(header), position + at);
        }
      }
    }
    if (hasFixed) await file.sync();
  } catch (error) {
    signal.throwIfAborted();
    console.error("No se pudieron quitar los códigos de tiempo de un video:", error);
  }
}

/** Lo que hay en cada muestra. Las lee de muchas en muchas: van casi seguidas. */
async function* readSamples(
  { read }: Pick<PartialFile, "read">,
  samples: Iterable<Sample>,
  fileBytes: number,
) {
  let block: Uint8Array = Uint8Array.of();
  let blockAt = 0;
  for (const { position, sizeBytes } of samples) {
    if (position + sizeBytes > fileBytes || sizeBytes > imagesBlockBytes) {
      throw new Error("El índice no dice bien dónde están las imágenes");
    }
    if (position < blockAt || position + sizeBytes > blockAt + block.length) {
      blockAt = position;
      block = await read(position, imagesBlockBytes);
      // Una imagen cortada parecería mal escrita.
      if (block.length < sizeBytes) throw new Error("No se pudo leer una imagen entera");
    }
    yield { position, bytes: block.subarray(position - blockAt, position - blockAt + sizeBytes) };
  }
}

/** Dónde empieza, en una imagen, cada OBU con un código de tiempo mal escrito. */
export function findBadTimecodes(image: Uint8Array): number[] {
  const found: number[] = [];
  for (let at = 0; at < image.length; ) {
    const header = image[at] ?? 0;
    const hasExtension = (header & 0b100) !== 0;
    const hasSize = (header & 0b10) !== 0;
    const start = at + (hasExtension ? 2 : 1);
    // Sin su tamaño, llega hasta el final.
    const size = hasSize ? readLeb128(image, start) : { value: image.length - start, bytes: 0 };
    const from = start + size.bytes;
    const data = image.subarray(from, from + size.value);
    const isMetadata = ((header >> 3) & 0xf) === obuTypes.metadata;
    if (isMetadata && data[0] === timecodeMetadata && !isTimecode(data.subarray(1))) found.push(at);
    at = from + size.value;
  }
  return found;
}

/** Un número en trozos de 7 bits, y los bytes que ocupa. */
function readLeb128(bytes: Uint8Array, at: number) {
  let value = 0;
  for (let index = 0; index < 8; index++) {
    const byte = bytes[at + index] ?? 0;
    value += (byte & 0x7f) * 2 ** (7 * index);
    if (byte < 0x80) return { value, bytes: index + 1 };
  }
  return { value, bytes: 8 };
}

/**
 * Si está bien escrito, según `metadata_timecode` de la especificación de AV1: justo detrás de sus datos va
 * un 1, y después solo ceros.
 */
function isTimecode(data: Uint8Array) {
  let at = 0;
  const read = (length: number) => {
    let value = 0;
    for (const end = at + length; at < end; at++) {
      value = value * 2 + (((data[at >> 3] ?? 0) >> (7 - (at & 7))) & 1);
    }
    return value;
  };
  // Cómo se cuenta, y si hay algún salto.
  read(5);
  const isFull = read(1) === 1;
  read(2);
  // El número de la imagen.
  read(9);
  const max = { seconds: 59, minutes: 59, hours: 23 };
  if (isFull) {
    if (read(6) > max.seconds || read(6) > max.minutes || read(5) > max.hours) return false;
  } else if (read(1) === 1) {
    if (read(6) > max.seconds) return false;
    if (read(1) === 1) {
      if (read(6) > max.minutes) return false;
      if (read(1) === 1 && read(5) > max.hours) return false;
    }
  }
  read(read(5));
  if (read(1) !== 1) return false;
  while (at < data.length * 8) if (read(1) !== 0) return false;
  return true;
}
