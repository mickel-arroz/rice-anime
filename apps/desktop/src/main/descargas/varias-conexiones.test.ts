import { readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { videoBlockBytes } from "@rice-anime/shared";
import { describe, expect, test, vi } from "vitest";
import type { PartialFile } from "../file-guard.ts";
import { enJkanime, getActivosDeLaApp } from "../testing.ts";
import { createConexionesPorServidor } from "./conexiones.ts";
import { createDescargar } from "./descargar.ts";
import type { SitioDeDescargas } from "./episodio-en-sitios.ts";
import {
  dir,
  downloading,
  enlace,
  files,
  finalFile,
  findOwnFicha,
  folder,
  karin,
  MB,
  openDisk,
  prepareDescargas,
  randomVideo,
  type SetUp,
  serve,
  setUp,
  stagesOf,
} from "./testing-descargas.ts";
import { bytesOf } from "./tramos.ts";
import { createFileTransport } from "./transporte.ts";

prepareDescargas();

interface Pedido {
  /** El rango que se pidió. Sin él, el video entero. */
  start: number;
  end: number;
  isWhole: boolean;
  /** Las que había abiertas al llegar, contando esta. */
  open: number;
  response: ServerResponse;
  request: IncomingMessage;
  sent: number;
}

/** Un Servidor de video que limita lo que da a cada conexión, y que falla como diga el test. */
async function serveSlowly({ bytes = randomVideo(6 * MB), etag = '"uno"' as string | null } = {}) {
  const servidor = {
    bytes,
    etag,
    /** Se encarga de una petición, si devuelve `true`. */
    intercept: (_pedido: Pedido): boolean => false,
    /** Mira lo que se va enviando. */
    onSend: (_pedido: Pedido) => {},
    /** Deja de enviar mientras devuelva `true`. */
    isPaused: () => false,
    /** Entre un trozo de 64 KB y otro. */
    everyMs: 4,
    pedidos: [] as Pedido[],
    open: new Set<Pedido>(),
    url: "",
  };
  servidor.url = await serve((request, response) => {
    const { length } = servidor.bytes;
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "") ?? [];
    const start = Number(from ?? 0);
    const end = to ? Number(to) + 1 : length;
    const isWhole = from === undefined;
    const pedido = { start, end, isWhole, open: 0, response, request, sent: 0 };
    servidor.pedidos.push(pedido);
    servidor.open.add(pedido);
    pedido.open = servidor.open.size;
    response.on("close", () => servidor.open.delete(pedido));
    if (servidor.intercept(pedido)) return;
    response.setHeader("accept-ranges", "bytes").setHeader("content-length", end - start);
    if (servidor.etag) response.setHeader("etag", servidor.etag);
    if (!isWhole) {
      response.writeHead(206, { "content-range": `bytes ${start}-${end - 1}/${length}` });
    }
    const send = () => {
      if (response.destroyed) return;
      if (servidor.isPaused()) {
        setTimeout(send, servidor.everyMs);
        return;
      }
      const chunk = servidor.bytes.subarray(start + pedido.sent, end).subarray(0, 64 * 1024);
      pedido.sent += chunk.length;
      response.write(chunk);
      servidor.onSend(pedido);
      if (start + pedido.sent >= end) response.end();
      else setTimeout(send, servidor.everyMs);
    };
    send();
  });
  return servidor;
}
type Servidor = Awaited<ReturnType<typeof serveSlowly>>;

const open = (servidor: Servidor, more: Partial<SetUp> = {}) => {
  const api = karin();
  const enlaces = { Uno: enlace(servidor.url) };
  return { api, ...setUp({ api, enlaces, tramoBytes: MB, ...more }) };
};
const refuse = ({ response }: Pedido, status: number) => {
  response.writeHead(status).end();
  return true;
};
/** El archivo final es idéntico al original. `toEqual` tarda segundos con tantos bytes. */
const expectSaved = async ({ bytes }: Servidor) =>
  expect((await finalFile()).equals(bytes)).toBe(true);
/** Lo que se contó del avance, en orden. */
const progress = ({ states }: ReturnType<typeof open>) =>
  stagesOf(states, "downloading").map(({ receivedBytes }) => receivedBytes);
