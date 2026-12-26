import { describe, expect, test } from "vitest";
import {
  ana,
  beto,
  fakeApi,
  fakeStorage,
  openSession,
  signedOut,
  thisDispositivo,
} from "./testing-session.ts";

describe("al desvincular este Dispositivo desde otro", () => {
  /** El primero, el segundo... que tiene aquí un Usuario. */
  const idOf = (count: number) => `0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f100${count}`;

  /** El id de cada Usuario en esta instalación, en memoria. */
  function fakeDispositivo() {
    const counts = new Map<string, number>();
    const id = (usuarioId: string) => idOf(counts.get(usuarioId) ?? 1);
    const discarded: string[] = [];
    return {
      ...thisDispositivo,
      discarded,
      current: id,
      id: async (usuarioId: string) => id(usuarioId),
      discard: (usuarioId: string, unlinked: string) => {
        if (unlinked !== id(usuarioId)) return;
        discarded.push(unlinked);
        counts.set(usuarioId, (counts.get(usuarioId) ?? 1) + 1);
      },
    };
  }

  /** Otro Dispositivo desvincula el que tiene ese id. */
  function unlink(api: ReturnType<typeof fakeApi>, id: string, token: string) {
    api.unlinked.add(id);
    api.valid.delete(token);
    api.revoked.add(token);
  }

  async function openUnlinked() {
    const api = fakeApi("t1");
    const storage = fakeStorage();
    const dispositivo = fakeDispositivo();
    const opened = openSession(storage, api, { dispositivo });
    await opened.session.start("t1");
    unlink(api, idOf(1), "t1");
    return { ...opened, api, storage, dispositivo };
  }

  test("en la siguiente petición descarta el id, vuelve al login y dice por qué", async () => {
    const { session, states, storage, dispositivo } = await openUnlinked();

    // Varias a la vez, como en cada Sincronización.
    await Promise.all([session.refresh(), session.request("/descargas"), session.request("/me")]);

    expect(states.at(-1)).toEqual({ ...signedOut, unlinked: true });
    expect(states.filter(({ status }) => status === "signed-out")).toHaveLength(1);
    expect(storage.token).toBeNull();
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("también al abrir la app, y al volver a entrar es un Dispositivo nuevo", async () => {
    const { api, storage, dispositivo } = await openUnlinked();
    const { session, settled, browser } = openSession(storage, api, { dispositivo });

    await session.getState();
    await settled().toEqual({ ...signedOut, unlinked: true });

    await session.signIn();
    await session.receiveLink(browser.accept());
    await settled().toMatchObject({ status: "signed-in", dispositivo: { id: idOf(2) } });
  });

  test("el de otro Usuario que comparte la computadora sigue siendo el mismo", async () => {
    const { session, states, api, dispositivo } = await openUnlinked();
    await session.refresh();
    expect(dispositivo.current(ana.id)).toBe(idOf(2));

    api.valid.add("t-beto");
    api.ofBeto.add("t-beto");
    await session.start("t-beto");

    expect(states.at(-1)).toMatchObject({ usuario: beto, dispositivo: { id: idOf(1) } });
  });

  test("una petición atrasada con el id anterior no saca de la sesión nueva", async () => {
    const api = fakeApi("t1");
    const dispositivo = fakeDispositivo();
    const { session, states } = openSession(fakeStorage(), api, { dispositivo });
    await session.start("t1");
    // La API ya sabe que se desvinculó, pero esta sesión es posterior.
    api.unlinked.add(idOf(1));
    const { promise, resolve } = Promise.withResolvers<void>();
    api.hold = promise;
    const late = session.request("/me");
    await expect.poll(() => api.requests).toHaveLength(3);
    api.hold = undefined;
    await session.refresh();
    expect(states.at(-1)).toMatchObject({ dispositivo: { id: idOf(2) } });

    resolve();

    expect((await late).status).toBe(200);
    expect(states.map(({ status }) => status)).not.toContain("signed-out");
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("al volver a entrar es un Dispositivo nuevo, y el aviso ya no sale", async () => {
    const { session, states, browser, api, dispositivo } = await openUnlinked();
    await session.refresh();
    api.dispositivoIds.length = 0;

    await session.signIn();
    await session.cancelSignIn();
    expect(states.at(-1)).toEqual(signedOut);
    await session.signIn();
    await session.receiveLink(browser.accept());

    expect(states.at(-1)).toMatchObject({ status: "signed-in", dispositivo: { id: idOf(2) } });
    expect(new Set(api.dispositivoIds.filter(Boolean))).toEqual(new Set([idOf(2)]));
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("si no se enteró hasta volver a entrar, entra a la primera con un id nuevo", async () => {
    const api = fakeApi("t1");
    const dispositivo = fakeDispositivo();
    const { session, states } = openSession(fakeStorage(), api, { dispositivo });
    // Cerró la sesión antes de que lo desvincularan.
    api.unlinked.add(idOf(1));

    await session.start("t1");

    expect(states.map(({ status }) => status)).toEqual(["loading", "signed-in"]);
    expect(states.at(-1)).toMatchObject({ dispositivo: { id: idOf(2) } });
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("una respuesta de antes, que llega con la sesión nueva abierta, no la cierra", async () => {
    const { session, states, browser, api, dispositivo } = await openUnlinked();
    const { promise, resolve } = Promise.withResolvers<void>();
    api.hold = promise;
    const late = session.request("/descargas");
    await expect.poll(() => api.requests.at(-1)).toContain("/descargas");
    api.hold = undefined;
    await session.refresh();
    await session.signIn();
    await session.receiveLink(browser.accept());

    resolve();
    expect((await late).status).toBe(401);

    expect(states.at(-1)).toMatchObject({ status: "signed-in" });
    expect(dispositivo.discarded).toEqual([idOf(1)]);
  });

  test("una sesión que solo caducó conserva el id", async () => {
    const api = fakeApi("t1");
    const dispositivo = fakeDispositivo();
    const { session, states } = openSession(fakeStorage(), api, { dispositivo });
    await session.start("t1");
    api.valid.clear();

    await session.refresh();

    expect(states.at(-1)).toEqual(signedOut);
    expect(dispositivo.discarded).toEqual([]);
  });
});
