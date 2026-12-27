import { randomUUID } from "node:crypto";
import type {
  AnimeEnCola,
  AnimeEnDispositivo,
  DescargaRegistrada,
  DescargaReport,
  DescargaResult,
} from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { descarga, solicitud } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

const hour = 60 * 60_000;

// Solo la hora: la base y la API siguen funcionando de verdad.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-23T10:00Z") }));
afterEach(() => void vi.useRealTimers());
/** Pasa un rato: lo que venga después es posterior. */
const wait = (ms = hour) => vi.setSystemTime(Date.now() + ms);

/** Un Episodio de la cola. */
const enCola = (number: number, { again = false, requested = false } = {}) => ({
  number,
  isAgain: again,
  isRequested: requested,
  readyAt: null,
});

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

const report = (slug: string, number: number, result: DescargaResult): DescargaReport => ({
  sitio: "jkanime",
  slug,
  number,
  result,
  reason: null,
  videoServer: "Mp4upload",
  attempts: 1,
  sizeBytes: 1000,
  startedAt: new Date().toISOString(),
});

/** Los Últimos agregados que sube cada Revisión. */
const ultimos = [{ sitio: "jkanime", slug: "toriko", title: "Toriko", number: 1, imageUrl: null }];

/** Un Dispositivo registrado, que todavía no descarga. Por defecto, cada uno es de otro Usuario. */
async function open(api: TestApi, email = `${randomUUID()}@example.com`) {
  const { token } = await api.seedSession({ email });
  const id = randomUUID();
  const send = async (method: string, path: string, body?: unknown) => {
    const init = { method, headers: { "x-dispositivo-id": id }, body: JSON.stringify(body) };
    const response = await api.requestAs(token, path, init);
    expect(response.ok).toBe(true);
    return response;
  };
  const cola = async () => (await (await send("GET", "/descargas")).json()) as AnimeEnCola[];
  await send("PUT", "/dispositivo", { name: "PC", os: "Windows 11" });
  return {
    id,
    email,
    setDownloads: (enabled: boolean) => send("PUT", "/dispositivo/descarga", { enabled }),
    /** jkanime publicó esos Episodios, y alguien los subió al Catálogo. */
    publish: (slug: string, ...numbers: number[]) =>
      send("PUT", `/fichas/jkanime/${slug}`, {
        title: `Título de ${slug}`,
        imageUrl: null,
        description: null,
        tipo: null,
        estado: null,
        episodios: numbers.map((number) => ({ number })),
      }),
    follow: (slug: string, startEpisodio: number) =>
      send("PUT", `/seguimientos/jkanime/${slug}`, { startEpisodio }),
    unfollow: (slug: string) => send("DELETE", `/seguimientos/jkanime/${slug}`),
    cola,
    /** Lo mismo, en corto: "karin 1, 2". */
    colaText: async () =>
      (await cola()).map(
        ({ slug, episodios }) => `${slug} ${episodios.map(({ number }) => number).join(", ")}`,
      ),
    /** Una Descarga que ya terminó. */
    finish: (
      slug: string,
      number: number,
      result: DescargaResult,
      more?: Partial<DescargaReport>,
    ) => send("POST", "/descargas", { ...report(slug, number, result), ...more }),
    /** Varias que ya terminaron, en una sola petición. */
    finishAll: async (reports: DescargaReport[]) =>
      (await send("POST", "/descargas/terminadas", reports)).json(),
    /** "Reintentar" ese Episodio. */
    retry: (slug: string, number: number) =>
      send("POST", "/descargas/solicitudes", { sitio: "jkanime", slug, number, kind: "retry" }),
    /** "Volver a descargar" ese Episodio. */
    redownload: (slug: string, number: number) =>
      send("POST", "/descargas/solicitudes", {
        sitio: "jkanime",
        slug,
        number,
        kind: "redownload",
      }),
    /** "Descargar también aquí" ese Episodio. */
    downloadHere: (slug: string, number: number) =>
      send("POST", "/descargas/solicitudes", { sitio: "jkanime", slug, number, kind: "download" }),
    /** "Descargar los que faltan aquí" de ese Anime. */
    downloadMissing: (slug: string) =>
      send("POST", "/descargas/solicitudes/faltan", { sitio: "jkanime", slug }),
    /** Qué pasó con ese Anime en cada Dispositivo del Usuario. */
    enDispositivos: async (slug: string) =>
      (await (
        await send("GET", `/descargas/jkanime/${slug}/dispositivos`)
      ).json()) as AnimeEnDispositivo[],
    /** Cómo terminó la última Descarga de cada Episodio de un Anime en este Dispositivo. */
    estado: async (slug: string) =>
      (await (await send("GET", `/descargas/jkanime/${slug}`)).json()) as DescargaRegistrada[],
    /** Una petición sin exigir que salga bien: devuelve el estado de la respuesta. */
    tryPost: async (path: string, body: object) => {
      const headers = { "x-dispositivo-id": id };
      const init = { method: "POST", headers, body: JSON.stringify(body) };
      return (await api.requestAs(token, path, init)).status;
    },
    /** Alguien completa una Revisión. */
    revise: async () => {
      await send("POST", "/revision/lock");
      await send("PUT", "/revision/inicio", { ultimos, nuevos: [] });
      await send("POST", "/revision/end", { result: "completed" });
    },
  };
}

