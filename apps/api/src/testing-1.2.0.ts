import { contratos } from "@rice-anime/shared/contratos-1.2.0";
import { afterEach, beforeEach, expect, vi } from "vitest";
import grabadas from "./fixtures/peticiones-1.2.0.json" with { type: "json" };
import { primeraDiferencia } from "./testing-diferencia.ts";
import type { TestApi } from "./testing-fichas.ts";
import { openUpdated } from "./testing-migracion.ts";

/*
 * La app 1.2.0 contra la API de ahora: se repiten las peticiones que hacía, y las respuestas se leen con sus
 * contratos, que rechazan una lista entera si trae un Sitio que no conocen.
 */

/** La 1.2.0 tenía las migraciones de la 0000 a la 0023. */
const v120 = { migrations: 24, data: ["base-f6.sql", "base-1.2.0.sql"] };
/** La hora de la primera petición. Las demás van de segundo en segundo. */
const start = Date.parse("2026-12-23T10:00:00.000Z");
const ana = { name: "Ana", email: "ana@example.com" };
const beto = { name: "Beto", email: "beto@example.com" };

interface Grabada {
  quien: "ana pc" | "ana laptop" | "beto pc";
  peticion: { method: string; path: string; headers: Record<string, string>; body?: unknown };
  status: number;
  contrato?: string | null;
  respuesta?: unknown;
}

/** Prepara cada test del archivo que la llama: las horas son las de la grabación. */
export function prepareClock120() {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: start }));
  afterEach(() => void vi.useRealTimers());
}

/** Lo que la 1.2.0 entiende de una respuesta. Falla si la rechaza. */
function leida({ contrato }: Grabada, respuesta: unknown) {
  const schema = contratos[contrato ?? ""];
  if (!schema) throw new Error(`No está el contrato "${contrato}"`);
  const data = schema.parse(respuesta);
  // Las Fichas por revisar van al azar a propósito.
  return contrato === "revisionLock" ? sinOrden(data as { fichas: object[] | null }) : data;
}
const sinOrden = ({ fichas, ...lock }: { fichas: object[] | null }) => ({
  ...lock,
  fichas: fichas?.map((one) => JSON.stringify(one)).sort() ?? null,
});

/** La API de ahora con la base de la 1.2.0. */
export const open120 = (options?: Parameters<typeof openUpdated>[1]) => openUpdated(v120, options);

/** Repite todo lo que se grabó, en orden, y comprueba que la 1.2.0 recibe lo mismo que entonces. */
export async function repetir(api: TestApi) {
  // Cada Dispositivo tiene su sesión.
  const tokens = {
    "ana pc": (await api.seedSession(ana)).token,
    "ana laptop": (await api.seedSession(ana)).token,
    "beto pc": (await api.seedSession(beto)).token,
  };

  for (const [index, grabada] of (grabadas as Grabada[]).entries()) {
    const { quien, peticion, status, respuesta } = grabada;
    const { method, path, headers, body } = peticion;
    const name = `${index}: ${quien}, ${method} ${path}`;
    vi.setSystemTime(start + index * 1000);
    const response = await api.requestAs(tokens[quien], path, {
      ...{ method, headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });

    expect(response.status, name).toBe(status);
    if (respuesta === undefined) continue;
    const ahora = leida(grabada, await response.json());
    expect(primeraDiferencia(ahora, leida(grabada, respuesta)), name).toBeNull();
  }
  expect(api.errors).toEqual([]);
}
