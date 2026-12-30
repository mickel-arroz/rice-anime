import {
  animeav1,
  type Dispositivo,
  type DispositivoVinculado,
  jkanime,
  type Sitio,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { eq } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import { dispositivo } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const desktopId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001";
const laptopId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002";
const oldId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0003";
const longAgo = new Date("2026-01-01T00:00:00.000Z");

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

const register = (api: TestApi, token: string, id: string, name = "PC-DE-ANA", os = "Windows 11") =>
  api.requestAs(token, "/dispositivo", {
    method: "PUT",
    headers: { "x-dispositivo-id": id, "content-type": "application/json" },
    body: JSON.stringify({ name, os }),
  });

const setDownloads = (api: TestApi, token: string, id: string, enabled: unknown) =>
  api.requestAs(token, "/dispositivo/descarga", {
    method: "PUT",
    headers: { "x-dispositivo-id": id, "content-type": "application/json" },
    body: JSON.stringify({ enabled }),
  });

const downloadsSince = async (response: Response) =>
  ((await response.json()) as Dispositivo).downloadsSince;

const list = async (api: TestApi, token: string, id = desktopId) => {
  const response = await api.requestAs(token, "/dispositivos", {
    headers: { "x-dispositivo-id": id },
  });
  expect(response.status).toBe(200);
  return (await response.json()) as DispositivoVinculado[];
};

/** `from` pide que `id` se llame `name`. */
const rename = (api: TestApi, token: string, id: string, name: unknown, from = desktopId) =>
  api.requestAs(token, `/dispositivos/${id}`, {
    method: "PATCH",
    headers: { "x-dispositivo-id": from, "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });

const rows = (api: TestApi) => api.db.select().from(dispositivo);

/** Deja todos los Dispositivos como vinculados y vistos hace mucho. */
const makeOld = (api: TestApi) =>
  api.db.update(dispositivo).set({ linkedAt: longAgo, lastSeenAt: longAgo });

const setLastSeen = (api: TestApi, id: string, lastSeenAt: Date) =>
  api.db.update(dispositivo).set({ lastSeenAt }).where(eq(dispositivo.id, id));

test("registra el Dispositivo con su nombre, su sistema y sus fechas", async () => {
  const api = await createTestApi();
  const { token, userId } = await api.seedSession();
  const before = Date.now();

  const response = await register(api, token, desktopId);

  expect(response.status).toBe(200);
  const body = (await response.json()) as Dispositivo;
  expect(body).toEqual({
    id: desktopId,
    name: "PC-DE-ANA",
    os: "Windows 11",
    linkedAt: expect.any(String),
    lastSeenAt: expect.any(String),
    downloadsSince: null,
    sitiosActivos: expect.any(Array),
  });
  expect(Date.parse(body.linkedAt)).toBeGreaterThanOrEqual(before);
  expect(Date.parse(body.lastSeenAt)).toBeGreaterThanOrEqual(before);
  expect(await rows(api)).toMatchObject([{ id: desktopId, userId, name: "PC-DE-ANA" }]);
});

test("registrarlo otra vez, incluso con una sesión nueva, actualiza su sistema sin duplicarlo", async () => {
  const api = await createTestApi();
  const first = await api.seedSession({ email: "ana@example.com" });
  await register(api, first.token, desktopId);
  await makeOld(api);
  const second = await api.seedSession({ email: "ana@example.com" });

  const response = await register(api, second.token, desktopId, "PC-DE-ANA", "Windows 12");

  const body = (await response.json()) as Dispositivo;
  expect(body).toMatchObject({ name: "PC-DE-ANA", os: "Windows 12" });
  expect(body.linkedAt).toBe(longAgo.toISOString());
  expect(Date.parse(body.lastSeenAt)).toBeGreaterThan(longAgo.getTime());
  expect(await rows(api)).toHaveLength(1);
});

test("dos registros a la vez del mismo Dispositivo dejan uno solo", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();

  const responses = await Promise.all([
    register(api, token, desktopId),
    register(api, token, desktopId),
  ]);

  expect(responses.map((response) => response.status)).toEqual([200, 200]);
  expect(await rows(api)).toHaveLength(1);
});

test("el mismo Usuario en dos instalaciones tiene dos Dispositivos", async () => {
  const api = await createTestApi();
  const { token, userId } = await api.seedSession();

  await register(api, token, desktopId);
  await register(api, token, laptopId, "PORTATIL");

  expect((await rows(api)).map((row) => [row.id, row.userId]).sort()).toEqual([
    [desktopId, userId],
    [laptopId, userId],
  ]);
});

test.each([
  ["GET", "/me"],
  ["DELETE", "/session"],
])("%s %s actualiza la última vez visto solo del Dispositivo que la hace", async (method, path) => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  await register(api, token, laptopId);
  await makeOld(api);
  const before = Date.now();

  await api.requestAs(token, path, { method, headers: { "x-dispositivo-id": desktopId } });

  const seen = new Map((await rows(api)).map((row) => [row.id, row.lastSeenAt.getTime()]));
  expect(seen.get(desktopId)).toBeGreaterThanOrEqual(before);
  expect(seen.get(laptopId)).toBe(longAgo.getTime());
});

test("no vuelve a guardar la última vez visto de uno que se vio hace menos de un minuto", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  const justNow = new Date(Date.now() - 20_000);
  await setLastSeen(api, desktopId, justNow);

  await api.requestAs(token, "/me", { headers: { "x-dispositivo-id": desktopId } });

  expect((await rows(api)).map((row) => row.lastSeenAt)).toEqual([justNow]);
});

test("una petición sin Dispositivo, o con uno sin registrar, funciona y no crea ninguno", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();

  for (const headers of [{}, { "x-dispositivo-id": desktopId }, { "x-dispositivo-id": "nada" }]) {
    expect((await api.requestAs(token, "/me", { headers })).status).toBe(200);
  }

  expect(await rows(api)).toEqual([]);
});

