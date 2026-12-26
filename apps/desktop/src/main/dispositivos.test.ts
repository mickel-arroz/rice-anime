import type { DispositivoVinculado } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createDispositivos } from "./dispositivos.ts";

const now = "2026-12-24T20:00:00.000Z";
const pcId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001";
const laptopId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const entry = (id: string, name: string): DispositivoVinculado => ({
  id,
  name,
  os: "Linux",
  linkedAt: now,
  lastSeenAt: now,
  downloadsSince: null,
  active: true,
  current: id === pcId,
});

/** Una API falsa con dos Dispositivos, que puede retener o fallar cada respuesta. */
function setUp() {
  const world = {
    dispositivos: [entry(pcId, "PC"), entry(laptopId, "PORTATIL")],
    requests: [] as string[],
    /** Se espera antes de responder, con la respuesta ya decidida. */
    hold: async (_request: string) => {},
    fail: null as "offline" | number | null,
    checkSession: vi.fn(),
    onChange: vi.fn(),
  };
  const answer = (path: string, init?: RequestInit) => {
    const id = path.split("/")[2] ?? "";
    if (init?.method === "DELETE") {
      world.dispositivos = world.dispositivos.filter((one) => one.id !== id);
      return new Response(null, { status: 204 });
    }
    if (init?.method !== "PATCH") return Response.json(world.dispositivos);
    const { name } = JSON.parse(String(init.body));
    world.dispositivos = world.dispositivos.map((one) => (one.id === id ? { ...one, name } : one));
    return Response.json(world.dispositivos.find((one) => one.id === id));
  };
  const dispositivos = createDispositivos({
    request: async (path, init) => {
      const name = `${init?.method ?? "GET"} ${path}`;
      world.requests.push(name);
      if (world.fail === "offline") throw new Error("Sin conexión");
      const response = world.fail ? new Response(null, { status: world.fail }) : answer(path, init);
      await world.hold(name);
      return response;
    },
    checkSession: world.checkSession,
    onChange: world.onChange,
  });
  const names = () => dispositivos.getState().dispositivos?.map(({ name }) => name);
  /** Con la sesión iniciada y la lista cargada. */
  async function open() {
    dispositivos.sessionChecked({ offline: false });
    await dispositivos.synced();
  }
  return { world, dispositivos, names, open };
}

test("cada Sincronización trae la lista, con su hora, y avisa", async () => {
  const { world, dispositivos, names, open } = setUp();
  expect(dispositivos.getState()).toEqual({ dispositivos: null, syncedAt: null, failed: false });

  await open();
  const loaded = { dispositivos: world.dispositivos, syncedAt: now, failed: false };
  expect(dispositivos.getState()).toEqual(loaded);
  expect(world.onChange).toHaveBeenLastCalledWith(loaded);

  // Otro Dispositivo le cambió el nombre.
  world.dispositivos = [entry(pcId, "PC"), entry(laptopId, "Laptop")];
  await open();
  expect(names()).toEqual(["PC", "Laptop"]);
});

test("sin conexión, o si la API falla, conserva lo último y su hora", async () => {
  const { world, dispositivos, names, open } = setUp();
  await open();

  dispositivos.sessionChecked({ offline: true });
  expect(world.requests).toEqual(["GET /dispositivos"]);

  vi.setSystemTime("2026-12-24T20:15:00.000Z");
  world.fail = 500;
  await open();
  expect(names()).toEqual(["PC", "PORTATIL"]);
  expect(dispositivos.getState()).toMatchObject({ syncedAt: now, failed: true });
});

test("renombrar otro lo guarda en la API y se ve sin esperar a la Sincronización", async () => {
  const { world, dispositivos, names, open } = setUp();
  await open();

  expect(await dispositivos.rename(laptopId, "Laptop")).toBe(true);

  expect(names()).toEqual(["PC", "Laptop"]);
  expect(world.requests).toEqual(["GET /dispositivos", `PATCH /dispositivos/${laptopId}`]);
  expect(world.checkSession).not.toHaveBeenCalled();
});

test("renombrar este comprueba la sesión, que también dice su nombre", async () => {
  const { world, dispositivos, open } = setUp();
  await open();

  await dispositivos.rename(pcId, "PC del estudio");

  expect(world.checkSession).toHaveBeenCalledOnce();
});

test.each(["offline", 500, 404] as const)(
  "si no se pudo renombrar (%s) lo dice, no cambia nada y comprueba la sesión",
  async (fail) => {
    const { world, dispositivos, names, open } = setUp();
    await open();
    world.fail = fail;

    expect(await dispositivos.rename(laptopId, "Laptop")).toBe(false);

    expect(names()).toEqual(["PC", "PORTATIL"]);
    expect(world.checkSession).toHaveBeenCalledOnce();
  },
);

test("una lista pedida antes de renombrar no devuelve el nombre viejo", async () => {
  const { world, dispositivos, names, open } = setUp();
  await open();
  const { promise, resolve } = Promise.withResolvers<void>();
  world.hold = (request) => (request.startsWith("GET") ? promise : Promise.resolve());
  const late = open();

  await dispositivos.rename(laptopId, "Laptop");
  expect(names()).toEqual(["PC", "Laptop"]);

  resolve();
  await late;
  expect(names()).toEqual(["PC", "Laptop"]);
  expect(world.requests.filter((request) => request.startsWith("GET"))).toHaveLength(3);
});

test("al cerrar la sesión olvida la lista, aunque un cambio termine después", async () => {
  const { world, dispositivos, open } = setUp();
  await open();
  const { promise, resolve } = Promise.withResolvers<void>();
  world.hold = () => promise;
  const renaming = dispositivos.rename(laptopId, "Laptop");

  dispositivos.dispose();
  resolve();
  await renaming;

  expect(dispositivos.getState().dispositivos).toBeNull();
});

test("desvincular otro lo quita de la lista sin esperar a la Sincronización", async () => {
  const { world, dispositivos, names, open } = setUp();
  await open();

  expect(await dispositivos.unlink(laptopId)).toBe(true);

  expect(names()).toEqual(["PC"]);
  expect(world.requests).toEqual(["GET /dispositivos", `DELETE /dispositivos/${laptopId}`]);
  expect(world.checkSession).not.toHaveBeenCalled();
});

test.each(["offline", 500, 409] as const)(
  "si no se pudo desvincular (%s) lo dice, sigue en la lista y comprueba la sesión",
  async (fail) => {
    const { world, dispositivos, names, open } = setUp();
    await open();
    world.fail = fail;

    expect(await dispositivos.unlink(laptopId)).toBe(false);

    expect(names()).toEqual(["PC", "PORTATIL"]);
    expect(world.checkSession).toHaveBeenCalledOnce();
  },
);
