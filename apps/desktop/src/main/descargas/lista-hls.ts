import type { Resolution } from "../../shared/descargas.ts";
import { UnusableEnlaceError } from "./servidor-http.ts";

/** Una calidad de una lista maestra. */
export interface Variant {
  url: string;
  resolution: Resolution | null;
  /** Su audio, si va en una lista aparte. */
  audioUrl: string | null;
}

/** Algo que hay que bajar para reproducir una lista. */
export interface Part {
  url: string;
  range: { start: number; length: number } | null;
  /** Un trozo del video, legible o cifrado. Lo demás es una clave o un comienzo común. */
  kind: "segment" | "encrypted" | "other";
}

/** Una lista de segmentos. */
export interface MediaList {
  durationSeconds: number;
  parts: Part[];
  /** La misma lista, con cada parte en otra dirección. */
  rewrite(urlOf: (index: number) => string): string;
}

const linesOf = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

/** Los atributos de una etiqueta: `A=1,B="dos, tres"`. */
function attributesOf(line: string) {
  const matches = line.matchAll(/([A-Z0-9-]+)=(?:"([^"]*)"|([^",]*))/g);
  return new Map([...matches].map(([, name, quoted, plain]) => [name, quoted ?? plain ?? ""]));
}

/** ¿Es de esta computadora o de su red? Los nombres que apuntan ahí no se detectan. */
const isLocalHost = (host: string) =>
  /^(localhost|.+\.localhost|0\.0\.0\.0|127\..+|10\..+|192\.168\..+|169\.254\..+)$/.test(host) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
  /^\[(::1?|::ffff:.+|f[cd].+|fe[89ab].+)\]$/.test(host);

/**
 * Una dirección de la lista. Solo de la red, y nunca de la de casa: la lista es de un sitio ajeno, y
 * quien pide es la app.
 */
function resolveUrl(uri: string | undefined, baseUrl: string) {
  const url = uri ? URL.parse(uri, baseUrl) : null;
  const isAllowed =
    url &&
    /^https?:$/.test(url.protocol) &&
    (!isLocalHost(url.hostname) || isLocalHost(new URL(baseUrl).hostname));
  if (!isAllowed) {
    throw new UnusableEnlaceError("La lista HLS trae una dirección que no sirve");
  }
  return url.href;
}

export const pixels = (resolution: Resolution | null) =>
  resolution ? resolution.width * resolution.height : 0;

/** Las calidades de una lista maestra, de la mejor a la peor, o `null` si no es una maestra. */
export function readMaster(text: string, baseUrl: string): Variant[] | null {
  const lines = linesOf(text);
  const audios = lines
    .filter((line) => line.startsWith("#EXT-X-MEDIA:"))
    .map(attributesOf)
    .filter((media) => media.get("TYPE") === "AUDIO");
  const audioOf = (group: string | undefined) => {
    const inGroup = audios.filter((audio) => group && audio.get("GROUP-ID") === group);
    const audio = inGroup.find((one) => one.get("DEFAULT") === "YES") ?? inGroup[0];
    const uri = audio?.get("URI");
    return uri ? resolveUrl(uri, baseUrl) : null;
  };

  const variants = lines.flatMap((line, index) => {
    if (!line.startsWith("#EXT-X-STREAM-INF:")) return [];
    const attributes = attributesOf(line);
    const [, width, height] = /^(\d+)x(\d+)$/.exec(attributes.get("RESOLUTION") ?? "") ?? [];
    return {
      url: resolveUrl(
        lines.slice(index + 1).find((next) => !next.startsWith("#")),
        baseUrl,
      ),
      resolution: width && height ? { width: Number(width), height: Number(height) } : null,
      audioUrl: audioOf(attributes.get("AUDIO")),
      bandwidth: Number(attributes.get("BANDWIDTH") ?? 0),
    };
  });
  if (variants.length === 0) return null;
  return variants
    .sort((a, b) => pixels(b.resolution) - pixels(a.resolution) || b.bandwidth - a.bandwidth)
    .map(({ bandwidth: _, ...variant }) => variant);
}