test("otro Usuario con el mismo id no ve ni toca el Dispositivo ajeno: obtiene el suyo", async () => {
  const api = await createTestApi();
  const ana = await api.seedSession({ email: "ana@example.com" });
  const beto = await api.seedSession({ email: "beto@example.com" });
  await register(api, ana.token, desktopId, "PC-DE-ANA");
  await makeOld(api);
  const [anaBefore] = await rows(api);

  // Antes de registrar el suyo, el id de Ana no le sirve para nada.
  await api.requestAs(beto.token, "/me", { headers: { "x-dispositivo-id": desktopId } });
  expect(await rows(api)).toEqual([anaBefore]);

  const response = await register(api, beto.token, desktopId, "PC-DE-BETO", "Linux");
  const body = (await response.json()) as Dispositivo;
  expect(body).toMatchObject({ name: "PC-DE-BETO", os: "Linux" });
  expect(body.linkedAt).not.toBe(longAgo.toISOString());
  await api.requestAs(beto.token, "/me", { headers: { "x-dispositivo-id": desktopId } });

  const after = await rows(api);
  expect(after).toHaveLength(2);
  expect(after.find((row) => row.userId === ana.userId)).toEqual(anaBefore);
  expect(after.find((row) => row.userId === beto.userId)?.name).toBe("PC-DE-BETO");
});

test("registrar sin sesión responde 401 y no guarda nada", async () => {
  const api = await createTestApi();

  expect((await register(api, "desconocido", desktopId)).status).toBe(401);
  expect(await rows(api)).toEqual([]);
});

test("registrar con datos inválidos responde 400", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();

  expect((await register(api, token, "no-es-un-id")).status).toBe(400);
  expect((await register(api, token, desktopId, "  ")).status).toBe(400);
  const notJson = { method: "PUT", headers: { "x-dispositivo-id": desktopId }, body: "{" };
  expect((await api.requestAs(token, "/dispositivo", notJson)).status).toBe(400);
  expect((await api.requestAs(token, "/dispositivo", { method: "PUT", body: "{}" })).status).toBe(
    400,
  );
  expect(await rows(api)).toEqual([]);
});

test("activar la descarga guarda desde cuándo, y registrarse otra vez lo conserva", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  const before = Date.now();

  const response = await setDownloads(api, token, desktopId, true);

  expect(response.status).toBe(200);
  const since = await downloadsSince(response);
  expect(Date.parse(since ?? "")).toBeGreaterThanOrEqual(before);
  expect(await downloadsSince(await register(api, token, desktopId))).toBe(since);
});

