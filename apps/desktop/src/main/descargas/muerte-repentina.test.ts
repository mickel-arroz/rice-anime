import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  prepareDescargas,
  serveVideo,
  setUp,
  video,
} from "./testing-descargas.ts";

/** La app muere justo después de hacer esto: nada de lo que venía detrás llega a pasar. */
const death = vi.hoisted(() => ({
  after: null as { action: "create" | "rename"; file: string } | null,
  isNow(action: "create" | "rename", path: string) {
    const isIt = death.after?.action === action && path.endsWith(death.after.file);
    if (isIt) death.after = null;
    return isIt;
  },
}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  const never = () => new Promise<never>(() => {});
  return {
    ...original,
    async open(...args: Parameters<typeof original.open>) {
      const handle = await original.open(...args);
      if (args[1] !== "wx" || !death.isNow("create", String(args[0]))) return handle;
      // El sistema cierra lo que tenía abierto.
      await handle.close();
      return never();
    },
    async rename(...[from, to]: Parameters<typeof original.rename>) {
      await original.rename(from, to);
      if (death.isNow("rename", String(to))) await never();
    },
  };
});

prepareDescargas();

test.each([
  ["crear el archivo parcial", { action: "create", file: ".part" }],
  ["ocupar el nombre definitivo", { action: "create", file: ".mp4" }],
  ["darle al video su nombre", { action: "rename", file: ".mp4" }],
] as const)(
  "si la app muere justo al %s, al reabrirla la Descarga termina, y se puede repetir",
  async (_when, after) => {
    const api = fakeApi(enCola("karin", "Karin", 1));
    const enlaces = { Uno: enlace(await serveVideo()) };
    const dead = setUp({ api, enlaces });
    death.after = after;
    dead.descargas.sessionChecked(downloading);
    dead.descargas.synced();
    await vi.waitFor(() => expect(death.after).toBeNull());

    const { sync, descargas } = setUp({ api, enlaces });
    await sync();
    expect(await files("Karin")).toEqual(["01.mp4"]);
    expect(await readFile(join(folder, "Karin", "01.mp4"))).toEqual(video());

    api.cola = [enCola("karin", "Karin", 1)].map((anime) => ({
      ...anime,
      episodios: anime.episodios.map((one) => ({ ...one, isAgain: true })),
    }));
    await sync();
    await vi.waitFor(() =>
      expect(api.reports).toMatchObject([{ result: "completed" }, { result: "completed" }]),
    );
    expect(descargas.getState().terminadas).toMatchObject([{ number: 1, last: null }]);
  },
);