/** Lo que se copia al reescribir la lista, si no trae más que su número. */
const copiedTag = /^#EXT-X-(VERSION|TARGETDURATION|MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE):/;
const numberTag = /^#EXT-X-[A-Z-]+:\d{1,15}(\.\d{1,6})?$/;
/** Un número de 128 bits. Cualquier otra cosa podría colar atributos en la etiqueta. */
const validIv = /^0x[0-9a-f]{1,32}$/i;

export function readMedia(text: string, baseUrl: string): MediaList {
  const lines = linesOf(text);
  if (lines[0] !== "#EXTM3U") throw new UnusableEnlaceError("Lo que llegó no es una lista HLS");
  const parts: Part[] = [];
  /** Cada línea de la lista nueva. */
  const output: ((urlOf: (index: number) => string) => string)[] = [];
  const add = (part: Part, line: (url: string) => string) => {
    const index = parts.push(part) - 1;
    output.push((urlOf) => line(urlOf(index)));
  };

  let durationSeconds = 0;
  let isEncrypted = false;
  let byteRange: string | undefined;
  /** Donde terminó el rango anterior: el siguiente puede no decir dónde empieza. */
  let rangeEnd = 0;
  const takeRange = (range: string | undefined) => {
    const [, length, start] = /^(\d+)(?:@(\d+))?$/.exec(range ?? "") ?? [];
    if (!length) return null;
    const result = { start: start ? Number(start) : rangeEnd, length: Number(length) };
    rangeEnd = result.start + result.length;
    if (!Number.isSafeInteger(rangeEnd)) {
      throw new UnusableEnlaceError("La lista HLS trae un rango que no sirve");
    }
    return result;
  };

  for (const line of lines) {
    const attributes = attributesOf(line);
    if (line.startsWith("#EXTINF:")) {
      const seconds = Number.parseFloat(line.slice("#EXTINF:".length));
      if (!(seconds >= 0)) throw new UnusableEnlaceError("La lista HLS no dice cuánto dura");
      durationSeconds += seconds;
      output.push(() => `#EXTINF:${seconds},`);
    } else if (line.startsWith("#EXT-X-BYTERANGE:")) {
      byteRange = line.slice("#EXT-X-BYTERANGE:".length);
    } else if (line.startsWith("#EXT-X-MAP:")) {
      const url = resolveUrl(attributes.get("URI"), baseUrl);
      const range = takeRange(attributes.get("BYTERANGE"));
      add({ url, range, kind: "other" }, (to) => `#EXT-X-MAP:URI="${to}"`);
    } else if (line.startsWith("#EXT-X-KEY:")) {
      const method = attributes.get("METHOD");
      isEncrypted = method === "AES-128";
      if (method === "NONE") output.push(() => "#EXT-X-KEY:METHOD=NONE");
      else if (isEncrypted) {
        const iv = attributes.get("IV");
        if (iv !== undefined && !validIv.test(iv)) {
          throw new UnusableEnlaceError("La lista HLS trae un IV que no sirve");
        }
        const url = resolveUrl(attributes.get("URI"), baseUrl);
        add(
          { url, range: null, kind: "other" },
          (to) => `#EXT-X-KEY:METHOD=AES-128,URI="${to}"${iv ? `,IV=${iv}` : ""}`,
        );
      } else throw new UnusableEnlaceError(`El video está protegido con ${method}`);
    } else if (!line.startsWith("#")) {
      const kind = isEncrypted ? "encrypted" : "segment";
      add({ url: resolveUrl(line, baseUrl), range: takeRange(byteRange), kind }, (to) => to);
      byteRange = undefined;
    } else if (copiedTag.test(line)) {
      if (!numberTag.test(line)) {
        throw new UnusableEnlaceError("La lista HLS trae una etiqueta que no sirve");
      }
      output.push(() => line);
    } else if (line === "#EXTM3U" || line === "#EXT-X-DISCONTINUITY") output.push(() => line);
  }
  if (!parts.some(({ kind }) => kind !== "other")) {
    throw new UnusableEnlaceError("La lista HLS no trae ningún segmento");
  }
  output.push(() => "#EXT-X-ENDLIST");
  return {
    durationSeconds,
    parts,
    rewrite: (urlOf) => output.map((line) => line(urlOf)).join("\n"),
  };
}