const sentBy = ({ pedidos }: Servidor) => pedidos.reduce((sum, { sent }) => sum + sent, 0);
const cutAll = ({ open }: Servidor) => {
  for (const { request } of open) request.socket.destroy();
};
/**
 * Corta todas las conexiones cuando a la app ya le llegó más de 1 MB. Hasta entonces no se envían más
 * de 3: lo enviado puede ir muy por delante de lo que llegó, según la velocidad de la máquina.
 */
function cutHalfway(servidor: Servidor, opened: ReturnType<typeof open>, beforeCut: () => void) {
  servidor.isPaused = () => {
    if ((progress(opened).at(-1) ?? 0) <= MB) return sentBy(servidor) >= 3 * MB;
    servidor.isPaused = () => false;
    beforeCut();
    cutAll(servidor);
    return true;
  };
}
/** El `fetch` de la app, que apunta lo que lee. Lo que lee de una conexión lo pide trozo a trozo. */
function countReads() {
  const read = { bytes: 0, biggestChunk: 0 };
  const counting: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    const reader = response.body?.getReader();
    if (!reader) return response;
    const body = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          const { value } = await reader.read();
          if (!value) return controller.close();
          read.bytes += value.length;
          read.biggestChunk = Math.max(read.biggestChunk, value.length);
          controller.enqueue(value);
        },
        cancel: (reason) => reader.cancel(reason),
      },
      { highWaterMark: 0 },
    );
    return new Response(body, response);
  };
  return { read, fetch: counting };
}
const maxOpen = ({ pedidos }: Servidor) => Math.max(...pedidos.map((pedido) => pedido.open));
/** Espera a que haya bajado al menos eso, y cierra la app. */
async function closeAfter(opened: ReturnType<typeof open>, bytes: number) {
  const { descargas } = opened;
  descargas.sessionChecked(downloading);
  await vi.waitFor(() => {
    const stage = descargas.getState().current?.stage;
    expect(stage?.name === "downloading" && stage.receivedBytes >= bytes).toBe(true);
  }, 5000);
  await descargas.stop();
  descargas.dispose();
}
const readTramos = async () => {
  const saved = JSON.parse(await readFile(join(dir, "a-medias.json"), "utf8"));
  return (Object.values(saved)[0] as { tramos?: { start: number; end: number }[] }).tramos ?? [];
};

