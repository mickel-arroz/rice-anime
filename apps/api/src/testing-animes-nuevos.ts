import type { Alta, AnimeNuevo, FichaPorRevisar, RevisionLock } from "@rice-anime/shared";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { open as openPc, type TestApi, wait } from "./testing-fichas.ts";

export const minute = 60_000;
export const hour = 60 * minute;
export const day = 24 * hour;

/** Prepara cada test del archivo que la llama. */
export function prepareClock() {
  beforeEach(
    () => void vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T10:00Z") }),
  );
  afterEach(() => void vi.useRealTimers());
}

/** La hora de hace ese tiempo. */
export const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

/** Un Anime de la lista de recién añadidos de AnimeAV1, que se añadió hace un día. */
export const alta = (slug: string, changes: Partial<Alta> = {}): Alta => ({
  ...{ sitio: "animeav1", slug, title: slug.toUpperCase(), addedAt: ago(day) },
  imageUrl: `https://cdn.animeav1.com/covers/${slug}.jpg`,
  tipo: "series",
  ...changes,
});

/** Pasa lo que tiene que pasar entre dos Revisiones que pide el Usuario. */
export const waitToRevise = () => wait(15 * minute);

/** Un Dispositivo, con lo que hace una Revisión. */
export async function open(api: TestApi, ...deQuien: [email?: string, app?: { conoce?: string }]) {
  const pc = await openPc(api, ...deQuien);
  const upload = async (nuevos: unknown, ultimos: unknown = [ultimo("toriko", 9)]) =>
    (await pc.send("PUT", "/revision/inicio", { ultimos, nuevos })).status;
  /** La Revisión lee esa Ficha entera. */
  const read = (
    slug: string,
    numbers: number[],
    { imageUrl = null, tipo }: Partial<Pick<Alta, "imageUrl" | "tipo">> = {},
  ) =>
    pc.send("PUT", `/revision/fichas/animeav1/${slug}`, {
      ...{
        title: slug.toUpperCase(),
        imageUrl,
        description: null,
        tipo: tipo ?? null,
        estado: null,
      },
      episodios: numbers.map((number) => ({ number })),
      listed: { count: numbers.length, last: numbers.at(-1) ?? null },
    });
  return {
    ...pc,
    upload,
    readFicha: read,
    take: async () => {
      const { fichas } = (await (
        await pc.send("POST", "/revision/lock/manual")
      ).json()) as RevisionLock;
      expect(fichas).not.toBeNull();
    },
    end: async (result: "completed" | "cancelled" = "completed") =>
      expect((await pc.send("POST", "/revision/end", { result })).status).toBe(200),
    /** Una Revisión entera que ve esos Animes recién añadidos, cada uno con sus Episodios y su tipo. */
    async revise(nuevos: Alta[], episodios: number[] = [1]) {
      await pc.send("POST", "/revision/lock/manual");
      expect(await upload(nuevos)).toBe(204);
      for (const { slug, tipo } of nuevos)
        expect((await read(slug, episodios, { tipo })).status).toBe(204);
      await pc.send("POST", "/revision/end", { result: "completed" });
    },
    nuevos: () => pc.read<AnimeNuevo[]>("/animes-nuevos"),
    slugs: async () => (await pc.read<AnimeNuevo[]>("/animes-nuevos")).map(({ slug }) => slug),
    /** Las Fichas que falta leer, por su slug. */
    porLeer: async () =>
      (await pc.read<FichaPorRevisar[]>("/revision/animes-nuevos")).map(({ slug }) => slug),
  };
}

/** Un Dispositivo de otro Usuario, cuando ya pasó ese tiempo: en varios días la sesión del primero caduca. */
export async function openAfter(api: TestApi, ms: number) {
  // Abrirlo ya tarda una hora.
  wait(ms - hour);
  return open(api);
}

export const ultimo = (slug: string, number: number, changes: object = {}) => ({
  ...{ sitio: "animeav1", slug, number, title: slug.toUpperCase(), imageUrl: null },
  ...changes,
});
