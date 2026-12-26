import { describe, expect, test } from "vitest";
import { enlaceKind, headersOf, loadError, personCheck, removal } from "./reproductor.ts";

const response = { resourceType: "media", status: 206, contentType: "video/mp4" };
const url = "https://cdn.example/v/abc";

test.each([
  ["un MP4", { url }, "file"],
  [
    "un MP4 sin tipo, por su nombre",
    { url: `${url}/video.mp4?t=1`, contentType: "application/octet-stream" },
    "file",
  ],
  ["una lista HLS", { url: `${url}/master.m3u8`, contentType: "text/plain" }, "hls"],
  ["una lista HLS por su tipo", { url, contentType: "application/vnd.apple.mpegurl" }, "hls"],
  [
    "una página que se llama como un video",
    { url: `${url}.mp4`, resourceType: "subFrame", contentType: "" },
    null,
  ],
  [
    "HTML con nombre de video",
    { url: `${url}.mp4`, contentType: "text/html; charset=utf-8" },
    null,
  ],
  ["un trozo de una lista", { url: `${url}/1.ts`, contentType: "video/mp2t" }, null],
  ["un trozo fMP4", { url: `${url}/1.m4s` }, null],
  ["un error", { url, status: 403 }, null],
  ["un script", { url: `${url}.js`, resourceType: "script", contentType: "text/javascript" }, null],
  ["un video que no viene de la red", { url: "blob:https://cdn.example/1" }, null],
])("reconoce %s", (_case, more, kind) => {
  expect(enlaceKind({ ...response, ...more })).toBe(kind);
});

const frame = (more: { url?: string; text?: string; html?: string } = {}) => ({
  url: "https://uno.example/e/1",
  text: "Mi video",
  html: '<head><meta name="robots" content="noindex"></head><video></video>',
  ...more,
});

test("solo da por clara una página en la que nada sugiere que pida una persona", () => {
  expect(personCheck([frame(), frame({ url: "about:blank", text: "", html: "" })])).toBe("clear");
});

test.each([
  "Haz clic en el botón de reproducción para verificar que eres humano",
  "Verify you are human by completing the action below",
  "No soy un robot",
  "Complete the CAPTCHA",
])("no se puede usar una página que dice «%s», aunque sea en un marco", (text) => {
  expect(personCheck([frame(), frame({ text })])).toBe("asks");
});

test.each([
  ["un marco que no se puede leer", null],
  ["un script de captcha", frame({ html: '<script src="https://x.example/recaptcha/api.js">' })],
  ["un marco de un reto", frame({ url: "https://challenges.cloudflare.com/x", text: "" })],
  ["una verificación sin más detalles", frame({ text: "Verificando tu navegador" })],
])("en la duda, por %s, no se pulsa", (_case, doubtful) => {
  expect(personCheck([frame(), doubtful])).toBe("doubt");
});

describe("si la página dice que el video ya no está", () => {
  /** Sin ningún video dentro. */
  const page = (text: string, html = "<head></head><body></body>") => frame({ text, html });

  test.each([
    "Video removed\n¯\\_(ツ)_/¯\n\nThis video has left the building.\n\nRemoved from mp4upload.",
    "File is no longer available as it expired or has been deleted.",
    "Loading...\nThis video is not available",
    "File Not Found",
    "File was deleted",
    "This video has been removed due to a copyright claim.",
    "This video doesn’t exist",
    "Not Found\nThe video you are looking for is not found.",
    "We're sorry!\nWe can't find the video you are looking for.",
    "Sorry, this file does not exist.",
    "404 Not Found",
    "El video fue eliminado por su autor.",
    "Este vídeo ha sido eliminado",
    "Video eliminado",
    "Lo sentimos, este video ya no está disponible.",
    "Video no disponible",
    "Archivo no encontrado",
    "El archivo que buscas no existe",
    "No se encontró el video",
  ])("lo reconoce: %s", (text) => {
    expect(removal([page(text)])).toBe("removed");
  });

  test.each([
    "Karin 01\nThe video removed from his life",
    "Karin 01\nVideo eliminado de su vida",
    "Karin 01\nSubtitle file not found",
    "Karin 01\nEl archivo de subtítulos no existe",
    "Karin 404\nSi el video no está disponible, prueba otro servidor",
    // Una página que cuenta mucho más, como la que trae comentarios.
    `Karin 01\n${"Qué buen capítulo.\n".repeat(100)}Video not found`,
  ])("no lo confunde con otra cosa: %s", (text) => {
    expect(removal([page(text)])).toBe("no");
  });

  test("con un video dentro no se cree, y con uno todavía vacío hay que esperar", () => {
    const text = "File not found";
    expect(removal([page(text, '<video src="/v.mp4"></video>')])).toBe("no");
    expect(removal([page(text, '<video class="jw"><source src="/v.mp4"></video>')])).toBe("no");
    expect(removal([page(text, '<video class="jw" data-src=""></video>')])).toBe("doubt");
  });

  test("lo dice la página, y no uno de sus marcos", () => {
    expect(removal([frame(), page("File not found")])).toBe("no");
    expect(removal([null])).toBe("no");
    expect(removal([])).toBe("no");
  });
});

test("sin marcos que leer tampoco se pulsa", () => {
  expect(personCheck([])).toBe("doubt");
});

test("repite las cabeceras del reproductor, y no las que delatan otra cosa", () => {
  const sent = {
    url,
    resourceType: "xhr",
    referrer: "https://uno.example/",
    headers: { "User-Agent": "Chromium", Range: "bytes=0-", "sec-ch-ua": "x" },
  };
  expect(
    headersOf(sent, [
      { name: "a", value: "1" },
      { name: "b", value: "2" },
    ]),
  ).toEqual({
    "user-agent": "Chromium",
    referer: "https://uno.example/",
    origin: "https://uno.example",
    cookie: "a=1; b=2",
  });
  expect(headersOf({ ...sent, resourceType: "media", referrer: "" }, [])).toEqual({
    "user-agent": "Chromium",
  });
});

test("que un reproductor no cargue es pasajero si es de la red, y no si es de la página", () => {
  // Sin internet, y una conexión rechazada, cortada o que tarda.
  for (const code of [-106, -102, -324, -118, -7, -21]) {
    expect(loadError(code)).toMatchObject({ name: "TransientEnlaceError", isHostMissing: false });
  }
  expect(loadError(-105)).toMatchObject({ isHostMissing: true });
  // Un certificado que no vale, y la ventana que se perdió.
  for (const code of [-202, 0]) expect(loadError(code)).toBeNull();
});