/** Un Dispositivo que ya descarga. */
async function openDownloader(api: TestApi, email?: string) {
  const pc = await open(api, email);
  await pc.setDownloads(true);
  wait();
  return pc;
}

test("al seguir un Anime le tocan sus Episodios desde el de inicio, del más antiguo al más nuevo", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 10, 2, 1, 9, 3);
  wait();
  await pc.follow("karin", 3);

  expect(await pc.cola()).toEqual([
    {
      sitio: "jkanime",
      slug: "karin",
      fichas: [{ sitio: "jkanime", slug: "karin" }],
      title: "Título de karin",
      startEpisodio: 3,
      episodios: [enCola(3), enCola(9), enCola(10)],
    },
  ]);
});

test("sale ordenada por Anime, no por cuándo se siguió ni cuándo salió cada Episodio", async () => {
  const pc = await openDownloader(await createTestApi());
  for (const slug of ["toriko", "bleach", "karin"]) {
    await pc.publish(slug, 2, 1);
    await pc.follow(slug, 1);
    wait();
  }
  await pc.publish("bleach", 3);

  expect(await pc.colaText()).toEqual(["bleach 1, 2, 3", "karin 1, 2", "toriko 1, 2"]);
});

test("los Episodios especiales nunca le tocan", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 6, 6.5, 7);
  await pc.publish("bleach", 0.5);
  await pc.follow("karin", 6);
  await pc.follow("bleach", 0);

  expect(await pc.colaText()).toEqual(["karin 6, 7"]);
});

test("de un Anime que ya seguía, solo lo detectado después de empezar a descargar", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  wait();
  await pc.setDownloads(true);
  wait();
  expect(await pc.cola()).toEqual([]);

  await pc.publish("karin", 1, 2, 3);

  expect(await pc.colaText()).toEqual(["karin 3"]);
});

test("de un Anime seguido después, también lo que ya estaba en el Catálogo", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 1, 2, 3);
  wait();
  await pc.setDownloads(true);
  wait();
  await pc.follow("karin", 2);

  expect(await pc.colaText()).toEqual(["karin 2, 3"]);
});

test("un Dispositivo que no descarga no recibe nada solo, y al volver a activarlo cuenta desde ahí", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  expect(await pc.cola()).toEqual([]);

  await pc.setDownloads(true);
  wait();
  await pc.publish("karin", 2);
  expect(await pc.colaText()).toEqual(["karin 2"]);
  await pc.setDownloads(false);
  expect(await pc.cola()).toEqual([]);
  wait();
  await pc.setDownloads(true);
  wait();
  await pc.publish("karin", 3);

  expect(await pc.colaText()).toEqual(["karin 3"]);
});

test("una Descarga exitosa o cancelada no vuelve a tocarle a ese Dispositivo", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2, 3);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "completed");
  await pc.finish("karin", 2, "cancelled");

  expect(await pc.colaText()).toEqual(["karin 3"]);
});

test("una fallida vuelve cuando se completa una Revisión posterior al fallo, y no antes", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  await pc.revise();
  wait();
  await pc.finish("karin", 1, "failed", { reason: "no-link" });
  expect(await pc.colaText()).toEqual(["karin 2"]);
  wait(4 * hour);
  expect(await pc.colaText()).toEqual(["karin 2"]);

  await pc.revise();
  expect(await pc.colaText()).toEqual(["karin 1, 2"]);

  // Si vuelve a fallar, espera a otra.
  wait();
  await pc.finish("karin", 1, "failed", { reason: "network" });
  expect(await pc.colaText()).toEqual(["karin 2"]);
  wait(4 * hour);
  await pc.revise();
  expect(await pc.colaText()).toEqual(["karin 1, 2"]);
});