describe("un MP4 con varias conexiones", () => {
  test("se baja con 4 a la vez, nunca más, y queda idéntico", async () => {
    const servidor = await serveSlowly();
    const opened = open(servidor);
    await opened.sync();

    await expectSaved(servidor);
    expect(maxOpen(servidor)).toBe(4);
    expect(await files("Karin")).toEqual(["01.mp4"]);
    expect(progress(opened)).toEqual(progress(opened).toSorted((a, b) => a - b));
    expect(stagesOf(opened.states, "retrying")).toEqual([]);
  });

  test.each<[string, (pedido: Pedido, servidor: Servidor) => boolean]>([
    [
      "no admite rangos",
      ({ response }, { bytes }) => {
        response.end(bytes);
        return true;
      },
    ],
    [
      "no dice cuánto pesa",
      ({ response }, { bytes }) => {
        response.setHeader("accept-ranges", "bytes").write(bytes.subarray(0, MB));
        response.end(bytes.subarray(MB));
        return true;
      },
    ],
  ])("con un Servidor que %s, se baja con una", async (_case, answer) => {
    const servidor = await serveSlowly({ bytes: randomVideo(3 * MB) });
    // Un MP4 de verdad: sin saber cuánto pesa, se mira si está entero.
    servidor.bytes.write("\0\0\0\x08moov", 24, "latin1");
    servidor.bytes.writeUInt32BE(3 * MB - 32, 32);
    servidor.bytes.write("mdat", 36, "latin1");
    servidor.intercept = (pedido) => answer(pedido, servidor);
    await open(servidor).sync();

    await expectSaved(servidor);
    expect(servidor.pedidos.map(({ isWhole }) => isWhole)).toEqual([true]);
  });

  test("si anuncia rangos y no les hace caso, sigue con la primera y no escribe lo demás", async () => {
    const servidor = await serveSlowly();
    servidor.intercept = ({ isWhole, response }) => {
      if (isWhole) return false;
      response.setHeader("content-length", servidor.bytes.length).end(servidor.bytes);
      return true;
    };
    const { sync, api } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(servidor.pedidos.filter(({ isWhole }) => isWhole)).toHaveLength(1);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
  });

  test("si sus rangos son de otro video, no los mezcla, y sin la primera empieza de cero con una", async () => {
    const servidor = await serveSlowly();
    const other = randomVideo(6 * MB);
    let isCut = false;
    servidor.intercept = ({ isWhole, start, end, response }) => {
      if (isWhole) return false;
      response.writeHead(206, {
        etag: '"dos"',
        "content-range": `bytes ${start}-${end - 1}/${other.length}`,
      });
      response.end(other.subarray(start, end));
      return true;
    };
    servidor.onSend = ({ isWhole, sent, request }) => {
      if (isCut || !isWhole || sent < 2 * MB) return;
      isCut = true;
      request.socket.destroy();
    };
    const { sync, api } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(servidor.pedidos.filter(({ isWhole }) => isWhole)).toHaveLength(2);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
  });

  test.each([429, 503, 403])(
    "si responde %i a más de dos, sigue con menos, sin repetir nada ni gastar un reintento",
    async (status) => {
      const servidor = await serveSlowly();
      servidor.intercept = (pedido) => pedido.open > 2 && refuse(pedido, status);
      const { read, fetch } = countReads();
      const opened = open(servidor, { fetch });
      await opened.sync();

      await expectSaved(servidor);
      expect(stagesOf(opened.states, "retrying")).toEqual([]);
      const refused = servidor.pedidos.filter((pedido) => pedido.open > 2);
      // Una vez que sabe cuántas admite, no insiste.
      expect(refused.length).toBeLessThanOrEqual(3);
      // Ningún trozo se pide dos veces.
      const ranges = servidor.pedidos
        .filter((pedido) => pedido.open <= 2 && !pedido.isWhole)
        .toSorted((a, b) => a.start - b.start);
      expect(ranges.every(({ start }, index) => start >= (ranges[index - 1]?.end ?? 0))).toBe(true);
      // De más, solo el trozo con el que la primera alcanza el tramo de otra. Se cuenta lo que leyó la app:
      // lo enviado puede ir muy por delante, según la velocidad de la máquina.
      expect(read.bytes).toBeGreaterThanOrEqual(servidor.bytes.length);
      expect(read.bytes).toBeLessThanOrEqual(servidor.bytes.length + read.biggestChunk);
      expect(progress(opened)).toEqual(progress(opened).toSorted((a, b) => a - b));
    },
  );

  test("si solo admite una, la primera sigue hasta el final sin pedir nada más", async () => {
    const servidor = await serveSlowly();
    servidor.intercept = (pedido) => !pedido.isWhole && refuse(pedido, 429);
    const { sync, api } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(servidor.pedidos.length).toBeLessThanOrEqual(4);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
  });

  test("si corta una conexión a la mitad, otra termina su tramo", async () => {
    const servidor = await serveSlowly();
    let cuts = 0;
    servidor.onSend = ({ isWhole, sent, request }) => {
      if (isWhole || sent < MB / 2 || cuts >= 2) return;
      cuts++;
      request.socket.destroy();
    };
    const opened = open(servidor);
    await opened.sync();

    expect(cuts).toBe(2);
    await expectSaved(servidor);
    expect(stagesOf(opened.states, "retrying")).toEqual([]);
    expect(progress(opened)).toEqual(progress(opened).toSorted((a, b) => a - b));
  });

  test("si corta todas a la vez, prueba con una sola antes de darlo por fallido", async () => {
    const servidor = await serveSlowly();
    let hasCut = false;
    servidor.onSend = () => {
      const sent = [...servidor.open].reduce((sum, pedido) => sum + pedido.sent, 0);
      if (hasCut || servidor.open.size < 4 || sent < 2 * MB) return;
      hasCut = true;
      for (const { request } of servidor.open) request.socket.destroy();
    };
    const { sync, states, api } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(stagesOf(states, "retrying")).toEqual([]);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]));
  });

  test("si falla también con una sola, gasta un reintento y sigue desde donde quedó", async () => {
    const servidor = await serveSlowly();
    let isDown = false;
    servidor.intercept = (pedido) => isDown && refuse(pedido, 503);
    const opened = open(servidor);
    cutHalfway(servidor, opened, () => {
      isDown = true;
    });
    const { sync, states, tested, api } = opened;
    const { resolve } = tested;
    tested.resolve = async (one) => {
      if (servidor.pedidos.length > 0) isDown = false;
      return resolve(one);
    };
    await sync();

    await expectSaved(servidor);
    const [retrying, ...more] = stagesOf(states, "retrying");
    expect(more).toEqual([]);
    const saved = retrying?.fallo.saved?.receivedBytes ?? 0;
    expect(saved).toBeGreaterThan(MB);
    expect(stagesOf(states, "downloading").at(-1)?.resumed).toEqual({
      fromBytes: saved,
      sinceClose: false,
    });
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 2 }]));
  });

  test("sin internet a la mitad espera, sin gastar nada, y sigue donde iba", async () => {
    const servidor = await serveSlowly();
    const opened = open(servidor);
    const { descargas, tested, api, states } = opened;
    servidor.intercept = ({ request }) => {
      if (tested.online) return false;
      request.socket.destroy();
      return true;
    };
    cutHalfway(servidor, opened, () => {
      tested.online = false;
    });
    descargas.sessionChecked(downloading);
    await vi.waitFor(
      () =>
        expect(descargas.getState().current?.stage).toMatchObject({
          name: "waiting",
          cause: { name: "no-internet" },
        }),
      20_000,
    );
    const [waiting] = stagesOf(states, "waiting");
    const saved = waiting?.saved?.receivedBytes ?? 0;
    expect(saved).toBeGreaterThan(MB);
    tested.online = true;
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ attempts: 1 }]), 20_000);

    await expectSaved(servidor);
    expect(stagesOf(states, "downloading").at(-1)?.resumed?.fromBytes).toBe(saved);
  });
});

