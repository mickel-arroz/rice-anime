import type { Seguimiento, Usuario } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import type { SessionState } from "../shared/ipc.ts";
import type { SeguimientosState } from "../shared/seguimientos.ts";
import { createSeguimientos } from "./seguimientos.ts";

const now = "2026-12-23T10:00:00.000Z";
const entry = (slug: string, startEpisodio = 1): Seguimiento => ({
  slug,
  title: slug,
  imageUrl: null,
  startEpisodio,
  createdAt: now,
  lastEpisodio: { number: 12, detectedAt: now },
  recentEpisodios: [11, 12],
});
const signedIn = (id = "ana", offline = false): SessionState => ({
  status: "signed-in",
  usuario: { id, name: id, email: `${id}@example.com`, photoUrl: null } satisfies Usuario,
  dispositivo: {
    id: "d",
    name: "PC",
    os: "Linux",
    linkedAt: now,
    lastSeenAt: now,
    downloadsSince: null,
  },
  offline,
});

/** Una API falsa que guarda los Seguimientos, y puede retener o fallar cada respuesta. */
function setUp(...followed: Seguimiento[]) {
  const world = {
    followed,
    requests: [] as string[],
    /** Se espera antes de responder, con la respuesta ya decidida. */
    hold: async (_request: string) => {},
    fail: null as "offline" | number | null,
    ensureSaved: async (_slug: string) => {},
    states: [] as SeguimientosState[],
    onFailure: vi.fn(),
  };
  const answer = (path: string, init?: RequestInit) => {
    const slug = path.split("/")[2] ?? "";
    const others = world.followed.filter((one) => one.slug !== slug);
    if (init?.method === "PUT") {
      const saved = entry(slug, JSON.parse(String(init.body)).startEpisodio);
      world.followed = [saved, ...others];
      return Response.json(saved);
    }
    if (init?.method === "DELETE") {
      world.followed = others;
      return new Response(null, { status: 204 });
    }
    return Response.json(world.followed);
  };
  const seguimientos = createSeguimientos({
    request: async (path, init) => {
      const name = `${init?.method ?? "GET"} ${path}`;
      world.requests.push(name);
      if (world.fail === "offline") throw new Error("Sin conexión");
      const response = world.fail ? new Response(null, { status: world.fail }) : answer(path, init);
      await world.hold(name);
      return response;
    },
    ensureSaved: (slug) => world.ensureSaved(slug),
    onFailure: world.onFailure,
    onChange: (state) => world.states.push(state),
  });
  const slugs = () => seguimientos.getState().seguimientos?.map(({ slug }) => slug);
  /** Con la sesión iniciada y la lista cargada. */
  async function open() {
    seguimientos.sessionChanged(signedIn());
    await expect.poll(slugs).toBeDefined();
  }
  return { world, seguimientos, slugs, open };
}

test("al iniciar sesión carga la lista, y avisa cuando llega", async () => {
  const { world, seguimientos } = setUp(entry("karin", 9));
  expect(seguimientos.getState()).toEqual({ seguimientos: null, failed: false });

  seguimientos.sessionChanged(signedIn());

  await expect
    .poll(() => world.states.at(-1))
    .toEqual({ seguimientos: [entry("karin", 9)], failed: false });
});

test("seguir y dejar de ver cambian la lista sin volver a pedirla", async () => {
  const { world, seguimientos, slugs, open } = setUp(entry("karin"));
  await open();

  expect(await seguimientos.follow("bleach", 12)).toBe(true);
  expect(seguimientos.getState().seguimientos).toEqual([entry("bleach", 12), entry("karin")]);
  expect(await seguimientos.unfollow("karin")).toBe(true);
  expect(slugs()).toEqual(["bleach"]);

  expect(world.requests).toEqual([
    "GET /seguimientos",
    "PUT /seguimientos/bleach",
    "DELETE /seguimientos/karin",
  ]);
});

test("antes de seguir espera a que el Anime esté en el Catálogo", async () => {
  const { world, seguimientos, slugs, open } = setUp();
  await open();
  const saving = Promise.withResolvers<void>();
  world.ensureSaved = () => saving.promise;

  const followed = seguimientos.follow("karin", 1);
  await new Promise((resolve) => setImmediate(resolve));
  expect(world.requests).toEqual(["GET /seguimientos"]);
  saving.resolve();

  expect(await followed).toBe(true);
  expect(slugs()).toEqual(["karin"]);
});

