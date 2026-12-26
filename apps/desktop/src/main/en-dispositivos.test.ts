import type { AnimeEnDispositivo } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createEnDispositivos } from "./en-dispositivos.ts";
import { enJkanime } from "./testing.ts";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const laptop: AnimeEnDispositivo = {
  dispositivoId: "0b7e6a52-3c1d-4f0a-9a55-5d1c3f1f2a10",
  episodios: [{ number: 1, result: "completed", finishedAt: "2026-12-24T20:00:00.000Z" }],
};

test("pide a la API lo de un Anime, y si después falla recuerda lo último que supo de él", async () => {
  const paths: string[] = [];
  let respond = async () => Response.json([laptop]);
  const enDispositivos = createEnDispositivos({
    request: (path) => {
      paths.push(path);
      return respond();
    },
  });
  expect(await enDispositivos.get(enJkanime("karin"))).toEqual([laptop]);
  expect(paths).toEqual(["/descargas/jkanime/karin/dispositivos"]);

  respond = async () => new Response(null, { status: 500 });
  expect(await enDispositivos.get(enJkanime("karin"))).toEqual([laptop]);
  // De este no se sabe nada, y no es lo mismo que no estar en ninguno.
  expect(await enDispositivos.get(enJkanime("bleach"))).toBeNull();
  await expect(enDispositivos.get(enJkanime("../karin"))).rejects.toThrow();
});