test("una que falló porque solo está doblado vuelve igual, tras la siguiente Revisión completada", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "failed", { reason: "dubbed-only" });
  expect(await pc.cola()).toEqual([]);

  wait();
  await pc.revise();
  expect(await pc.colaText()).toEqual(["karin 1"]);
});

test("una Revisión que se cancela no devuelve las fallidas", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "failed");
  wait();
  await pc.tryPost("/revision/lock", {});
  await pc.tryPost("/revision/end", { result: "cancelled" });

  expect(await pc.cola()).toEqual([]);
});

test("Reintentar devuelve a la cola una fallida o una cancelada, hasta que vuelva a terminar", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "failed");
  await pc.finish("karin", 2, "cancelled");
  wait();
  await pc.retry("karin", 1);
  await pc.retry("karin", 2);
  expect(await pc.colaText()).toEqual(["karin 1, 2"]);

  wait();
  await pc.finish("karin", 1, "completed");
  await pc.finish("karin", 2, "cancelled");
  expect(await pc.cola()).toEqual([]);

  wait();
  await pc.retry("karin", 2);
  expect(await pc.colaText()).toEqual(["karin 2"]);
});

test("una cancelada no vuelve tras una Revisión, y si la reintentada falla, vuelve con la siguiente", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "cancelled");
  wait();
  await pc.revise();
  expect(await pc.cola()).toEqual([]);

  await pc.retry("karin", 1);
  wait();
  await pc.finish("karin", 1, "failed");
  expect(await pc.cola()).toEqual([]);
  wait(4 * hour);
  await pc.revise();
  expect(await pc.colaText()).toEqual(["karin 1"]);
});

test("Reintentar también sirve con un Anime que ya no sigue, solo para ese Episodio", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "cancelled");
  await pc.unfollow("karin");
  wait();
  await pc.retry("karin", 1);

  expect(await pc.cola()).toEqual([
    {
      sitio: "jkanime",
      slug: "karin",
      fichas: [{ sitio: "jkanime", slug: "karin" }],
      title: "Título de karin",
      startEpisodio: null,
      episodios: [enCola(1, { requested: true })],
    },
  ]);
});

test("Reintentar es solo de ese Dispositivo, y sirve aunque deje de descargar solo", async () => {
  const api = await createTestApi();
  const desktop = await openDownloader(api);
  const laptop = await openDownloader(api, desktop.email);
  await desktop.publish("karin", 1);
  await desktop.follow("karin", 1);
  await desktop.finish("karin", 1, "failed");
  await laptop.finish("karin", 1, "failed");
  wait();
  await desktop.retry("karin", 1);

  expect(await desktop.colaText()).toEqual(["karin 1"]);
  expect(await laptop.cola()).toEqual([]);
  await desktop.publish("karin", 2);
  expect(await desktop.colaText()).toEqual(["karin 1, 2"]);
  await desktop.setDownloads(false);
  expect(await desktop.cola()).toMatchObject([{ episodios: [enCola(1, { requested: true })] }]);
});

test("solo se reintenta lo que falló o se canceló", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "failed");
  wait();
  await pc.finish("karin", 1, "completed");
  wait();
  const retry = (number: number, more?: object) =>
    pc.tryPost("/descargas/solicitudes", {
      sitio: "jkanime",
      slug: "karin",
      number,
      kind: "retry",
      ...more,
    });

  expect(await retry(1)).toBe(409);
  expect(await retry(2)).toBe(409);
  expect(await retry(3)).toBe(409);
  expect(await retry(1, { kind: "otra" })).toBe(400);
  expect(await pc.colaText()).toEqual(["karin 2"]);
});

test("Volver a descargar una exitosa la pone en la cola, y ahí se sabe que ya había bajado", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2, 3);
  await pc.follow("karin", 1);
  for (const number of [1, 2]) await pc.finish("karin", number, "completed");
  wait();
  await pc.redownload("karin", 1);

  expect(await pc.cola()).toMatchObject([
    {
      sitio: "jkanime",
      slug: "karin",
      episodios: [enCola(1, { again: true, requested: true }), enCola(3)],
    },
  ]);

  wait();
  await pc.finish("karin", 1, "completed");
  expect(await pc.cola()).toMatchObject([{ episodios: [enCola(3)] }]);
  // Y otra vez, las que haga falta.
  wait();
  await pc.redownload("karin", 1);
  expect(await pc.cola()).toMatchObject([
    { episodios: [enCola(1, { again: true, requested: true }), enCola(3)] },
  ]);
});

