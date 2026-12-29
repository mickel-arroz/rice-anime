import type { UltimoAgregado } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createUltimosAgregados } from "./ultimos-agregados.ts";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

const ultimo = (slug: string, number: number): UltimoAgregado => ({
  sitio: "jkanime",
  slug,
  number,
  title: slug,
  imageUrl: null,
});

function setUp() {
  const api = {
    ultimos: [ultimo("toriko", 9), ultimo("karin", 6.5)],
    respond: async () => Response.json(api.ultimos),
    requests: [] as string[],
  };
  const onChange = vi.fn();
  const ultimos = createUltimosAgregados({
    request: async (path, init) => {
      api.requests.push(`${init?.method ?? "GET"} ${path}`);
      return api.respond();
    },
    onChange,
  });
  return { api, ultimos, onChange };
}

test("al entrar carga la lista de la API, en su orden", async () => {
  const { api, ultimos, onChange } = setUp();
  expect(ultimos.getState()).toEqual({ ultimos: null, failed: false });

  ultimos.sessionChecked({ offline: false });
  await vi.waitFor(() => expect(onChange).toHaveBeenCalled());

  const loaded = { ultimos: [ultimo("toriko", 9), ultimo("karin", 6.5)], failed: false };
  expect(ultimos.getState()).toEqual(loaded);
  expect(onChange).toHaveBeenLastCalledWith(loaded);
  expect(api.requests).toEqual(["GET /ultimos-agregados"]);
});

test("al terminar una Revisión se vuelve a cargar", async () => {
  const { api, ultimos } = setUp();
  ultimos.sessionChecked({ offline: false });
  await ultimos.reload();

  api.ultimos = [ultimo("karin", 7)];
  await ultimos.reload();

  expect(ultimos.getState().ultimos).toEqual([ultimo("karin", 7)]);
});

test.each([
  ["no responde", () => Promise.reject(new Error("Sin conexión"))],
  ["responde con un error", async () => new Response(null, { status: 500 })],
  ["responde otra cosa", async () => Response.json({ otra: "cosa" })],
])("si la API %s, conserva lo último cargado y se puede reintentar", async (_case, respond) => {
  const { api, ultimos } = setUp();
  const works = api.respond;
  api.respond = respond;
  ultimos.sessionChecked({ offline: false });
  await ultimos.reload();
  expect(ultimos.getState()).toEqual({ ultimos: null, failed: true });

  api.respond = works;
  await ultimos.reload();
  expect(ultimos.getState()).toMatchObject({ ultimos: [{}, {}], failed: false });

  api.respond = respond;
  await ultimos.reload();
  expect(ultimos.getState()).toMatchObject({ ultimos: [{}, {}], failed: true });
});

test("comprobar la sesión no la pide otra vez, salvo que no se hubiera podido cargar", async () => {
  const { api, ultimos } = setUp();
  const works = api.respond;
  api.respond = async () => new Response(null, { status: 500 });
  ultimos.sessionChecked({ offline: false });
  await vi.waitFor(() => expect(ultimos.getState().failed).toBe(true));

  api.respond = works;
  ultimos.sessionChecked({ offline: false });
  await vi.waitFor(() => expect(ultimos.getState().ultimos).toHaveLength(2));
  expect(api.requests).toHaveLength(2);

  ultimos.sessionChecked({ offline: false });
  ultimos.sessionChecked({ offline: false });
  expect(api.requests).toHaveLength(2);
});

test("sin conexión no pregunta, y desechada no conserva ni carga nada", async () => {
  const { api, ultimos } = setUp();
  ultimos.sessionChecked({ offline: false });
  await ultimos.reload();
  const asked = api.requests.length;

  ultimos.sessionChecked({ offline: true });
  expect(ultimos.getState().ultimos).toHaveLength(2);
  expect(api.requests).toHaveLength(asked);

  ultimos.dispose();
  await ultimos.reload();
  expect(ultimos.getState()).toEqual({ ultimos: null, failed: false });
  expect(api.requests).toHaveLength(asked);
});

test("una respuesta que llega tarde no pisa a otra más nueva, ni aparece después de desecharla", async () => {
  const { api, ultimos } = setUp();
  const { promise, resolve } = Promise.withResolvers<Response>();
  const works = api.respond;
  api.respond = () => promise;
  ultimos.sessionChecked({ offline: false });
  const late = ultimos.reload();
  api.respond = works;
  const newer = ultimos.reload();

  resolve(Response.json([ultimo("vieja", 1)]));
  await Promise.all([late, newer]);
  expect(api.requests).toHaveLength(2);
  expect(ultimos.getState().ultimos).toHaveLength(2);

  const last = ultimos.reload();
  ultimos.dispose();
  await last;
  expect(ultimos.getState().ultimos).toBeNull();
});
