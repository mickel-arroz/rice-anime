import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { herramientasIn } from "../src/main/descargas/herramientas.ts";
import { prepareTools, tarProgram } from "./prepare-tools.ts";

const { platform } = process;
const exe = platform === "win32" ? ".exe" : "";
let dir: string;
let server: Server;
let base: string;
let requests: string[];
/** Lo que sirve el sitio, por su ruta. */
let archives: Record<string, Buffer>;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "rice-anime-tools-"));
  requests = [];
  const ffmpeg = archive("ffmpeg", { [`v9/bin/ffmpeg${exe}`]: "f", [`v9/bin/ffprobe${exe}`]: "p" });
  const ytDlp = archive("yt-dlp", { [`yt-dlp_x${exe}`]: "y", "_internal/lib": "b" });
  archives = { "/ffmpeg.tar": ffmpeg, "/yt-dlp.tar": ytDlp };
  server = createServer(({ url = "" }, response) => {
    requests.push(url);
    // Las releases de GitHub redirigen a otro sitio.
    if (!url.startsWith("/cdn")) return response.writeHead(302, { location: `/cdn${url}` }).end();
    response.end(archives[url.slice(4)]);
  }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

function archive(name: string, files: Record<string, string>) {
  const source = join(dir, "source", name);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(source, path, ".."), { recursive: true });
    writeFileSync(join(source, path), content);
  }
  const file = join(dir, `${name}.tar`);
  execFileSync(tarProgram(platform), ["-cf", `${name}.tar`, "-C", `source/${name}`, "."], {
    cwd: dir,
  });
  return readFileSync(file);
}
const sha256 = (data?: Buffer) =>
  createHash("sha256")
    .update(data ?? "")
    .digest("hex");
const tools = () => ({
  ffmpeg: [
    {
      url: `${base}/ffmpeg.tar`,
      sha256: sha256(archives["/ffmpeg.tar"]),
      extract: [`./v9/bin/ffmpeg${exe}`, `./v9/bin/ffprobe${exe}`],
    },
  ],
  "yt-dlp": { url: `${base}/yt-dlp.tar`, sha256: sha256(archives["/yt-dlp.tar"]) },
});

test("deja cada programa donde lo busca la app, y no lo vuelve a bajar", async () => {
  const target = join(dir, "tools");
  await prepareTools(tools(), target);

  const found = herramientasIn(target, platform);
  expect(Object.values(found).map((path) => readFileSync(path, "utf8"))).toEqual(["f", "p", "y"]);
  expect(readFileSync(join(target, "yt-dlp/_internal/lib"), "utf8")).toBe("b");
  expect(requests).toHaveLength(4);

  await prepareTools(tools(), target);
  expect(requests).toHaveLength(4);
});

test("si cambia la versión fijada, los reemplaza", async () => {
  const target = join(dir, "tools");
  await prepareTools(tools(), target);
  archives["/yt-dlp.tar"] = archive("otro", { [`yt-dlp${exe}`]: "nuevo" });
  await prepareTools(tools(), target);

  expect(readFileSync(herramientasIn(target, platform).ytDlp, "utf8")).toBe("nuevo");
});

test.each(["/ffmpeg.tar", "/yt-dlp.tar"])(
  "falla si %s no coincide con su SHA-256, y no deja el programa",
  async (path) => {
    const target = join(dir, "tools");
    const expected = tools();
    archives[path] = Buffer.concat([archives[path] ?? Buffer.of(), Buffer.of(1)]);

    await expect(prepareTools(expected, target)).rejects.toThrow("SHA-256");
    const { ffmpeg, ytDlp } = herramientasIn(target, platform);
    expect(existsSync(path === "/ffmpeg.tar" ? ffmpeg : ytDlp)).toBe(false);
    // La siguiente vez no la da por buena.
    await expect(prepareTools(expected, target)).rejects.toThrow("SHA-256");
  },
);