test("si la que se volvió a pedir falla, reintentarla sigue siendo volver a descargar", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "completed");
  wait();
  await pc.redownload("karin", 1);
  wait();
  await pc.finish("karin", 1, "failed", { reason: "network" });
  expect(await pc.cola()).toEqual([]);

  wait();
  await pc.retry("karin", 1);
  expect(await pc.cola()).toMatchObject([
    { episodios: [enCola(1, { again: true, requested: true })] },
  ]);

  wait();
  await pc.finish("karin", 1, "failed", { reason: "network" });
  wait();
  await pc.revise();
  expect(await pc.cola()).toMatchObject([
    { episodios: [enCola(1, { again: true, requested: true })] },
  ]);
});

test("una pedida a mano que falla por un archivo ajeno no vuelve sola tras una Revisión", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "completed", { reason: "already-on-disk" });
  await pc.finish("karin", 2, "failed", { reason: "foreign-file" });
  wait();
  await pc.redownload("karin", 1);
  await pc.retry("karin", 2);
  wait();
  for (const number of [1, 2]) {
    await pc.finish("karin", number, "failed", { reason: "foreign-file" });
  }
  wait();
  await pc.revise();
  expect(await pc.cola()).toEqual([]);

  // Ya movió el archivo.
  await pc.retry("karin", 1);
  expect(await pc.cola()).toMatchObject([
    { episodios: [enCola(1, { again: true, requested: true })] },
  ]);
});

test("sin Seguimiento, una pedida a mano que falla se queda así hasta que se reintente", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 1);
  await pc.downloadHere("karin", 1);
  expect(await pc.colaText()).toEqual(["karin 1"]);
  wait();
  await pc.finish("karin", 1, "failed", { reason: "no-link" });
  for (let turn = 0; turn < 2; turn++) {
    wait(4 * hour);
    await pc.revise();
    expect(await pc.cola()).toEqual([]);
  }

  await pc.retry("karin", 1);
  expect(await pc.colaText()).toEqual(["karin 1"]);
  wait();
  await pc.finish("karin", 1, "failed", { reason: "network" });
  expect(await pc.cola()).toEqual([]);

  // Al seguirlo vuelve con la siguiente, como cualquier otra.
  await pc.follow("karin", 1);
  wait(4 * hour);
  await pc.revise();
  expect(await pc.colaText()).toEqual(["karin 1"]);
});

test("la que se volvió a pedir y no terminó se puede volver a descargar otra vez", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "completed");
  wait();
  await pc.redownload("karin", 1);
  wait();
  await pc.finish("karin", 1, "cancelled");
  wait();
  await pc.redownload("karin", 1);

  expect(await pc.cola()).toMatchObject([
    { episodios: [enCola(1, { again: true, requested: true })] },
  ]);
});

test("dejar de seguir retira lo que se había pedido de ese Anime, en todos sus Dispositivos", async () => {
  const api = await createTestApi();
  const desktop = await openDownloader(api);
  const laptop = await openDownloader(api, desktop.email);
  const other = await openDownloader(api);
  await desktop.publish("karin", 1);
  await desktop.publish("bleach", 1);
  for (const pc of [desktop, laptop, other]) {
    for (const slug of ["karin", "bleach"]) {
      await pc.follow(slug, 1);
      await pc.finish(slug, 1, "failed");
    }
  }
  wait();
  for (const pc of [desktop, laptop, other]) {
    await pc.retry("karin", 1);
    await pc.retry("bleach", 1);
  }
  await desktop.unfollow("karin");

  expect(await desktop.colaText()).toEqual(["bleach 1"]);
  expect(await laptop.colaText()).toEqual(["bleach 1"]);
  expect(await other.colaText()).toEqual(["bleach 1", "karin 1"]);
  wait();
  await desktop.revise();
  expect(await desktop.colaText()).toEqual(["bleach 1"]);
});

test("Volver a descargar funciona aunque ya no lo siga, y solo en ese Dispositivo", async () => {
  const api = await createTestApi();
  const desktop = await openDownloader(api);
  const laptop = await openDownloader(api, desktop.email);
  await desktop.publish("karin", 1);
  await desktop.follow("karin", 1);
  for (const pc of [desktop, laptop]) await pc.finish("karin", 1, "completed");
  await desktop.unfollow("karin");
  wait();
  await desktop.redownload("karin", 1);

  expect(await desktop.cola()).toMatchObject([
    { startEpisodio: null, episodios: [enCola(1, { again: true, requested: true })] },
  ]);
  expect(await laptop.cola()).toEqual([]);
});

