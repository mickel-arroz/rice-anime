import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { herramientas, withPrograms } from "./testing.ts";
import { createYtDlp } from "./yt-dlp.ts";

let server: Server;
let origin: string;
let referers: (string | undefined)[];
const master = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"
720.m3u8
`;
const pages: Record<string, [type: string, body: string]> = {
  "/mp4": ["text/html", '<title>Uno</title><video src="/v.mp4?t=1"></video>'],
  "/hls": [
    "text/html",
    '<title>Uno</title><video><source src="/m.m3u8" type="application/x-mpegURL"></video>',
  ],
  "/m.m3u8": ["application/x-mpegurl", master],
  "/nada": ["text/html", "<title>Uno</title>"],
};
beforeEach(async () => {
  referers = [];
  server = createServer(({ url = "", headers }, response) => {
    referers.push(headers.referer);
    const [type, body] = pages[url] ?? ["text/plain", ""];
    if (url === "/lento") return;
    response.writeHead(pages[url] ? 200 : 404, { "content-type": type }).end(body);
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

describe("yt-dlp", withPrograms, () => {
  const ask = (path: string, signal = new AbortController().signal) =>
    createYtDlp({ ytDlp: herramientas?.ytDlp ?? "", referer: "https://jkanime.net/" })(
      origin + path,
      signal,
    );

  test("encuentra el video de una página, con las cabeceras para pedirlo", async () => {
    const [mp4, hls, nada] = await Promise.all([ask("/mp4"), ask("/hls"), ask("/nada")]);

    expect(mp4).toEqual({
      url: `${origin}/v.mp4?t=1`,
      kind: "file",
      headers: expect.objectContaining({ "user-agent": expect.any(String) }),
    });
    // La maestra, no una de sus calidades.
    expect(hls).toMatchObject({ url: `${origin}/m.m3u8`, kind: "hls" });
    expect(nada).toBeNull();
    expect(referers).toContain("https://jkanime.net/");
  });

  test("al cancelar se detiene", async () => {
    const controller = new AbortController();
    const asked = ask("/lento", controller.signal);
    setTimeout(() => controller.abort(), 100);
    await expect(asked).rejects.toThrow();
  });
});