describe("MP4Upload, con 8 conexiones", () => {
  const openEn = (servidor: Servidor, more: Partial<SetUp> = {}) => {
    const api = karin();
    const enlaces = { MP4Upload: enlace(servidor.url) };
    return { api, ...setUp({ api, enlaces, tramoBytes: MB / 2, ...more }) };
  };
  const long = () => serveSlowly({ bytes: randomVideo(12 * MB) });

  test("se baja con 8 a la vez, nunca más, y queda idéntico", async () => {
    const servidor = await long();
    const opened = openEn(servidor);
    await opened.sync();

    await expectSaved(servidor);
    expect(maxOpen(servidor)).toBe(8);
    expect(stagesOf(opened.states, "retrying")).toEqual([]);
  });

  test.each([429, 503, 403])(
    "si responde %i a más de cinco, sigue con cinco sin gastar un reintento",
    async (status) => {
      const servidor = await long();
      servidor.intercept = (pedido) => pedido.open > 5 && refuse(pedido, status);
      const opened = openEn(servidor);
      await opened.sync();

      await expectSaved(servidor);
      expect(stagesOf(opened.states, "retrying")).toEqual([]);
      // Las que se abrieron de más al empezar, y ninguna después.
      expect(servidor.pedidos.filter((pedido) => pedido.open > 5).length).toBeLessThanOrEqual(6);
    },
  );

  test("si se cortan las 8 a la vez, sigue con una y va recuperando las demás", async () => {
    const servidor = await long();
    let cutAt = 0;
    servidor.onSend = () => {
      if (cutAt || servidor.open.size < 8 || sentBy(servidor) < 2 * MB) return;
      cutAt = servidor.pedidos.length;
      cutAll(servidor);
    };
    const opened = openEn(servidor, { conexionWaits: { recoverMs: 5 } });
    /** Lo que ya tenía la app al volver a pedir. */
    let arrivedBefore: number | null = null;
    // Se recuperan con lo que va llegando. Hasta que estén las 8, no se envía más de un bloque sin que haya
    // llegado: si no, en una máquina lenta el video se acaba de enviar antes.
    servidor.isPaused = () => {
      // Al empezar espera a las 8, que se abren con lo primero que llega.
      if (!cutAt) return sentBy(servidor) > 0 && servidor.pedidos.length < 8;
      const after = servidor.pedidos.slice(cutAt);
      if (after.some(({ open }) => open === 8)) return false;
      const arrived = progress(opened).at(-1) ?? 0;
      arrivedBefore ??= arrived;
      const sent = after.reduce((sum, { sent }) => sum + sent, 0);
      return sent - (arrived - arrivedBefore) >= videoBlockBytes;
    };
    await opened.sync();

    await expectSaved(servidor);
    expect(stagesOf(opened.states, "retrying")).toEqual([]);
    const after = servidor.pedidos.slice(cutAt).map(({ open }) => open);
    expect(after[0]).toBe(1);
    expect(Math.max(...after)).toBe(8);
  });

  test("si nos bloquea por abrir muchas, el intento siguiente no las vuelve a abrir", async () => {
    const servidor = await long();
    let isBlocked = false;
    let blocks = 0;
    /** Cuántas había abiertas al llegar cada una, después del bloqueo. */
    const after: number[] = [];
    servidor.intercept = (pedido) => {
      if (pedido.open > 6 && !isBlocked) {
        isBlocked = true;
        blocks++;
        refuse(pedido, 429);
        cutAll(servidor);
        return true;
      }
      if (isBlocked) return refuse(pedido, 429);
      if (blocks > 0) after.push(pedido.open);
      return false;
    };
    const opened = openEn(servidor);
    const { tested } = opened;
    const { resolve } = tested;
    tested.resolve = async (one) => {
      // El bloqueo se levanta antes del siguiente intento.
      if (servidor.pedidos.length > 0) isBlocked = false;
      return resolve(one);
    };
    await opened.sync();

    await expectSaved(servidor);
    expect(blocks).toBe(1);
    expect(Math.max(...after)).toBeLessThan(6);
    expect(stagesOf(opened.states, "retrying").length).toBeLessThanOrEqual(1);
  });

  test("si acepta conexiones y deja de enviar, se rinde: no lo intenta sin fin", async () => {
    const servidor = await long();
    servidor.intercept = ({ isWhole, start, end, response }) => {
      const { length } = servidor.bytes;
      const headers = { etag: '"uno"', "accept-ranges": "bytes" };
      if (isWhole) {
        response.writeHead(200, { ...headers, "content-length": length });
        response.write(servidor.bytes.subarray(0, MB));
      } else {
        response.writeHead(206, {
          ...{ ...headers, "content-length": end - start },
          "content-range": `bytes ${start}-${end - 1}/${length}`,
        });
        response.flushHeaders();
      }
      return true;
    };
    const opened = openEn(servidor, { stallMs: 80, conexionWaits: { recoverMs: 5, refusedMs: 5 } });
    await opened.sync();

    await vi.waitFor(() => expect(opened.api.reports).toMatchObject([{ result: "failed" }]));
    expect(servidor.open.size).toBe(0);
  });

  test.each([1, 2, 3, 4, 5, 6])(
    "con cortes, rechazos y parones al azar, el video queda idéntico (%i)",
    async (seed) => {
      let state = seed * 7919;
      const random = () => {
        state = (state * 48271) % 2147483647;
        return state / 2147483647;
      };
      const servidor = await long();
      let failures = 0;
      const fails = (isTurn: boolean) => isTurn && failures < 40 && ++failures > 0;
      let asked = 0;
      servidor.intercept = (pedido) => {
        if (pedido.isWhole) return false;
        if (!fails(asked++ % 4 === seed % 4)) return false;
        // La última ni responde: la suelta quien la pidió.
        const status = [429, 503, 403][Math.floor(random() * 4)];
        return status === undefined || refuse(pedido, status);
      };
      servidor.onSend = ({ request }) => {
        if (fails(random() < 0.01)) request.socket.destroy();
      };
      const opened = openEn(servidor, {
        ...{ stallMs: 150, saveMs: 20 },
        conexionWaits: { recoverMs: 20, refusedMs: 60 },
      });
      await opened.sync();

      await expectSaved(servidor);
      expect(failures).toBeGreaterThan(5);
      expect(maxOpen(servidor)).toBeLessThanOrEqual(8);
      expect(await files("Karin")).toEqual(["01.mp4"]);
      await vi.waitFor(() => expect(servidor.open.size).toBe(0));
    },
  );
});

