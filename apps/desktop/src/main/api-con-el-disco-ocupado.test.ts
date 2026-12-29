import { pbkdf2 } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApiClient } from "./api-client.ts";
import { createFileGuard } from "./file-guard.ts";

/** Un disco lento: cada operación ocupa su hilo un rato, como una de verdad. */
const disk = vi.hoisted(() => ({ isSlow: false }));

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  const slowly = <Args extends unknown[], T>(operation: (...args: Args) => Promise<T>) =>
    async function slow(...args: Args) {
      // Node hace estas cuentas en los mismos hilos que las operaciones de archivos.
      if (disk.isSlow) await promisify(pbkdf2)("", "", 30_000, 64, "sha512");
      return operation(...args);
    };
  return {
    ...original,
    realpath: slowly(original.realpath as (path: string) => Promise<string>),
    stat: slowly(original.stat as (path: string) => Promise<unknown>),
  };
});

let dir: string;
beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), "rice-anime-disco-ocupado-")));
});
afterEach(() => {
  disk.isSlow = false;
  return rm(dir, { recursive: true, force: true });
});

test("la API responde a tiempo aunque un disco lento tenga miles de operaciones pedidas", async () => {
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ status: "ok" }));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  // Con un nombre, y no una IP: es lo que se busca en los hilos de los archivos.
  const baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
  const api = createApiClient({ baseUrl, fetch });
  await mkdir(join(dir, "Anime", "Karin"), { recursive: true });
  await writeFile(join(dir, "Anime", "Karin", "01.mp4"), "un video");
  const guard = createFileGuard({
    ...{ platform: process.platform, home: join(dir, "Ana"), env: {} },
    ...{ createdFile: join(dir, "creados.json"), appFolders: [] },
  });
  const opened = await guard.openRoot(join(dir, "Anime"));
  if (!opened.ok) throw new Error(opened.problem);

  disk.isSlow = true;
  let done = 0;
  const listed = Array.from({ length: 4000 }, async () => {
    const files = await opened.root.listFiles("Karin");
    done++;
    return files.length;
  });
  const status = await api.getStatus();
  const doneBefore = done;
  disk.isSlow = false;

  expect(status).toBe("ok");
  // Respondió con casi todas por hacer, y ninguna se pierde.
  expect(doneBefore).toBeLessThan(1000);
  expect(new Set(await Promise.all(listed))).toEqual(new Set([1]));
  server.close();
});
