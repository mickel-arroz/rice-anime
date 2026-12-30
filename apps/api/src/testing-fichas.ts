import { randomUUID } from "node:crypto";
import {
  type AnimeEnCola,
  type DescargaResult,
  type FichaPorEmparejar,
  type FichasDeAnime,
  type Seguimiento,
  type SitioId,
  type SolicitudKind,
  sitiosConocidosHeader,
} from "@rice-anime/shared";
import { expect, vi } from "vitest";
import type { createTestApi } from "./testing.ts";

const hour = 60 * 60_000;

/** Pasa un rato: lo que venga después es posterior. */
export const wait = (ms = hour) => vi.setSystemTime(Date.now() + ms);

/** Los números del 1 al último. */
export const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);

export type TestApi = Awaited<ReturnType<typeof createTestApi>>;

/**
 * Un Dispositivo que descarga, de un Usuario distinto si no se dice cuál. Una Ficha es "jkanime/karin". `conoce`: qué
 * Sitios dice su app que conoce; sin ello, lo mismo que las demás de esa API.
 */
export async function open(
  api: TestApi,
  email = `${randomUUID()}@example.com`,
  { conoce }: { conoce?: string } = {},
) {
  const { token } = await api.seedSession({ email });
  const id = randomUUID();
  const send = (method: string, path: string, body?: unknown) =>
    api.requestAs(token, path, {
      method,
      headers: { "x-dispositivo-id": id, ...(conoce && { [sitiosConocidosHeader]: conoce }) },
      body: JSON.stringify(body),
    });
  const ok = async (method: string, path: string, body?: unknown) => {
    const response = await send(method, path, body);
    expect(response.ok).toBe(true);
    return response;
  };
  const read = async <T>(path: string) => (await (await ok("GET", path)).json()) as T;
  const refOf = (ficha: string) => {
    const [sitio, slug] = ficha.split("/") as [SitioId, string];
    return { sitio, slug };
  };
  await ok("PUT", "/dispositivo", { name: "PC", os: "Windows 11" });
  await ok("PUT", "/dispositivo/descarga", { enabled: true });
  wait();
  return {
    id,
    email,
    token,
    send,
    read,
    /** Alguien leyó esa Ficha entera en su Sitio y la subió al Catálogo. */
    publish: (ficha: string, numbers: number[], title = "Karin") =>
      ok("PUT", `/fichas/${ficha}`, {
        ...{ title, imageUrl: null, description: null, tipo: null, estado: null },
        episodios: numbers.map((number) => ({ number })),
        listed: { count: numbers.length, last: numbers.at(-1) ?? null },
      }),
    follow: (ficha: string, startEpisodio = 1) =>
      ok("PUT", `/seguimientos/${ficha}`, { startEpisodio }),
    unfollow: (ficha: string) => ok("DELETE", `/seguimientos/${ficha}`),
    seguimientos: () => read<Seguimiento[]>("/seguimientos"),
    /** Al buscar esa Ficha en el otro Sitio salió un solo candidato. Devuelve cómo quedó. */
    pair: async (ficha: string, candidate: string) => {
      const { sitio, slug } = refOf(candidate);
      const path = `/emparejamientos/${ficha}/${sitio}`;
      const response = await ok("PUT", path, { found: "one", slug });
      return ((await response.json()) as { result: string }).result;
    },
    /** Al buscarla en AnimeAV1 no estaba, o no quedó claro cuál es. */
    search: (ficha: string, found: "none" | "unclear") =>
      ok("PUT", `/emparejamientos/${ficha}/animeav1`, { found }),
    /** Lo que falta buscar en un Sitio. */
    faltan: async (sitio: SitioId = "animeav1") =>
      (await read<FichaPorEmparejar[]>(`/emparejamientos/faltan/${sitio}`)).map(
        ({ sitio, slug }) => `${sitio}/${slug}`,
      ),
    /**
     * El Usuario dice cuál es su Ficha en un Sitio, o que no hay ninguna si es solo el Sitio. Devuelve el
     * estado de la respuesta.
     */
    choose: async (ficha: string, chosen: string, startEpisodio?: number) => {
      const [sitio, slug = null] = chosen.split("/");
      const path = `/fichas/${ficha}/anime/${sitio}`;
      return (await send("PUT", path, { slug, startEpisodio })).status;
    },
    /** Qué hay de su Anime en cada Sitio. */
    fichas: async (ficha: string) => (await read<FichasDeAnime>(`/fichas/${ficha}/anime`)).sitios,
    /** La cola en corto: "jkanime/karin 1, 2". */
    cola: async () =>
      (await read<AnimeEnCola[]>("/descargas")).map(
        ({ sitio, slug, episodios }) =>
          `${sitio}/${slug} ${episodios.map(({ number }) => number).join(", ")}`,
      ),
    /** Termina una Descarga de ese Episodio, sacada de esa Ficha. */
    finish: (ficha: string, number: number, result: DescargaResult) =>
      ok("POST", "/descargas", {
        ...{ ...refOf(ficha), number, result, reason: null, videoServer: null },
        ...{ attempts: 1, sizeBytes: null, startedAt: new Date().toISOString() },
      }),
    /** Lo pide a mano. Devuelve el estado de la respuesta. */
    ask: async (ficha: string, number: number, kind: SolicitudKind) =>
      (await send("POST", "/descargas/solicitudes", { ...refOf(ficha), number, kind })).status,
    /** Pide lo que falta de ese Anime. */
    askFaltan: (ficha: string) => ok("POST", "/descargas/solicitudes/faltan", refOf(ficha)),
    /** Pide esos Episodios sueltos. Devuelve el estado de la respuesta. */
    askSueltos: async (ficha: string, numbers: number[]) =>
      (await send("POST", "/descargas/solicitudes/sueltos", { ...refOf(ficha), numbers })).status,
  };
}

export type Pc = Awaited<ReturnType<typeof open>>;

/** Lo que ve un Usuario de un Anime: sus Fichas. */
export const fichasSeguidas = async (pc: Pc) =>
  (await pc.seguimientos()).map(({ fichas }) =>
    fichas.map(({ sitio, slug }) => `${sitio}/${slug}`),
  );