test("activarla cuando ya lo estaba no cambia la fecha", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  await setDownloads(api, token, desktopId, true);
  await api.db.update(dispositivo).set({ downloadsSince: longAgo });

  const again = await setDownloads(api, token, desktopId, true);

  expect(await downloadsSince(again)).toBe(longAgo.toISOString());
});

test("desactivarla deja de descargar, y al volver a activarla cuenta desde ese momento", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  await setDownloads(api, token, desktopId, true);
  await api.db.update(dispositivo).set({ downloadsSince: longAgo });

  expect(await downloadsSince(await setDownloads(api, token, desktopId, false))).toBeNull();
  expect(await downloadsSince(await register(api, token, desktopId))).toBeNull();

  const since = await downloadsSince(await setDownloads(api, token, desktopId, true));
  expect(Date.parse(since ?? "")).toBeGreaterThan(longAgo.getTime());
});

test("activarla solo cambia ese Dispositivo de ese Usuario", async () => {
  const api = await createTestApi();
  const ana = await api.seedSession({ email: "ana@example.com" });
  const beto = await api.seedSession({ email: "beto@example.com" });
  await register(api, ana.token, desktopId);
  await register(api, ana.token, laptopId);
  await register(api, beto.token, desktopId);

  await setDownloads(api, ana.token, desktopId, true);

  expect(await downloadsSince(await register(api, ana.token, desktopId))).not.toBeNull();
  expect(await downloadsSince(await register(api, ana.token, laptopId))).toBeNull();
  expect(await downloadsSince(await register(api, beto.token, desktopId))).toBeNull();

  await setDownloads(api, beto.token, desktopId, false);
  expect(await downloadsSince(await register(api, ana.token, desktopId))).not.toBeNull();
});

test("activarla en un Dispositivo sin registrar, o ajeno, responde 404 y no crea ninguno", async () => {
  const api = await createTestApi();
  const ana = await api.seedSession({ email: "ana@example.com" });
  const beto = await api.seedSession({ email: "beto@example.com" });
  await register(api, ana.token, desktopId);

  expect((await setDownloads(api, beto.token, desktopId, true)).status).toBe(404);

  expect(await rows(api)).toMatchObject([{ userId: ana.userId, downloadsSince: null }]);
});

test("activarla sin sesión responde 401, y con datos inválidos, 400", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);

  expect((await setDownloads(api, "desconocido", desktopId, true)).status).toBe(401);
  expect((await setDownloads(api, token, "no-es-un-id", true)).status).toBe(400);
  expect((await setDownloads(api, token, desktopId, "sí")).status).toBe(400);
  expect(await rows(api)).toMatchObject([{ downloadsSince: null }]);
});

test("la lista trae mis Dispositivos: primero el actual, y después del visto más recientemente al que menos", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, oldId, "PC del cuarto", "Linux");
  await register(api, token, laptopId, "Laptop", "macOS 15.1");
  await register(api, token, desktopId);
  await setDownloads(api, token, laptopId, true);
  await setLastSeen(api, oldId, longAgo);
  await setLastSeen(api, laptopId, new Date(Date.now() - 60_000));

  const all = await list(api, token);

  expect(all).toEqual([
    {
      id: desktopId,
      name: "PC-DE-ANA",
      os: "Windows 11",
      linkedAt: expect.any(String),
      lastSeenAt: expect.any(String),
      downloadsSince: null,
      active: true,
      current: true,
    },
    expect.objectContaining({ name: "Laptop", os: "macOS 15.1", active: true, current: false }),
    expect.objectContaining({ name: "PC del cuarto", os: "Linux", active: false, current: false }),
  ]);
  expect(all.map(({ downloadsSince }) => downloadsSince !== null)).toEqual([false, true, false]);
  // El mismo Usuario, desde otro.
  expect((await list(api, token, laptopId)).map(({ name }) => name)).toEqual([
    "Laptop",
    "PC-DE-ANA",
    "PC del cuarto",
  ]);
});

