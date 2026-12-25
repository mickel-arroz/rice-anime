import { maxPhotoBytes, photoTimeoutMs } from "@rice-anime/shared";

/** Sin SVG, que puede llevar código. */
const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * Baja la foto de Google y la entrega como URL `data:`. Así la CSP de la ventana no permite
 * imágenes remotas. Devuelve `null` si no se pudo o si no es una foto de Google.
 */
export async function downloadPhoto(url: string, fetch: typeof globalThis.fetch) {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "https:" || !hostname.endsWith(".googleusercontent.com")) return null;

    // Sin redirecciones, que podrían llevar a otro sitio.
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(photoTimeoutMs),
    });
    const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!response.ok || !response.body || !imageTypes.includes(type)) return null;

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > maxPhotoBytes) return null;
      chunks.push(chunk);
    }
    return `data:${type};base64,${Buffer.concat(chunks).toString("base64")}`;
  } catch {
    return null;
  }
}