test("solo se vuelve a descargar lo que bajó bien, y solo se reintenta lo que no", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2, 3);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "failed");
  await pc.finish("karin", 2, "completed");
  const ask = (number: number, kind: string) =>
    pc.tryPost("/descargas/solicitudes", { sitio: "jkanime", slug: "karin", number, kind });

  expect(await ask(1, "redownload")).toBe(409);
  expect(await ask(3, "redownload")).toBe(409);
  expect(await ask(2, "retry")).toBe(409);
  expect(await ask(2, "redownload")).toBe(204);
});

test("el estado de un Anime es la última Descarga de cada Episodio en ese Dispositivo", async () => {
  const api = await createTestApi();
  const pc = await openDownloader(api);
  const laptop = await openDownloader(api, pc.email);
  await pc.publish("karin", 1, 2, 3, 4);
  await pc.publish("bleach", 1);
  await pc.follow("karin", 1);
  await pc.finish("karin", 3, "cancelled", { sizeBytes: null });
  await pc.finish("karin", 1, "failed", { reason: "network", sizeBytes: null });
  await pc.finish("bleach", 1, "completed");
  await laptop.finish("karin", 2, "completed");
  wait();
  await pc.finish("karin", 1, "completed");
  const finishedAt = new Date().toISOString();

  expect(await pc.estado("karin")).toEqual([
    {
      ...{ sitio: "jkanime", slug: "karin", number: 1, result: "completed", reason: null },
      ...{ videoServer: "Mp4upload", attempts: 1, sizeBytes: 1000, finishedAt },
    },
    expect.objectContaining({ number: 3, result: "cancelled", sizeBytes: null }),
  ]);
  expect(await laptop.estado("karin")).toMatchObject([{ number: 2 }]);
  expect(await pc.estado("toriko")).toEqual([]);

  // El historial se conserva al dejar de seguirlo.
  await pc.unfollow("karin");
  expect(await pc.estado("karin")).toHaveLength(2);
});

test("si después de una exitosa hay otra que no lo fue, el estado trae las dos", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  const times: string[] = [];
  for (const result of ["failed", "completed", "completed", "cancelled", "failed"] as const) {
    await pc.finish("karin", 1, result);
    times.push(new Date().toISOString());
    wait();
  }

  expect(await pc.estado("karin")).toMatchObject([
    { number: 1, result: "completed", finishedAt: times[2] },
    { number: 1, result: "failed", finishedAt: times[4] },
  ]);
});

test("registra cada Descarga con sus datos y la hora de la API, una sola vez aunque llegue dos", async () => {
  const api = await createTestApi();
  const pc = await openDownloader(api);
  await pc.publish("karin", 1);
  const startedAt = "2026-12-23T08:00:00.000Z";
  const more = { reason: "already-on-disk", videoServer: null, startedAt } as const;

  await pc.finish("karin", 1, "completed", more);
  const finishedAt = new Date();
  wait();
  await pc.finish("karin", 1, "completed", more);

  expect(await api.db.select().from(descarga)).toEqual([
    expect.objectContaining({
      sitio: "jkanime",
      slug: "karin",
      number: 1,
      result: "completed",
      reason: "already-on-disk",
      videoServer: null,
      attempts: 1,
      sizeBytes: 1000,
      startedAt: new Date(startedAt),
      finishedAt,
    }),
  ]);
});

test("no registra la de un Episodio que no está en el Catálogo, ni datos sin sentido", async () => {
  const api = await createTestApi();
  const pc = await openDownloader(api);
  await pc.publish("karin", 1);
  const valid = report("karin", 1, "completed");

  expect(await pc.tryPost("/descargas", { ...valid, number: 2 })).toBe(404);
  expect(await pc.tryPost("/descargas", { ...valid, sitio: "jkanime", slug: "bleach" })).toBe(404);
  expect(await pc.tryPost("/descargas", { ...valid, reason: "porque sí" })).toBe(400);
  expect(await pc.tryPost("/descargas", { ...valid, sizeBytes: -1 })).toBe(400);
  expect(await api.db.select().from(descarga)).toEqual([]);
});

