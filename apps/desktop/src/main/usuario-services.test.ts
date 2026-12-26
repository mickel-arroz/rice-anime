import { expect, test, vi } from "vitest";
import type { SessionState } from "../shared/ipc.ts";
import { signedIn, signedOut } from "./testing.ts";
import { createPerUsuario } from "./usuario-services.ts";

/** Servicios que solo anotan lo que les pasa, y una sesión que anota lo que sale hacia la API. */
function setUp() {
  const log: string[] = [];
  const sent: string[] = [];
  let created = 0;
  const perUsuario = createPerUsuario({
    request: async (path) => {
      sent.push(path);
      return new Response();
    },
    create: (request) => {
      const name = `servicio ${++created}`;
      log.push(`${name}: creado`);
      return {
        name,
        request,
        sessionChecked: ({ offline }) => log.push(`${name}: ${offline ? "sin conexión" : "bien"}`),
        dispose: () => log.push(`${name}: desechado`),
      };
    },
  });
  return { perUsuario, log, sent };
}

test("crea los servicios al entrar un Usuario, y les cuenta cada comprobación", () => {
  const { perUsuario, log } = setUp();
  perUsuario.sessionChanged({ status: "loading" });
  expect(perUsuario.current()).toBeNull();

  perUsuario.sessionChanged(signedIn());
  perUsuario.sessionChanged(signedIn({ offline: true }));

  expect(perUsuario.current()?.name).toBe("servicio 1");
  expect(log).toEqual(["servicio 1: creado", "servicio 1: bien", "servicio 1: sin conexión"]);
});

test.each<[string, SessionState]>([
  ["se cierra", signedOut],
  ["se vuelve a cargar", { status: "loading" }],
])("los desecha una sola vez cuando la sesión %s", (_case, state) => {
  const { perUsuario, log } = setUp();
  perUsuario.sessionChanged(signedIn());

  perUsuario.sessionChanged(state);
  perUsuario.sessionChanged(state);

  expect(perUsuario.current()).toBeNull();
  expect(log.slice(2)).toEqual(["servicio 1: desechado"]);
});

test("al entrar otro Usuario desecha los del anterior antes de crear los suyos", () => {
  const { perUsuario, log } = setUp();
  perUsuario.sessionChanged(signedIn({ id: "ana" }));
  perUsuario.sessionChanged(signedIn({ id: "beto" }));

  expect(log.slice(2)).toEqual(["servicio 1: desechado", "servicio 2: creado", "servicio 2: bien"]);
});

test("una petición de un servicio desechado no sale con la sesión de otro Usuario", async () => {
  const { perUsuario, sent } = setUp();
  perUsuario.sessionChanged(signedIn({ id: "ana" }));
  const deAna = perUsuario.current();
  await deAna?.request("/de-ana");

  perUsuario.sessionChanged(signedOut);
  await expect(deAna?.request("/tarde")).rejects.toThrow();
  perUsuario.sessionChanged(signedIn({ id: "beto" }));
  await expect(deAna?.request("/tarde")).rejects.toThrow();
  await perUsuario.current()?.request("/de-beto");

  expect(sent).toEqual(["/de-ana", "/de-beto"]);
});

test("al desecharlos, los demás ya no los encuentran", () => {
  const found = vi.fn();
  const perUsuario = createPerUsuario({
    request: async () => new Response(),
    create: () => ({ sessionChecked: () => {}, dispose: () => found(perUsuario.current()) }),
  });
  perUsuario.sessionChanged(signedIn());

  perUsuario.sessionChanged(signedOut);

  expect(found).toHaveBeenCalledExactlyOnceWith(null);
});
