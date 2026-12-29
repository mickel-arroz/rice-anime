import type {
  Dispositivo,
  DispositivoVinculado,
  RevisionLock,
  SolicitudKind,
} from "@rice-anime/shared";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { descarga, dispositivo, session } from "./db/schema.ts";
import { createTestApi } from "./testing.ts";

const pcId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001";
const laptopId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002";
const newId = "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0003";
const unlinkedBody = { reason: "Dispositivo desvinculado" };
/** Una sesión de antes de asociarlas. Si se creara en el mismo milisegundo en que se desvincula, no lo sería. */
const anterior = { dispositivoId: null, createdAt: new Date(Date.now() - 60_000) };

type TestApi = Awaited<ReturnType<typeof createTestApi>>;

/** Una computadora que entra con una sesión nueva. Todavía no se registra. */
async function logIn(api: TestApi, id: string, email = "ana@example.com") {
  const { token } = await api.seedSession({ email });
  const send = (method: string, path: string, body?: unknown, from = id) =>
    api.requestAs(token, path, {
      method,
      headers: { "x-dispositivo-id": from },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  return {
    token,
    send,
    register: (from = id) => send("PUT", "/dispositivo", { name: "PC", os: "Linux" }, from),
    unlink: (other: string) => send("DELETE", `/dispositivos/${other}`),
    /** Los ids que ve en su lista. */
    list: async () =>
      ((await (await send("GET", "/dispositivos")).json()) as DispositivoVinculado[]).map(
        (one) => one.id,
      ),
  };
}

async function open(api: TestApi, id: string, email?: string) {
  const computer = await logIn(api, id, email);
  expect((await computer.register()).status).toBe(200);
  return computer;
}

/** Le responde que se desvinculó, y no que la sesión caducó. */
async function expectUnlinked(response: Response) {
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual(unlinkedBody);
}

test("desvincular cierra todas las sesiones de ese Dispositivo y ninguna otra", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  const laptop = await open(api, laptopId);
  const laptopBefore = await open(api, laptopId);
  const elsewhere = await open(api, laptopId, "beto@example.com");

  expect((await pc.unlink(laptopId)).status).toBe(204);

  await expectUnlinked(await laptop.send("GET", "/me"));
  await expectUnlinked(await laptopBefore.send("GET", "/descargas"));
  // Con el token basta, aunque la petición no diga de qué Dispositivo es.
  await expectUnlinked(await api.requestAs(laptop.token, "/me"));
  expect((await pc.send("GET", "/me")).status).toBe(200);
  expect((await elsewhere.send("GET", "/me")).status).toBe(200);
  expect(await pc.list()).toEqual([pcId]);
  // Las sesiones ya no existen.
  expect(await api.db.select().from(session)).toHaveLength(2);
});

test("una sesión caducada, o cerrada, no dice que se desvinculó", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  const laptop = await open(api, laptopId);
  await laptop.send("DELETE", "/session");
  await pc.unlink(laptopId);

  const response = await laptop.send("GET", "/me");

  expect(response.status).toBe(401);
  expect(await response.text()).not.toContain("desvinculado");
});

test("no se puede desvincular el actual, ni diciendo ser otro", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);

  expect((await pc.unlink(pcId)).status).toBe(409);
  expect((await pc.send("DELETE", `/dispositivos/${pcId}`, undefined, laptopId)).status).toBe(409);

  expect(await pc.list()).toEqual([pcId]);
});

test("no puedo desvincular el de otro Usuario, aunque comparta id con uno mío", async () => {
  const api = await createTestApi();
  const ana = await open(api, pcId);
  await open(api, laptopId);
  const beto = await open(api, newId, "beto@example.com");

  expect((await beto.unlink(laptopId)).status).toBe(404);
  expect(await ana.list()).toHaveLength(2);

  // Beto también entró en esa computadora: tiene su propio Dispositivo, con el mismo id.
  const betoLaptop = await open(api, laptopId, "beto@example.com");
  expect((await beto.unlink(laptopId)).status).toBe(204);
  await expectUnlinked(await betoLaptop.send("GET", "/me"));
  expect(await ana.list()).toHaveLength(2);
});

test("pide sesión y un id válido, y repetirlo no cambia nada", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  await open(api, laptopId);

  expect((await api.app.request(`/dispositivos/${laptopId}`, { method: "DELETE" })).status).toBe(
    401,
  );
  expect((await pc.unlink("no-es-un-id")).status).toBe(400);
  expect((await pc.unlink(newId)).status).toBe(404);

  const unlinkedAt = async () =>
    (await api.db.select().from(dispositivo).where(eq(dispositivo.id, laptopId)))[0]?.unlinkedAt;
  expect((await pc.unlink(laptopId)).status).toBe(204);
  const first = await unlinkedAt();
  expect(first).toBeInstanceOf(Date);
  expect((await pc.unlink(laptopId)).status).toBe(204);
  expect(await unlinkedAt()).toEqual(first);
});