test("registra varias de una vez, en su orden y una sola vez aunque lleguen dos", async () => {
  const api = await createTestApi();
  const pc = await openDownloader(api);
  await pc.publish("karin", 0, 1, 2, 2.5, 3);
  await pc.follow("karin", 1);
  await pc.finish("karin", 2, "cancelled");
  wait();
  const onDisk = { reason: "already-on-disk", videoServer: null } as const;
  const reports = [
    ...[0, 1, 2.5].map((number) => ({ ...report("karin", number, "completed"), ...onDisk })),
    { ...report("karin", 2, "failed"), startedAt: "2026-12-23T08:00:00.000Z" },
    { ...report("karin", 2, "completed"), ...onDisk },
  ];

  expect(await pc.finishAll(reports)).toEqual({ unknown: [] });
  wait();
  expect(await pc.finishAll(reports)).toEqual({ unknown: [] });

  expect(await pc.colaText()).toEqual(["karin 3"]);
  expect(await api.db.select().from(descarga)).toHaveLength(6);
  expect(await pc.estado("karin")).toMatchObject([
    { number: 0, result: "completed", reason: "already-on-disk", sizeBytes: 1000 },
    { number: 1, result: "completed" },
    { number: 2, result: "completed" },
    { number: 2.5, result: "completed" },
  ]);
  expect(await pc.enDispositivos("karin")).toMatchObject([
    { dispositivoId: pc.id, episodios: [0, 1, 2, 2.5].map((number) => ({ number })) },
  ]);
});

test("de varias, dice cuáles no están en el Catálogo y registra las demás", async () => {
  const api = await createTestApi();
  const pc = await openDownloader(api);
  await pc.publish("karin", 1, 2);
  const reports = [
    report("karin", 9, "completed"),
    report("karin", 1, "completed"),
    report("bleach", 1, "completed"),
    report("karin", 2, "completed"),
  ];

  expect(await pc.finishAll(reports)).toEqual({ unknown: [0, 2] });
  expect(await pc.estado("karin")).toMatchObject([{ number: 1 }, { number: 2 }]);

  const [valid] = reports;
  for (const body of [[], [valid, { ...valid, sizeBytes: -1 }], Array(201).fill(valid)])
    expect(await pc.tryPost("/descargas/terminadas", body)).toBe(400);
});

test("dejar de seguir y volver a seguir no repite lo que ya bajó", async () => {
  const pc = await openDownloader(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.follow("karin", 1);
  await pc.finish("karin", 1, "completed");

  await pc.unfollow("karin");
  expect(await pc.cola()).toEqual([]);
  wait();
  await pc.follow("karin", 1);

  expect(await pc.colaText()).toEqual(["karin 2"]);
});

test("dos Dispositivos del mismo Usuario van cada uno por su cuenta", async () => {
  const api = await createTestApi();
  const desktop = await openDownloader(api);
  const laptop = await open(api, desktop.email);
  await desktop.publish("karin", 1, 2);
  await desktop.follow("karin", 1);
  wait();
  await laptop.setDownloads(true);
  wait();
  await desktop.publish("karin", 3);
  await desktop.finish("karin", 3, "completed");

  expect(await desktop.colaText()).toEqual(["karin 1, 2"]);
  expect(await laptop.colaText()).toEqual(["karin 3"]);
});

test("un Usuario no recibe lo que sigue otro, ni le afecta lo que otro bajó", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await openDownloader(api), await openDownloader(api)];
  await ana.publish("karin", 1, 2);
  await ana.publish("bleach", 1);
  await ana.follow("karin", 1);
  await ana.follow("bleach", 1);
  await beto.follow("karin", 2);
  await ana.finish("karin", 2, "completed");

  expect(await ana.colaText()).toEqual(["bleach 1", "karin 1"]);
  expect(await beto.colaText()).toEqual(["karin 2"]);
});

test("dos Usuarios en la misma computadora tampoco se mezclan", async () => {
  const api = await createTestApi();
  const id = randomUUID();
  const [ana, beto] = await Promise.all(
    ["ana", "beto"].map(async (name) => {
      const { token } = await api.seedSession({ email: `${name}@example.com` });
      return async (method: string, path: string, body?: unknown) => {
        const init = { method, headers: { "x-dispositivo-id": id }, body: JSON.stringify(body) };
        const response = await api.requestAs(token, path, init);
        return response.status === 204 ? null : response.json();
      };
    }),
  );
  if (!ana || !beto) throw new Error("Faltan los Usuarios");
  for (const send of [ana, beto]) await send("PUT", "/dispositivo", { name: "PC", os: "Linux" });
  await ana("PUT", "/dispositivo/descarga", { enabled: true });
  wait();
  const episodios = [{ number: 1 }];
  await ana("PUT", "/fichas/jkanime/karin", {
    title: "K",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios,
  });
  for (const send of [ana, beto])
    await send("PUT", "/seguimientos/jkanime/karin", { startEpisodio: 1 });

  expect(await ana("GET", "/descargas")).toMatchObject([
    { sitio: "jkanime", slug: "karin", episodios: [enCola(1)] },
  ]);
  expect(await beto("GET", "/descargas")).toEqual([]);
});

