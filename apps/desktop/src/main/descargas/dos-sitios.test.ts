import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AnimeEnCola } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import {
  dir,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  prepareDescargas,
  serveVideo,
  setUp,
} from "./testing-descargas.ts";

prepareDescargas();

const enAnimeAV1 = (...args: Parameters<typeof enCola>): AnimeEnCola => ({
  ...enCola(...args),
  sitio: "animeav1",
});
const readJson = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8"));

test("el mismo Episodio de dos Fichas con el mismo slug son dos Descargas, cada una en su carpeta", async () => {
  const api = fakeApi(enAnimeAV1("karin", "Karin", 1), enCola("karin", "Karin", 1));
  const { sync, descargas } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));

  expect(api.reports).toMatchObject([
    { sitio: "animeav1", slug: "karin", number: 1, result: "completed", reason: null },
    { sitio: "jkanime", slug: "karin", number: 1, result: "completed", reason: null },
  ]);
  expect(await files("Karin")).toEqual(["01.mp4"]);
  expect(await files("Karin (karin)")).toEqual(["01.mp4"]);
  expect(await readJson("carpetas.json")).toEqual({
    "animeav1/karin": "Karin",
    "jkanime/karin": "Karin (karin)",
  });
  expect(descargas.getState().terminadas).toHaveLength(2);
});

test("si también está ocupada la del slug, la carpeta dice el Sitio", async () => {
  await mkdir(join(folder, "Karin"));
  await mkdir(join(folder, "Karin (karin)"));
  const api = fakeApi(
    enCola("karin-2005", "Karin", 1),
    enCola("karin", "Karin", 1),
    enAnimeAV1("karin", "Karin", 1),
  );
  const { sync } = setUp({ api, enlaces: { Uno: enlace(await serveVideo()) } });
  await sync();

  expect(await files()).toEqual(["Karin", "Karin (karin)", "Karin (karin, AnimeAV1)"]);
  expect(await readJson("carpetas.json")).toEqual({
    "jkanime/karin-2005": "Karin",
    "jkanime/karin": "Karin (karin)",
    "animeav1/karin": "Karin (karin, AnimeAV1)",
  });
});

test("una que falla no cambia la del otro Sitio", async () => {
  const api = fakeApi(enAnimeAV1("karin", "Karin", 1), enCola("karin", "Karin", 1));
  const { sync, tested, descargas } = setUp({
    api,
    enlaces: { Uno: enlace(await serveVideo()) },
    retryMs: [],
  });
  const { resolve } = tested;
  tested.resolve = async (servidor) => (tested.tried.length > 1 ? resolve(servidor) : null);
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));

  expect(descargas.getState().terminadas).toMatchObject([
    { sitio: "jkanime", number: 1, last: null },
    { sitio: "animeav1", number: 1, exitosa: null, last: { status: "failed" } },
  ]);
});
