import { expect, test } from "vitest";
import versions from "./herramientas.json" with { type: "json" };
import { externalNotices, javascriptNotices } from "./prepare-licencias.ts";

test.each(["win32-x64", "linux-x64"] as const)("en %s, ffmpeg va con la LGPL", (key) => {
  const text = externalNotices(versions[key]);

  expect(text).toContain("n9.1-7-gb19b76de55");
  expect(text).toContain("LGPL-3.0.txt");
  expect(text).toContain("https://github.com/FFmpeg/FFmpeg/tree/b19b76de55");
  expect(text).toContain("https://github.com/BtbN/FFmpeg-Builds/tree/autobuild-2026-11-30-12-45");
});

test.each(["darwin-x64", "darwin-arm64"] as const)("en %s, ffmpeg va con la GPL", (key) => {
  const text = externalNotices(versions[key]);

  expect(text).toContain("ffmpeg y ffprobe 9.1");
  expect(text).toContain("https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz");
  expect(text).not.toContain("LGPL");
});

test.each(Object.keys(versions) as (keyof typeof versions)[])(
  "en %s, yt-dlp va con su licencia y su código fuente",
  (key) => {
    const text = externalNotices(versions[key]);

    expect(text).toContain("yt-dlp 2026.12.12");
    expect(text).toContain("GPL-3.0.txt");
    expect(text).toContain("https://github.com/yt-dlp/yt-dlp/tree/2026.12.12");
  },
);

test("el paquete universal de macOS dice que une las dos versiones de ffmpeg; los demás, no", () => {
  expect(externalNotices(versions["linux-x64"])).not.toContain("unidas");

  const text = externalNotices(versions["darwin-x64"], versions["darwin-arm64"]);

  expect(text).toContain("unidas en un solo archivo");
  // Son dos compilaciones de ffmpeg, y una sola de yt-dlp.
  expect(text).toContain("https://ffmpeg.martin-riedl.de/download/macos/amd64/");
  expect(text).toContain("https://ffmpeg.martin-riedl.de/download/macos/arm64/");
  expect(text.match(/yt-dlp_macos\.zip/g)).toHaveLength(1);
});

test("falla si ffmpeg cambia a un origen del que no se sabe la licencia", () => {
  const tools = { ...versions["win32-x64"], ffmpeg: [{ url: "https://example.com/ffmpeg.zip" }] };
  expect(() => externalNotices(tools)).toThrow("https://example.com/ffmpeg.zip");
});

test("cada biblioteca sale una vez, con el texto de su licencia", () => {
  const zod = { name: "zod", version: "4.6.7", identifier: "MIT", text: "Permiso de zod" };
  const react = { name: "react", version: "19.3.1", identifier: "MIT", text: "Permiso de react" };

  const text = javascriptNotices([zod, react, { ...zod }]);

  expect(text.match(/zod 4\.6\.7/g)).toHaveLength(1);
  expect(text).toContain("Permiso de zod");
  expect(text.indexOf("react 19.3.1")).toBeLessThan(text.indexOf("zod 4.6.7"));
});

test("falla si una biblioteca no dice su licencia", () => {
  expect(() => javascriptNotices([{ name: "misteriosa", version: "1.0.0" }])).toThrow("misteriosa");
});