test("Descargar también aquí pone solo ese Episodio en la cola, aunque el Dispositivo no descargue solo", async () => {
  const api = await createTestApi();
  const desktop = await openDownloader(api);
  const laptop = await open(api, desktop.email);
  await desktop.publish("karin", 1, 2, 2.5);
  await desktop.follow("karin", 1);
  await desktop.finish("karin", 2, "completed");
  wait();
  await laptop.downloadHere("karin", 2);
  // Pedirlo otra vez no cambia nada, y un especial también se puede pedir.
  await laptop.downloadHere("karin", 2);
  await laptop.downloadHere("karin", 2.5);

  expect(await laptop.cola()).toMatchObject([
    {
      startEpisodio: 1,
      episodios: [enCola(2, { requested: true }), enCola(2.5, { requested: true })],
    },
  ]);
  expect(await desktop.colaText()).toEqual(["karin 1"]);

  wait();
  await laptop.finish("karin", 2, "completed");
  expect(await laptop.colaText()).toEqual(["karin 2.5"]);
});

test("Descargar también aquí no hace falta que siga el Anime, y sirve con uno que falló o se canceló", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 1, 2);
  await pc.finish("karin", 1, "failed");
  await pc.finish("karin", 2, "cancelled");
  wait();
  for (const number of [1, 2]) await pc.downloadHere("karin", number);

  expect(await pc.cola()).toMatchObject([
    {
      startEpisodio: null,
      episodios: [enCola(1, { requested: true }), enCola(2, { requested: true })],
    },
  ]);
});

test("no se puede pedir aquí lo que ya bajó aquí, ni lo que no está en el Catálogo", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("karin", 1);
  await pc.finish("karin", 1, "completed");
  wait();
  await pc.finish("karin", 1, "failed");
  const ask = (slug: string, number: number) =>
    pc.tryPost("/descargas/solicitudes", { sitio: "jkanime", slug, number, kind: "download" });

  expect(await ask("karin", 1)).toBe(409);
  expect(await ask("karin", 2)).toBe(409);
  expect(await ask("bleach", 1)).toBe(409);
  expect(await pc.cola()).toEqual([]);
  expect(api.errors).toEqual([]);
});

test("Descargar los que faltan aquí pide, en orden, los no especiales desde el de inicio que no bajaron", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 10, 1, 2, 3, 4, 5, 5.5, 6);
  await pc.follow("karin", 2);
  await pc.finish("karin", 3, "completed");
  await pc.finish("karin", 4, "failed");
  await pc.finish("karin", 5, "cancelled");
  // Volver a descargarlo falló, pero ya había bajado.
  await pc.finish("karin", 6, "completed");
  wait();
  await pc.finish("karin", 6, "failed");
  wait();
  await pc.downloadMissing("karin");

  expect(await pc.cola()).toMatchObject([
    {
      startEpisodio: 2,
      episodios: [
        enCola(2, { requested: true }),
        enCola(4, { requested: true }),
        enCola(5, { requested: true }),
        enCola(10, { requested: true }),
      ],
    },
  ]);
});

test("los que faltan no incluyen los que ya están en la cola, sea sola o a mano, y repetirlo no hace nada", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  await pc.publish("karin", 1, 2, 3);
  await pc.follow("karin", 1);
  wait();
  await pc.setDownloads(true);
  wait();
  await pc.publish("karin", 4);
  await pc.downloadHere("karin", 2);
  const before = await api.db.select().from(solicitud);
  wait();
  await pc.downloadMissing("karin");

  expect(await pc.cola()).toMatchObject([
    {
      episodios: [
        enCola(1, { requested: true }),
        enCola(2, { requested: true }),
        enCola(3, { requested: true }),
        enCola(4),
      ],
    },
  ]);
  const asked = await api.db.select().from(solicitud);
  expect(asked).toEqual(expect.arrayContaining(before));
  wait();
  await pc.downloadMissing("karin");
  expect(await api.db.select().from(solicitud)).toEqual(asked);

  // Sin "Esta PC descarga", queda solo lo que se pidió.
  await pc.setDownloads(false);
  expect(await pc.colaText()).toEqual(["karin 1, 2, 3"]);
  await pc.setDownloads(true);
  expect(await pc.colaText()).toEqual(["karin 1, 2, 3"]);
});