describe("un MP4 a medias, con varios tramos", () => {
  /** Queda con huecos: el primero va más lento que los demás. */
  async function leaveWithHoles(servidor: Servidor) {
    const { intercept } = servidor;
    servidor.intercept = ({ isWhole, response }) => {
      if (!isWhole) return false;
      const { length } = servidor.bytes;
      response.writeHead(200, {
        "accept-ranges": "bytes",
        "content-length": length,
        ...(servidor.etag && { etag: servidor.etag }),
      });
      response.write(servidor.bytes.subarray(0, MB / 2));
      return true;
    };
    await closeAfter(open(servidor), 4 * MB);
    servidor.intercept = intercept;
    const tramos = await readTramos();
    expect(tramos.length).toBeGreaterThan(1);
    expect(await files("Karin")).toEqual(["01.part"]);
    servidor.pedidos.length = 0;
    return tramos;
  }
  test("al reabrir la app solo baja los huecos, y queda idéntico", async () => {
    const servidor = await serveSlowly();
    const tramos = await leaveWithHoles(servidor);
    const part = await readFile(join(folder, "Karin", "01.part"));
    for (const { start, end } of tramos) {
      expect(part.subarray(start, end).equals(servidor.bytes.subarray(start, end))).toBe(true);
    }
    const { sync, states } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(servidor.open.size).toBe(0);
    expect(servidor.pedidos.every(({ isWhole }) => !isWhole)).toBe(true);
    // Lo que falta, y como mucho un mega de cada tramo para comprobarlo.
    const sent = servidor.pedidos.reduce((sum, pedido) => sum + pedido.sent, 0);
    const missing = servidor.bytes.length - bytesOf(tramos);
    expect(sent).toBeLessThanOrEqual(missing + tramos.length * MB);
    expect(stagesOf(states, "downloading")[0]).toMatchObject({
      resumed: { fromBytes: bytesOf(tramos), sinceClose: true },
    });
    expect(progress({ states } as ReturnType<typeof open>)[0]).toBeGreaterThanOrEqual(
      bytesOf(tramos),
    );
  });

  test("si solo un tramo se estropeó en el disco, empieza de cero", async () => {
    const servidor = await serveSlowly({ etag: null });
    const [first] = await leaveWithHoles(servidor);
    const path = join(folder, "Karin", "01.part");
    const part = await readFile(path);
    // Los ceros que deja un apagón. Es el primero: el que se comprueba al empezar es el último.
    part.fill(0, (first?.end ?? 0) - 1000, first?.end);
    await writeFile(path, part);
    const { sync, states } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(servidor.pedidos.some(({ isWhole }) => isWhole)).toBe(true);
    expect(stagesOf(states, "downloading").at(-1)?.resumed).toBeNull();
  });

  test.each<[string, (servidor: Servidor) => void]>([
    ["es otro, aunque pese igual y no traiga ETag", (one) => (one.bytes = randomVideo(6 * MB))],
    ["pesa distinto", (one) => (one.bytes = randomVideo(5 * MB))],
  ])("si el video %s, no los mezcla", async (_case, change) => {
    const servidor = await serveSlowly({ etag: null });
    await leaveWithHoles(servidor);
    change(servidor);
    const { sync, states } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(stagesOf(states, "downloading").at(-1)?.resumed).toBeNull();
  });

  test("si no se sabe qué tramos hay, no toma los huecos por video", async () => {
    const servidor = await serveSlowly();
    await leaveWithHoles(servidor);
    const file = join(dir, "a-medias.json");
    const saved = JSON.parse(await readFile(file, "utf8"));
    for (const parcial of Object.values(saved)) delete (parcial as { tramos?: unknown }).tramos;
    await writeFile(file, JSON.stringify(saved));
    await open(servidor).sync();

    await expectSaved(servidor);
    expect(servidor.pedidos[0]?.isWhole).toBe(true);
  });

  test("si ya estaba todo y faltaba darle su nombre, comprueba el final y no lo baja otra vez", async () => {
    const servidor = await serveSlowly();
    await leaveWithHoles(servidor);
    await writeFile(join(folder, "Karin", "01.part"), servidor.bytes);
    const file = join(dir, "a-medias.json");
    const saved = JSON.parse(await readFile(file, "utf8"));
    const tramos = [{ start: 0, end: servidor.bytes.length }];
    for (const parcial of Object.values(saved)) Object.assign(parcial as object, { tramos });
    await writeFile(file, JSON.stringify(saved));
    await open(servidor).sync();

    await expectSaved(servidor);
    expect(servidor.pedidos.map(({ start, end }) => [start, end])).toEqual([[5 * MB, 6 * MB]]);
  });

  test("uno que dejó F5, escrito seguido, se sigue con varias", async () => {
    const servidor = await serveSlowly();
    await leaveWithHoles(servidor);
    await writeFile(join(folder, "Karin", "01.part"), servidor.bytes.subarray(0, 1.5 * MB));
    const file = join(dir, "a-medias.json");
    const [parcial] = Object.values(JSON.parse(await readFile(file, "utf8"))) as object[];
    const { tramos: _, ...deF5 } = parcial as { tramos: unknown };
    await writeFile(file, JSON.stringify({ "karin/1": deF5 }));
    // Las demás se abren cuando la primera comprobó el mega que repite. Hasta entonces no termina su tramo: si
    // no, en una máquina lenta se acaba de enviar antes.
    servidor.isPaused = () => servidor.pedidos.length < 4 && sentBy(servidor) >= 1.5 * MB;
    const { sync, states } = open(servidor);
    await sync();

    await expectSaved(servidor);
    expect(maxOpen(servidor)).toBe(4);
    expect(stagesOf(states, "downloading")[0]?.resumed?.fromBytes).toBe(1.5 * MB);
  });

  test("lo que se anota ya está en el archivo, en cualquier momento", async () => {
    const servidor = await serveSlowly();
    servidor.everyMs = 40;
    const { descargas } = open(servidor, { saveMs: 1 });
    descargas.sessionChecked(downloading);
    await vi.waitFor(async () => expect(bytesOf(await readTramos())).toBeGreaterThan(0));
    /** Lo que habría si la app se cerrara de golpe en cada uno de esos momentos. */
    const seen: number[] = [];
    while (descargas.getState().current?.stage.name === "downloading") {
      const tramos = await readTramos().catch(() => []);
      const part = await readFile(join(folder, "Karin", "01.part")).catch(() => null);
      if (!part) break;
      for (const { start, end } of tramos) {
        expect(part.subarray(start, end).equals(servidor.bytes.subarray(start, end))).toBe(true);
      }
      seen.push(bytesOf(tramos));
    }
    // Se miró en más de un momento. En cuántos, depende de la velocidad de la máquina.
    expect(new Set(seen).size).toBeGreaterThan(1);
    await vi.waitFor(() => expectSaved(servidor));
  });

  test("al detenerla corta todas las conexiones", async () => {
    const servidor = await serveSlowly();
    servidor.everyMs = 40;
    await closeAfter(open(servidor), 2 * MB);
    expect(maxOpen(servidor)).toBe(4);
    await vi.waitFor(() => expect(servidor.open.size).toBe(0));
    const { length } = servidor.pedidos;
    await new Promise((done) => setTimeout(done, 50));
    expect(servidor.pedidos).toHaveLength(length);
    expect(await files("Karin")).toEqual(["01.part"]);
  });
});

