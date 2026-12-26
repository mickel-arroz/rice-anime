import { mkdtempSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { EnlaceDirecto } from "./enlaces.ts";
import { sampleMp4, withPrograms } from "./testing.ts";
import {
  dir,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  prepareDescargas,
  serve,
  setUp,
} from "./testing-descargas.ts";

prepareDescargas();

/** Un video de verdad que dura eso, y pesa poco. */
const videoOf = (seconds: number) =>
  sampleMp4(mkdtempSync(join(dir, "video-")), "128x72", { seconds, rate: 1 });

/**
 * Karin está en los dos Sitios, y ninguno dice cuánto pesan sus Episodios. `durations` es lo que dura, en
 * segundos, el video de cada Servidor que lo da. Todos son a 1080p.
 */
async function openKarin(numbers: number[], durations: Record<string, number>) {
  const videos: Record<string, Buffer> = {};
  const enlaces: Record<string, EnlaceDirecto> = {};
  const heights: Record<string, number> = {};
  for (const [name, seconds] of Object.entries(durations)) {
    const video = videoOf(seconds);
    videos[name] = video;
    enlaces[name] = enlace(await serve((_request, response) => response.end(video)));
    heights[name] = 1080;
  }
  const fichas = (["animeav1", "jkanime"] as const).map((sitio) => ({ sitio, slug: "karin" }));
  const api = fakeApi({ ...enCola("karin", "Karin", ...numbers), sitio: "animeav1", fichas });
  const opened = setUp({
    ...{ api, enlaces, durations, heights, retryMs: [] },
    porSitio: { animeav1: ["MP4Upload"], jkanime: ["VOE"] },
  });
  return { ...opened, api, videos };
}

test(
  "un aviso de que se eliminó no se guarda si otro Servidor da el Episodio",
  withPrograms,
  async () => {
    const { sync, videos } = await openKarin([1], { MP4Upload: 75, VOE: 1400 });
    await sync();
    expect(await readFile(join(folder, "Karin", "01.mp4"))).toEqual(videos.VOE);
  },
);

test(
  "un Anime de Episodios cortos se baja, y solo el primero se busca en todas partes",
  withPrograms,
  async () => {
    const { sync, api, tested } = await openKarin([1, 2], { MP4Upload: 180 });
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "completed" }, { result: "completed" }]),
    );
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
    expect(tested.visited).toEqual(["animeav1", "jkanime", "animeav1"]);
  },
);

test(
  "con otro Episodio largo en esta PC, el aviso no se guarda aunque nadie dé otra cosa",
  withPrograms,
  async () => {
    await mkdir(join(folder, "Karin"));
    await writeFile(join(folder, "Karin", "Karin - 01.mp4"), videoOf(1400));
    const { sync, api } = await openKarin([2], { MP4Upload: 75 });
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "failed", reason: "no-link" }]),
    );
    expect(await files("Karin")).toEqual(["Karin - 01.mp4"]);
  },
);