test("el historial se conserva, y al volver a entrar es un Dispositivo nuevo sin lo atrasado", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  const laptop = await open(api, laptopId);
  await laptop.send("PUT", "/dispositivo/descarga", { enabled: true });
  await laptop.send("PUT", "/fichas/jkanime/karin", {
    title: "Karin",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [{ number: 1 }, { number: 2 }],
  });
  await laptop.send("PUT", "/seguimientos/jkanime/karin", { startEpisodio: 1 });
  const report = {
    sitio: "jkanime",
    slug: "karin",
    number: 1,
    result: "completed",
    reason: null,
    videoServer: null,
    attempts: 1,
    sizeBytes: 1,
    startedAt: new Date().toISOString(),
  };
  expect((await laptop.send("POST", "/descargas", report)).status).toBe(204);

  const enDispositivos = async () =>
    (await pc.send("GET", "/descargas/jkanime/karin/dispositivos")).json();
  expect(await enDispositivos()).toMatchObject([{ dispositivoId: laptopId }]);

  await pc.unlink(laptopId);

  // Dónde está cada Episodio ya no lo cuenta.
  expect(await enDispositivos()).toEqual([]);
  await expectUnlinked(await laptop.send("GET", "/descargas"));
  await expectUnlinked(await laptop.send("POST", "/descargas", { ...report, number: 2 }));
  await expectUnlinked(await laptop.send("POST", "/descargas/terminadas", [report]));
  const kind: SolicitudKind = "redownload";
  await expectUnlinked(
    await laptop.send("POST", "/descargas/solicitudes", {
      sitio: "jkanime",
      slug: "karin",
      number: 1,
      kind,
    }),
  );
  await expectUnlinked(
    await laptop.send("POST", "/descargas/solicitudes/faltan", { sitio: "jkanime", slug: "karin" }),
  );
  expect(await api.db.select().from(descarga)).toMatchObject([
    { dispositivoId: laptopId, number: 1 },
  ]);

  const again = await open(api, newId);
  expect(await (await again.register()).json()).toMatchObject({ downloadsSince: null });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await again.send("PUT", "/dispositivo/descarga", { enabled: true });
  expect(await (await again.send("GET", "/descargas")).json()).toEqual([]);
  expect(await pc.list()).toEqual([pcId, newId]);
});

test("el id de uno desvinculado no se puede volver a usar, y esa misma sesión sí entra con otro", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  await open(api, laptopId);
  await pc.unlink(laptopId);

  // Vuelve a iniciar sesión, pero todavía no sabe que se desvinculó.
  const again = await logIn(api, laptopId);
  await expectUnlinked(await again.send("GET", "/me"));
  await expectUnlinked(await again.register());
  await expectUnlinked(await again.send("PUT", "/dispositivo/descarga", { enabled: true }));
  expect(await pc.list()).toEqual([pcId]);

  const response = await again.register(newId);
  expect(response.status).toBe(200);
  expect(((await response.json()) as Dispositivo).id).toBe(newId);
  // Y ya no puede volver al anterior.
  await expectUnlinked(await again.register());
  expect(await pc.list()).toEqual([pcId, newId]);
});

test("una petición atrasada con el id anterior no cierra la sesión, que ya es de otro Dispositivo", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  await open(api, laptopId);
  await pc.unlink(laptopId);
  const again = await logIn(api, laptopId);
  await again.register(newId);

  // Salió antes de saber que se desvinculó, y llega después de registrarse con el nuevo.
  await expectUnlinked(await again.send("GET", "/me"));

  expect((await again.send("GET", "/me", undefined, newId)).status).toBe(200);
  // Si después desvinculan el nuevo, sí se cierra.
  expect((await pc.unlink(newId)).status).toBe(204);
  await expectUnlinked(await again.send("GET", "/me", undefined, newId));
});

test("tampoco se renombra uno desvinculado", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  await open(api, laptopId);
  await pc.unlink(laptopId);

  const response = await pc.send("PATCH", `/dispositivos/${laptopId}`, { name: "Laptop" });

  expect(response.status).toBe(404);
});

test("una sesión anterior a asociarlas se cierra en la siguiente petición de ese Dispositivo", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  const laptop = await open(api, laptopId);
  // Como quedaron todas al aplicar la migración.
  await api.db.update(session).set(anterior);

  expect((await pc.unlink(laptopId)).status).toBe(204);
  await expectUnlinked(await laptop.send("GET", "/me"));

  // Revocada de verdad: tampoco sirve con otro id.
  await expectUnlinked(await laptop.register(newId));
  expect(await pc.list()).toEqual([pcId]);
});

test("una sesión anterior queda asociada cuando su Dispositivo se registra otra vez", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  const laptop = await open(api, laptopId);
  await api.db.update(session).set(anterior);

  await laptop.register();
  await pc.unlink(laptopId);

  await expectUnlinked(await api.requestAs(laptop.token, "/me"));
});

test("registrarse mientras se desvincula nunca lo deja vinculado ni con una sesión abierta", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);

  for (let turn = 0; turn < 10; turn++) {
    const id = `0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f10${turn}0`;
    const laptop = await open(api, id);
    // La peor: sin asociar todavía.
    await api.db.update(session).set(anterior).where(eq(session.token, laptop.token));

    const [, unlinked] = await Promise.all([
      laptop.register(),
      pc.unlink(id),
      laptop.register(),
      laptop.send("GET", "/me"),
    ]);

    expect(unlinked.status).toBe(204);
    expect(await pc.list()).toEqual([pcId]);
    await expectUnlinked(await laptop.register());
    await expectUnlinked(await api.requestAs(laptop.token, "/me"));
  }
  expect(api.errors).toEqual([]);
});

test("si estaba haciendo la Revisión, suelta el candado para que la haga otro", async () => {
  const api = await createTestApi();
  const pc = await open(api, pcId);
  const laptop = await open(api, laptopId);
  const lock = async () =>
    ((await (await pc.send("POST", "/revision/lock")).json()) as RevisionLock).status.running;
  await laptop.send("POST", "/revision/lock");
  expect(await lock()).toBe("elsewhere");

  await pc.unlink(laptopId);

  expect(await lock()).toBe("here");
});