test("un intento no empieza hasta que el anterior soltó el archivo, aunque sea de otro Usuario", async () => {
  const servidor = await serveSlowly();
  const left = Promise.withResolvers<void>();
  const reads: number[] = [];
  const sitio: SitioDeDescargas = {
    readServidores: async (_episodio, signal) => {
      reads.push(reads.length + 1);
      // El primero tarda en detenerse.
      if (reads.length === 1) await left.promise;
      signal.throwIfAborted();
      const value = [{ name: "Uno", playerUrl: servidor.url, sizeBytes: null, tab: null }];
      return { status: "read", value };
    },
    passVerification: async () => {},
    isDown: () => false,
    confirmDown: async () => false,
    resolve: () => [Promise.resolve(enlace(servidor.url))],
  };
  const descargar = createDescargar({
    ...openDisk(),
    getActivos: getActivosDeLaApp,
    sitios: { animeav1: sitio, jkanime: sitio },
    measure: async () => null,
    hasInternet: async () => true,
    conexionesDe: createConexionesPorServidor(),
    transports: { file: createFileTransport({ fetch, tramoBytes: MB }) },
  });
  /** Cada Usuario tiene su cola, y todas bajan con lo mismo. */
  const start = (signal: AbortSignal) =>
    descargar(
      {
        ...{ ...enJkanime("karin"), title: "Karin", number: 1 },
        ...{ startEpisodio: 1, isAgain: false },
      },
      findOwnFicha,
    )({ signal, maxRetries: 0, onStage: () => {}, untilFixed: async () => {} });
  const ana = new AbortController();
  const first = start(ana.signal);
  await vi.waitFor(() => expect(reads).toEqual([1]));
  ana.abort();
  const second = start(new AbortController().signal);
  await new Promise((done) => setTimeout(done, 50));
  expect(reads).toEqual([1]);

  left.resolve();
  expect(await first).toEqual({ status: "cancelled" });
  expect(await second).toMatchObject({ status: "completed" });
  await expectSaved(servidor);
});