test("si no se pudo guardar, lo dice, no cambia la lista y pide comprobar la conexión", async () => {
  const { world, seguimientos, slugs, open } = setUp(entry("karin"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open();

  for (const fail of ["offline", 500] as const) {
    world.fail = fail;
    expect(await seguimientos.follow("bleach", 1)).toBe(false);
    expect(await seguimientos.unfollow("karin")).toBe(false);
  }
  world.fail = null;
  world.ensureSaved = async () => {
    throw new Error("No se pudo subir");
  };
  expect(await seguimientos.follow("bleach", 1)).toBe(false);

  expect(slugs()).toEqual(["karin"]);
  expect(world.onFailure).toHaveBeenCalledTimes(5);
});

test("sin conexión conserva lo último cargado, y al volver se pone al día", async () => {
  const { world, seguimientos, slugs, open } = setUp(entry("karin"));
  await open();
  world.fail = "offline";
  seguimientos.sessionChanged(signedIn("ana", true));
  expect(slugs()).toEqual(["karin"]);
  expect(world.requests).toHaveLength(1);

  world.fail = null;
  // Mientras tanto se cambió en otro Dispositivo.
  world.followed = [entry("bleach")];
  seguimientos.sessionChanged(signedIn());

  await expect.poll(slugs).toEqual(["bleach"]);
});

test("si la carga falla lo dice, sin borrar lo que ya había", async () => {
  const { world, seguimientos } = setUp(entry("karin"));
  world.fail = 500;
  seguimientos.sessionChanged(signedIn());
  await expect.poll(() => seguimientos.getState()).toEqual({ seguimientos: null, failed: true });

  world.fail = null;
  seguimientos.sessionChanged(signedIn());
  await expect
    .poll(() => seguimientos.getState())
    .toEqual({ seguimientos: [entry("karin")], failed: false });

  world.fail = 500;
  await seguimientos.reload();
  expect(seguimientos.getState()).toEqual({ seguimientos: [entry("karin")], failed: true });
});

test("una lista pedida antes de seguir un Anime y recibida después no lo borra", async () => {
  const { world, seguimientos, slugs, open } = setUp(entry("karin"));
  await open();
  const held = Promise.withResolvers<void>();
  world.hold = async (request) => {
    world.hold = async () => {};
    expect(request).toBe("GET /seguimientos");
    await held.promise;
  };

  const reloaded = seguimientos.reload();
  await seguimientos.follow("bleach", 1);
  held.resolve();
  await reloaded;

  expect(world.states.at(-1)?.seguimientos?.map(({ slug }) => slug)).toEqual(["bleach", "karin"]);
  await expect.poll(() => world.requests.at(-1)).toBe("GET /seguimientos");
  expect(slugs()).toEqual(["bleach", "karin"]);
});

test("al cerrar sesión o entrar otro Usuario no queda nada del anterior", async () => {
  const { world, seguimientos, slugs, open } = setUp(entry("karin"));
  await open();
  const held = Promise.withResolvers<void>();
  world.hold = () => held.promise;
  const followed = seguimientos.follow("bleach", 1);
  await expect.poll(() => world.requests.at(-1)).toContain("PUT");

  seguimientos.sessionChanged({ status: "signed-out", revocationFailed: false, loginError: null });
  expect(world.states.at(-1)).toEqual({ seguimientos: null, failed: false });
  world.hold = async () => {};
  world.followed = [];
  seguimientos.sessionChanged(signedIn("beto"));
  await expect.poll(slugs).toEqual([]);
  // La respuesta atrasada era para Ana.
  held.resolve();
  await followed;

  expect(slugs()).toEqual([]);
});

test.each(["../me", "", null])("no acepta el slug %j", async (slug) => {
  const { world, seguimientos, open } = setUp();
  await open();

  await expect(seguimientos.follow(slug as string, 1)).rejects.toThrow();
  await expect(seguimientos.unfollow(slug as string)).rejects.toThrow();
  expect(world.requests).toEqual(["GET /seguimientos"]);
});
