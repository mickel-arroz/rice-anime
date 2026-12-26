import { expect, test } from "vitest";
import { downloadPhoto } from "./photo.ts";

const googlePhoto = "https://lh3.googleusercontent.com/a/foto=s96-c";

const respondWith = (body: BodyInit, type: string) => async () =>
  new Response(body, { headers: { "content-type": type } });

test("entrega la foto de Google como URL data:", async () => {
  const photo = await downloadPhoto(googlePhoto, respondWith("abc", "image/png"));

  expect(photo).toBe("data:image/png;base64,YWJj");
});

test.each([
  "http://lh3.googleusercontent.com/a/foto",
  "https://googleusercontent.com.example.com/foto",
  "https://example.com/foto.png",
  "file:///C:/foto.png",
  "no es una url",
])("no pide fotos fuera de Google por https: %s", async (url) => {
  let requested = false;
  const photo = await downloadPhoto(url, async () => {
    requested = true;
    return new Response("abc", { headers: { "content-type": "image/png" } });
  });

  expect(photo).toBeNull();
  expect(requested).toBe(false);
});

test("descarta lo que no es una imagen de mapa de bits, o pesa demasiado", async () => {
  const huge = new Uint8Array(1024 * 1024 + 1);

  expect(await downloadPhoto(googlePhoto, respondWith("<svg/>", "image/svg+xml"))).toBeNull();
  expect(await downloadPhoto(googlePhoto, respondWith("<html>", "text/html"))).toBeNull();
  expect(await downloadPhoto(googlePhoto, respondWith(huge, "image/png"))).toBeNull();
});

test("sin conexión o con un error de Google, no hay foto", async () => {
  const offline = async () => {
    throw new TypeError("fetch failed");
  };
  const missing = async () => new Response("abc", { status: 404 });

  expect(await downloadPhoto(googlePhoto, offline)).toBeNull();
  expect(await downloadPhoto(googlePhoto, missing)).toBeNull();
});