test.each([
  ["hace menos de 24 horas está activo", -60_000, true],
  ["hace más de 24 horas no lo está", 60_000, false],
])("uno visto %s", async (_case, beyond, active) => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  await register(api, token, laptopId);
  await setLastSeen(api, laptopId, new Date(Date.now() - 24 * 60 * 60_000 - beyond));

  expect((await list(api, token)).find(({ id }) => id === laptopId)?.active).toBe(active);
});

test("renombrar uno se ve igual desde los demás, y registrarse otra vez no lo deshace", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);
  await register(api, token, laptopId, "PORTATIL");
  await makeOld(api);

  const response = await rename(api, token, laptopId, "  Laptop ");

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    id: laptopId,
    name: "Laptop",
    lastSeenAt: longAgo.toISOString(),
    active: false,
    current: false,
  });
  expect((await list(api, token)).map(({ name }) => name)).toEqual(["PC-DE-ANA", "Laptop"]);
  // Lo que hace esa computadora en cada Sincronización, con su nombre de red.
  const registered = await register(api, token, laptopId, "PORTATIL");
  expect(await registered.json()).toMatchObject({ name: "Laptop" });
  expect((await list(api, token, laptopId))[0]).toMatchObject({ name: "Laptop", current: true });
});

test("no veo ni renombro los Dispositivos de otro Usuario, aunque compartan id", async () => {
  const api = await createTestApi();
  const ana = await api.seedSession({ email: "ana@example.com" });
  const beto = await api.seedSession({ email: "beto@example.com" });
  await register(api, ana.token, desktopId);
  await register(api, ana.token, laptopId, "Laptop de Ana");
  await register(api, beto.token, desktopId, "PC-DE-BETO");

  expect((await list(api, beto.token)).map(({ name }) => name)).toEqual(["PC-DE-BETO"]);
  expect((await rename(api, beto.token, laptopId, "De Beto")).status).toBe(404);
  expect((await rename(api, beto.token, desktopId, "De Beto")).status).toBe(200);

  expect((await list(api, ana.token)).map(({ name }) => name)).toEqual([
    "PC-DE-ANA",
    "Laptop de Ana",
  ]);
});

test("la lista y renombrar piden sesión, y renombrar, un nombre de 1 a 40 caracteres", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  await register(api, token, desktopId);

  expect((await api.requestAs("desconocido", "/dispositivos")).status).toBe(401);
  expect((await rename(api, "desconocido", desktopId, "Laptop")).status).toBe(401);
  for (const name of ["", "   ", "x".repeat(41), 7]) {
    expect((await rename(api, token, desktopId, name)).status).toBe(400);
  }
  expect((await rename(api, token, "no-es-un-id", "Laptop")).status).toBe(400);
  expect(await rows(api)).toMatchObject([{ name: "PC-DE-ANA" }]);
  expect((await rename(api, token, desktopId, "x".repeat(40))).status).toBe(200);
});

describe("al registrarse recibe los Sitios activos", () => {
  const recibidos = async (activos: readonly Sitio[], conoce?: string | null) => {
    const api = await createTestApi({ activos, ...(conoce !== undefined && { conoce }) });
    const { token } = await api.seedSession();
    const response = await register(api, token, desktopId);
    return ((await response.json()) as { sitiosActivos: unknown }).sitiosActivos;
  };

  test("por prioridad, y si cada uno es libre: nada más, porque lo demás lo sabe la app", async () => {
    expect(await recibidos([jkanime, animeav1])).toEqual([
      { id: "jkanime", isLibre: false },
      { id: "animeav1", isLibre: true },
    ]);
    expect(await recibidos([{ ...jkanime, isLibre: true }])).toEqual([
      { id: "jkanime", isLibre: true },
    ]);
  });

  test("solo los que su versión conoce", async () => {
    const activos = [tercerSitio, animeav1, jkanime];
    const deLaAnterior = [
      { id: "animeav1", isLibre: true },
      { id: "jkanime", isLibre: false },
    ];
    expect(await recibidos(activos, "animeav1,jkanime")).toEqual(deLaAnterior);
    expect(await recibidos(activos, null)).toEqual(deLaAnterior);
    expect(await recibidos([tercerSitio], "animeav1,jkanime")).toEqual([]);
    expect(await recibidos([tercerSitio], "animeav1,animeflv")).toEqual([
      { id: "animeflv", isLibre: true },
    ]);
  });
});
