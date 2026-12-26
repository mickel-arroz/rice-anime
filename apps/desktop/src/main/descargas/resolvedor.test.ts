import { expect, test } from "vitest";
import type { Servidor } from "../sitios/adapter.ts";
import { enJkanime } from "../testing.ts";
import { type EnlaceDirecto, VerificationNeededError } from "./enlaces.ts";
import { createResolvedor, type Players, type Watched } from "./resolvedor.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

const enlace = (url: string): EnlaceDirecto => ({ url, kind: "file", headers: {} });
const external = (name: string): Servidor => ({
  name,
  playerUrl: `https://${name}.example/`,
  sizeBytes: null,
  tab: null,
});
const own = (tab: string): Servidor => ({ ...external(`propio-${tab}`), tab });
const episodio = { ...enJkanime("karin"), number: 7 };
const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Reproductores falsos, que anotan lo que se abre. */
function setUp({ blocked = false, ...watched }: Record<string, Partial<Watched> | boolean> = {}) {
  let open = 0;
  const log = { most: 0, pages: 0, tabs: [] as string[], asked: [] as string[] };
  const inWindow = async <T>(use: () => Promise<T>) => {
    log.most = Math.max(log.most, ++open);
    await pause();
    try {
      return await use();
    } finally {
      open--;
    }
  };
  const players: Players = {
    watch: (url) =>
      inWindow(async () => ({
        enlace: enlace(url),
        isClear: true,
        ...(watched[new URL(url).hostname.split(".")[0] ?? ""] as object),
      })),
    withEpisodio: (_episodio, _signal, use) =>
      inWindow(async () => {
        log.pages++;
        if (blocked) throw new VerificationNeededError("https://jkanime.net/karin/7/");
        await use(async (tab) => {
          log.tabs.push(`abre ${tab}`);
          await pause();
          log.tabs.push(`cierra ${tab}`);
          if (tab === "8") throw new VerificationNeededError("https://jkanime.net/jkplayer/8");
          if (tab === "9") throw new TransientEnlaceError("Respondió 503");
          return tab === "1" ? null : enlace(`https://jkanime.net/${tab}`);
        });
      }),
  };
  const resolve = createResolvedor({
    players,
    askYtDlp: async (url) => {
      log.asked.push(url);
      return url.includes("mudo") ? null : enlace(`${url}yt-dlp`);
    },
  });
  const run = async (...servidores: Servidor[]) => {
    const found = await Promise.all(resolve(episodio, servidores, new AbortController().signal));
    return found.map((one) => one?.url ?? null);
  };
  return { run, log, resolve };
}

test("abre tres ventanas como mucho, y los propios de uno en uno en una sola página", async () => {
  const { run, log } = setUp();
  const servidores = [external("a"), own("0"), external("b"), own("1"), external("c"), own("2")];

  expect(await run(...servidores, external("d"))).toEqual([
    "https://a.example/",
    "https://jkanime.net/0",
    "https://b.example/",
    null,
    "https://c.example/",
    "https://jkanime.net/2",
    "https://d.example/",
  ]);
  expect(log.most).toBe(3);
  expect(log.pages).toBe(1);
  expect(log.tabs).toEqual(["abre 0", "cierra 0", "abre 1", "cierra 1", "abre 2", "cierra 2"]);
});

test("si solo un reproductor pide la verificación, los demás dan su enlace", async () => {
  const { resolve } = setUp();
  const signal = new AbortController().signal;
  const [asks, gives] = await Promise.allSettled(resolve(episodio, [own("8"), own("0")], signal));
  expect(asks).toEqual({ status: "rejected", reason: expect.any(VerificationNeededError) });
  expect(gives).toMatchObject({ status: "fulfilled", value: { url: "https://jkanime.net/0" } });
});

test("si jkanime pide la verificación lo dice, en vez de que sus reproductores no dan enlace", async () => {
  const { resolve } = setUp({ blocked: true });
  const servidores = [own("0"), external("a"), own("2")];
  const [first, second, third] = await Promise.allSettled(
    resolve(episodio, servidores, new AbortController().signal),
  );
  const needed = { status: "rejected", reason: expect.any(VerificationNeededError) };
  expect(first).toEqual(needed);
  expect(second).toMatchObject({ status: "fulfilled" });
  expect(third).toEqual(needed);
});

test("si un reproductor de jkanime falla por ahora, los demás se prueban igual", async () => {
  const { resolve } = setUp();
  const [first, second] = await Promise.allSettled(
    resolve(episodio, [own("9"), own("2")], new AbortController().signal),
  );
  expect(first).toMatchObject({ reason: expect.any(TransientEnlaceError) });
  expect(second).toMatchObject({ value: { url: "https://jkanime.net/2" } });
});

test("pregunta a yt-dlp solo si la red no da el enlace, y nunca si la página pide una persona", async () => {
  const { run, log } = setUp({
    callado: { enlace: null },
    persona: { enlace: null, isClear: false },
  });
  expect(await run(external("a"), external("callado"), external("persona"), own("1"))).toEqual([
    "https://a.example/",
    "https://callado.example/yt-dlp",
    null,
    null,
  ]);
  expect(log.asked).toEqual(["https://callado.example/"]);
});

test("si la página estaba bien y no dio nada a tiempo, no se da por hecho que no tenga el video", async () => {
  const { resolve, log } = setUp({ mudo: { enlace: null } });
  const [result] = resolve(episodio, [external("mudo")], new AbortController().signal);
  await expect(result).rejects.toMatchObject({ name: "TransientEnlaceError", isSilent: true });
  expect(log.asked).toEqual(["https://mudo.example/"]);
});

test("al cancelar no abre las que esperaban su turno", async () => {
  const { resolve, log } = setUp();
  const controller = new AbortController();
  const all = resolve(episodio, ["a", "b", "c", "d", "e"].map(external), controller.signal);
  controller.abort(new Error("cancelada"));
  const results = await Promise.allSettled(all);
  expect(results.filter(({ status }) => status === "rejected")).toHaveLength(2);
  expect(log.most).toBe(3);
});