/** Un archivo parcial en memoria. */
const inMemory = (disk: Buffer, more: Partial<PartialFile>): PartialFile => ({
  fd: -1,
  write: async (data, position) => void disk.set(data, position),
  reserve: async () => {},
  sync: async () => {},
  read: async (position, length) => disk.subarray(position, position + length),
  close: async () => {},
  finish: async () => null,
  ...more,
});

test.each([
  ["por tramos", true],
  ["entero", false],
])("lo que llega en trozos pequeños se escribe junto, si se baja %s", async (_how, hasRanges) => {
  const servidor = await serveSlowly({ bytes: randomVideo(4 * MB) });
  const { bytes } = servidor;
  if (!hasRanges) {
    servidor.intercept = ({ response }) => {
      response.setHeader("content-length", bytes.length);
      const chunks = Array.from({ length: 64 }, (_, n) =>
        bytes.subarray(n * 65_536).subarray(0, 65_536),
      );
      const send = () => {
        const chunk = chunks.shift();
        if (!chunk) return response.end();
        response.write(chunk);
        setTimeout(send, 2);
      };
      send();
      return true;
    };
  }
  const disk = Buffer.alloc(bytes.length);
  let writes = 0;
  const file = inMemory(disk, {
    write: async (data, position) => {
      writes++;
      disk.set(data, position);
    },
  });

  await createFileTransport({ fetch, tramoBytes: MB })(enlace(servidor.url), {
    signal: new AbortController().signal,
    openFile: async () => file,
    onProgress: () => {},
    onSaved: () => {},
    waitForInternet: async () => false,
    conexiones: createConexionesPorServidor()("Uno"),
  });

  expect(disk.equals(bytes)).toBe(true);
  // El Servidor envía 64 trozos.
  expect(writes).toBeLessThan(32);
});