test("los que faltan son solo de ese Dispositivo y de un Anime que sigue", async () => {
  const api = await createTestApi();
  const desktop = await open(api);
  const laptop = await open(api, desktop.email);
  const other = await open(api);
  await desktop.publish("karin", 1, 2);
  await desktop.follow("karin", 1);
  await desktop.finish("karin", 1, "completed");
  await laptop.finish("karin", 2, "completed");
  wait();
  await laptop.downloadMissing("karin");

  expect(await laptop.colaText()).toEqual(["karin 1"]);
  expect(await desktop.cola()).toEqual([]);
  expect(await other.cola()).toEqual([]);
  expect(
    await other.tryPost("/descargas/solicitudes/faltan", { sitio: "jkanime", slug: "karin" }),
  ).toBe(409);
  expect(await other.tryPost("/descargas/solicitudes/faltan", {})).toBe(400);
  expect(await other.cola()).toEqual([]);
});

test("una pedida a mano que falla vuelve tras una Revisión también si el Dispositivo no descarga solo", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("karin", 1);
  await pc.follow("karin", 1);
  await pc.downloadMissing("karin");
  wait();
  await pc.finish("karin", 1, "failed", { reason: "network" });
  expect(await pc.cola()).toEqual([]);
  wait();
  await pc.revise();

  expect(await pc.colaText()).toEqual(["karin 1"]);
});

test("dice qué pasó con cada Episodio en cada Dispositivo del Usuario, y nada de los demás", async () => {
  const api = await createTestApi();
  const desktop = await open(api);
  const laptop = await open(api, desktop.email);
  const empty = await open(api, desktop.email);
  const other = await open(api);
  await desktop.publish("karin", 1, 2, 3);
  await desktop.publish("bleach", 1);
  await desktop.finish("karin", 2, "failed");
  await desktop.finish("bleach", 1, "completed");
  await laptop.finish("karin", 3, "cancelled");
  await laptop.finish("karin", 1, "failed");
  const first = new Date().toISOString();
  wait();
  await laptop.finish("karin", 1, "completed");
  const second = new Date().toISOString();
  wait();
  // Volver a descargarlo falló: allí sigue estando.
  await laptop.finish("karin", 1, "failed");
  await other.finish("karin", 3, "completed");

  for (const pc of [desktop, laptop, empty]) {
    const found = await pc.enDispositivos("karin");
    expect(found).toHaveLength(2);
    expect(found).toEqual(
      expect.arrayContaining([
        {
          dispositivoId: desktop.id,
          episodios: [{ number: 2, result: "failed", finishedAt: first }],
        },
        {
          dispositivoId: laptop.id,
          episodios: [
            { number: 1, result: "completed", finishedAt: second },
            { number: 3, result: "cancelled", finishedAt: first },
          ],
        },
      ]),
    );
  }
  expect(await other.enDispositivos("karin")).toMatchObject([{ dispositivoId: other.id }]);
  expect(await desktop.enDispositivos("toriko")).toEqual([]);
});

test("un Anime muy largo llega entero", async () => {
  const api = await createTestApi();
  const pc = await openDownloader(api);
  const numbers = Array.from({ length: 1180 }, (_, index) => index + 1);
  for (let from = 0; from < numbers.length; from += 200) {
    await pc.publish("one-piece", ...numbers.slice(from, from + 200));
  }
  await pc.follow("one-piece", 1);

  expect((await pc.cola())[0]?.episodios).toEqual(numbers.map((number) => enCola(number)));

  // Y se pide entero de una vez.
  const laptop = await open(api, pc.email);
  await laptop.downloadMissing("one-piece");
  expect((await laptop.cola())[0]?.episodios).toEqual(
    numbers.map((number) => enCola(number, { requested: true })),
  );
});

test("sin sesión responde 401, y sin el id del Dispositivo, 400", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();

  expect((await api.app.request("/descargas")).status).toBe(401);
  expect((await api.requestAs(token, "/descargas")).status).toBe(400);
  expect((await api.app.request("/descargas/jkanime/karin")).status).toBe(401);
  expect((await api.requestAs(token, "/descargas/jkanime/karin")).status).toBe(400);
  const init = { method: "POST", body: "{}" };
  expect((await api.app.request("/descargas", init)).status).toBe(401);
  expect((await api.requestAs(token, "/descargas", init)).status).toBe(400);
  expect((await api.app.request("/descargas/solicitudes", init)).status).toBe(401);
  expect((await api.requestAs(token, "/descargas/solicitudes", init)).status).toBe(400);
  expect((await api.app.request("/descargas/solicitudes/faltan", init)).status).toBe(401);
  expect((await api.requestAs(token, "/descargas/solicitudes/faltan", init)).status).toBe(400);
  expect((await api.app.request("/descargas/jkanime/karin/dispositivos")).status).toBe(401);
  expect((await api.requestAs(token, "/descargas/jkanime/karin/dispositivos")).status).toBe(400);
});
