import type { EnlaceDirecto } from "./enlaces.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

/** Una respuesta que recibió la página del reproductor. */
export interface PlayerResponse {
  url: string;
  /** Como lo llama Electron: `mainFrame`, `subFrame`, `xhr`, `media`… */
  resourceType: string;
  status: number;
  contentType: string;
}

/** Qué tipo de Enlace directo es una respuesta, o `null` si no es el video. */
export function enlaceKind({
  url,
  resourceType,
  status,
  contentType,
}: PlayerResponse): EnlaceDirecto["kind"] | null {
  const target = URL.parse(url);
  if (!target || !/^https?:$/.test(target.protocol) || status < 200 || status >= 300) return null;
  // Un documento no es un video aunque su nombre termine en ".mp4".
  if (/^(main|sub)Frame$/.test(resourceType) || /text\/html/i.test(contentType)) return null;
  const extension = /\.(\w+)$/.exec(target.pathname)?.[1]?.toLowerCase() ?? "";
  if (/mpegurl/i.test(contentType) || extension === "m3u8") return "hls";
  // Trozos de una lista: no son el video entero.
  if (/mp2t/i.test(contentType) || ["ts", "m4s"].includes(extension)) return null;
  const isVideo = /^video\//i.test(contentType) || ["mp4", "mkv", "webm"].includes(extension);
  return isVideo ? "file" : null;
}

/** Los códigos de Chromium cuando la red no deja cargar una página. */
const errNameNotResolved = -105;
const errTimedOut = -7;
const errNetworkChanged = -21;
const errEmptyResponse = -324;

/** Lo que significa que la página de un reproductor no cargara, o `null` si esperar no lo arregla. */
export function loadError(code: number) {
  const isHostMissing = code === errNameNotResolved;
  // Del -100 al -199 son los de la conexión; después van los del certificado.
  const isNetwork =
    (code <= -100 && code > -200) ||
    [errTimedOut, errNetworkChanged, errEmptyResponse].includes(code);
  if (!isNetwork) return null;
  return new TransientEnlaceError(`No cargó: ${code}`, { isHostMissing });
}

/** Lo que se ve en un marco de la página, o `null` si no se pudo leer. */
export type FrameContent = { url: string; text: string; html: string } | null;

const personText = /captcha|turnstile|\bhuman[oa]?s?\b|\brobots?\b/i;
const doubtfulText = /verif|cloudflare/i;
// Sin "robot": casaría con `<meta name="robots">`.
const doubtfulHtml = /captcha|turnstile|challenges\.cloudflare|\bhuman[oa]?s?\b/i;

/**
 * Si la página pide demostrar que hay una persona. Solo se puede pulsar en una `clear`: en una que lo
 * pide (`asks`) no hay nada que hacer, y en la duda (`doubt`) tampoco se pulsa.
 */
export function personCheck(frames: FrameContent[]): "asks" | "doubt" | "clear" {
  if (frames.some((frame) => frame && personText.test(frame.text))) return "asks";
  const isClear = (frame: FrameContent) =>
    frame !== null &&
    !doubtfulText.test(frame.text) &&
    !doubtfulHtml.test(frame.html) &&
    !doubtfulHtml.test(frame.url);
  return frames.length > 0 && frames.every(isClear) ? "clear" : "doubt";
}

/** Cómo dicen los Servidores que ya no tienen un video. Es lo primero de su línea, no parte de un título. */
const removedText =
  /^(?:video removed$|(?:the |this )?(?:file|video) (?:(?:is|was) )?(?:no longer available|not available|not found|unavailable|deleted|removed)\b)/im;

/** Si la página dice que el video ya no está. Muchos lo dicen con un 200, y no con un 404. */
export function isRemoved([main]: FrameContent[]) {
  return Boolean(main && removedText.test(main.text) && !/<video\b/i.test(main.html));
}

/** Lo demás lo pone quien descarga, o delata que no es el navegador. */
const forwarded = ["user-agent", "accept-language", "referer", "origin"];

interface SentRequest {
  url: string;
  resourceType: string;
  /** Electron no pone el `Referer` ni el `Origin` entre las cabeceras. */
  referrer: string;
  headers: Record<string, string>;
}

export const forwardedHeaders = (headers: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(headers)
      .map(([name, value]) => [name.toLowerCase(), value] as const)
      .filter(([name]) => forwarded.includes(name)),
  );

/** Las cabeceras para pedir el video como lo pidió el reproductor. */
export function headersOf(
  { url, resourceType, referrer, headers }: SentRequest,
  cookies: { name: string; value: string }[],
): Record<string, string> {
  const result: Record<string, string> = forwardedHeaders(headers);
  const from = URL.parse(referrer);
  if (from) {
    result.referer ??= referrer;
    // El navegador solo lo envía en las peticiones de un script a otro sitio.
    if (resourceType === "xhr" && from.origin !== URL.parse(url)?.origin) {
      result.origin ??= from.origin;
    }
  }
  if (cookies.length > 0) {
    result.cookie = cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  }
  return result;
}