test("lo que ya llegó se escribe pronto, aunque el Servidor deje de enviar", async () => {
  const servidor = await serveSlowly({ bytes: randomVideo(4 * MB) });
  servidor.isPaused = () => sentBy(servidor) >= 100 * 1024;
  const received: number[] = [];
  const stop = new AbortController();
  const bringing = createFileTransport({ fetch, tramoBytes: MB })(enlace(servidor.url), {
    signal: stop.signal,
    openFile: async () => inMemory(Buffer.alloc(servidor.bytes.length), {}),
    onProgress: (bytes) => received.push(bytes),
    onSaved: () => {},
    waitForInternet: async () => false,
    conexiones: createConexionesPorServidor()("Uno"),
  });

  await vi.waitFor(() => expect(received.at(-1)).toBe(sentBy(servidor)), { timeout: 3000 });
  stop.abort();
  await expect(bringing).rejects.toThrow();
});

test("solo da por guardado lo que ya no se pierde con un apagón", async () => {
  const servidor = await serveSlowly();
  const { bytes } = servidor;
  const disk = Buffer.alloc(bytes.length);
  /** Lo que quedaría si la computadora se apagara ahora. */
  let durable = Buffer.alloc(bytes.length);
  const saved: { sizeBytes: number; isDurable: boolean }[] = [];
  const file = inMemory(disk, {
    sync: async () => {
      const now = Buffer.from(disk);
      await new Promise((done) => setTimeout(done, 40));
      durable = now;
    },
  });

  await createFileTransport({ fetch, tramoBytes: MB, saveMs: 10 })(enlace(servidor.url), {
    signal: new AbortController().signal,
    openFile: async () => file,
    onProgress: () => {},
    onSaved: (tramos) => {
      const isDurable = tramos.every(({ start, end }) =>
        durable.subarray(start, end).equals(bytes.subarray(start, end)),
      );
      saved.push({ sizeBytes: bytesOf(tramos), isDurable });
    },
    waitForInternet: async () => false,
    conexiones: createConexionesPorServidor()("Uno"),
  });

  // Se guardó alguna vez a medias. Cuántas, depende de la velocidad de la máquina.
  expect(saved.some(({ sizeBytes }) => sizeBytes < bytes.length)).toBe(true);
  expect(saved.every(({ isDurable }) => isDurable)).toBe(true);
  expect(saved.at(-1)?.sizeBytes).toBe(bytes.length);
});
