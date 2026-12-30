import {
  type AnimeEnCola,
  animeav1,
  type FichasDeAnime,
  jkanime,
  type RevisionLock,
  type RevisionStatus,
  sitiosConocidosValue,
  type UltimoAgregado,
} from "@rice-anime/shared";
import { describe, expect, test } from "vitest";
import { createTestApi } from "./testing.ts";
import { hour, minute, open, prepareClock, ultimo } from "./testing-animes-nuevos.ts";
import { upTo, wait } from "./testing-fichas.ts";

/*
 * Al apagar un Sitio, el siguiente puede ir por detrás, o no tener todavía nada leído. Lo que se sabía sigue a la vista
 * mientras tanto, y se lee pronto.
 */

prepareClock();

const numbersOf = (all: { number: number }[] | undefined) => all?.map(({ number }) => number);

/** De Karin, AnimeAV1 llega al 8 y jkanime al 5. Se apaga AnimeAV1. */
async function apagarElPrimero() {
  const api = await createTestApi({ activos: [animeav1, jkanime] });
  const pc = await open(api);
  await pc.publish("animeav1/karin", upTo(8));
  await pc.publish("jkanime/karin", upTo(5));
  expect(await pc.choose("animeav1/karin", "jkanime/karin")).toBe(200);
  await pc.follow("animeav1/karin");
  await pc.finish("animeav1/karin", 7, "completed");
  const antes = await pc.seguimientos();
  api.deploy([jkanime]);
  return { api, pc, antes };
}
const detalleDe = (pc: Awaited<ReturnType<typeof open>>) =>
  pc.read<FichasDeAnime>("/fichas/jkanime/karin/anime");

describe("si el Sitio siguiente va por detrás", () => {
  test("el último Episodio de un Seguimiento no retrocede", async () => {
    const { pc, antes } = await apagarElPrimero();
    const [seguimiento] = await pc.seguimientos();
    expect(seguimiento?.lastEpisodio).toEqual(antes[0]?.lastEpisodio);
    expect(seguimiento?.lastEpisodio?.number).toBe(8);
    expect(seguimiento).toMatchObject({
      ...{ sitio: "jkanime", fichas: [{ sitio: "jkanime", slug: "karin" }] },
      recentEpisodios: antes[0]?.recentEpisodios,
    });
  });

  test("el Detalle conserva todos sus Episodios, y dice cuáles no se pueden pedir ahora", async () => {
    const { api, pc } = await apagarElPrimero();
    const detalle = await detalleDe(pc);
    expect(numbersOf(detalle.episodios)).toEqual(upTo(8));
    expect(detalle.noDisponibles).toEqual([6, 7, 8]);
    expect(detalle.sitios).toMatchObject([
      { sitio: "jkanime", ficha: { episodios: { first: 1, last: 5 } } },
    ]);

    await pc.publish("jkanime/karin", upTo(8));
    expect((await detalleDe(pc)).noDisponibles).toBeUndefined();
    api.deploy([animeav1, jkanime]);
    expect((await detalleDe(pc)).noDisponibles).toBeUndefined();
  });

  test("no se acepta pedir uno que no va a entrar en la cola, y sí cuando la Ficha que queda lo tenga", async () => {
    const { api, pc } = await apagarElPrimero();
    expect(await pc.cola()).toEqual(["jkanime/karin 1, 2, 3, 4, 5"]);
    const antes = await api.rows();
    expect(await pc.ask("jkanime/karin", 8, "download")).toBe(409);
    expect(await pc.ask("animeav1/karin", 7, "redownload")).toBe(409);
    expect(await api.rows()).toEqual(antes);
    expect(await pc.ask("animeav1/karin", 5, "download")).toBe(204);

    // Los que faltaban vuelven solos.
    await pc.publish("jkanime/karin", upTo(8));
    expect(await pc.cola()).toEqual(["jkanime/karin 1, 2, 3, 4, 5, 6, 8"]);
    wait();
    expect(await pc.ask("animeav1/karin", 7, "redownload")).toBe(204);
    expect(await pc.cola()).toEqual(["jkanime/karin 1, 2, 3, 4, 5, 6, 7, 8"]);
  });

  test("lo que solo tiene un Sitio que la app no conoce sigue sin decirse", async () => {
    const { api, pc: otra } = await apagarElPrimero();
    const pc = await open(api, otra.email, { conoce: "jkanime" });
    expect((await pc.seguimientos())[0]?.lastEpisodio?.number).toBe(5);
    const detalle = await detalleDe(pc);
    expect(numbersOf(detalle.episodios)).toEqual(upTo(5));
    expect(detalle.noDisponibles).toBeUndefined();
    expect(await pc.ask("jkanime/karin", 8, "download")).toBe(409);
    expect(api.errors).toEqual([]);
  });
});

test("si se apagan todos los de un Anime, lo que se pide a mano se acepta: espera en la cola", async () => {
  const { api, pc } = await apagarElPrimero();
  await pc.publish("animeav1/lain", [1, 2], "Lain");
  api.deploy([jkanime]);
  expect(await pc.ask("animeav1/lain", 2, "download")).toBe(204);
  const cola = await pc.read<AnimeEnCola[]>("/descargas");
  expect(numbersOf(cola.find(({ slug }) => slug === "lain")?.episodios)).toEqual([2]);
});

describe("los Últimos agregados y las Revisiones", () => {
  type Pc = Awaited<ReturnType<typeof open>>;
  /** Una app de ahora y una 1.2.0, que no dice qué Sitios conoce, justo después de una Revisión. */
  async function setUp() {
    const api = await createTestApi({ activos: [animeav1, jkanime], conoce: null });
    const nueva = await open(api, undefined, { conoce: sitiosConocidosValue });
    const anterior = await open(api);
    expect(await revisar(nueva, "animeav1")).toBe(true);
    return { api, nueva, anterior };
  }
  const tomar = async (pc: Pc, manual = false) =>
    (await (
      await pc.send("POST", `/revision/lock${manual ? "/manual" : ""}`)
    ).json()) as RevisionLock;
  /** Hace una Revisión si le toca, y devuelve si le tocaba. */
  async function revisar(pc: Pc, sitio: "animeav1" | "jkanime", slug = "karin", manual = false) {
    if ((await tomar(pc, manual)).fichas === null) return false;
    expect(await pc.upload([], [ultimo(slug, 1, { sitio })])).toBe(204);
    await pc.end();
    return true;
  }
  const lista = async (pc: Pc) =>
    (await pc.read<UltimoAgregado[]>("/ultimos-agregados")).map(
      (one) => `${one.sitio}/${one.slug}`,
    );
  const estado = (pc: Pc) => pc.read<RevisionStatus>("/revision");

  test("al apagar el Sitio de la lista, la siguiente Revisión no espera 4 horas", async () => {
    const { api, nueva } = await setUp();
    wait(20 * minute);
    expect((await tomar(nueva)).fichas).toBeNull();
    api.deploy([jkanime]);
    expect(await lista(nueva)).toEqual([]);
    const { nextAt, manualAt, now } = await estado(nueva);
    expect(nextAt).toBe(manualAt);
    expect(Date.parse(nextAt as string)).toBeLessThan(Date.parse(now));

    expect(await revisar(nueva, "jkanime")).toBe(true);
    expect(await lista(nueva)).toEqual(["jkanime/karin"]);
    wait(3 * hour);
    expect(await revisar(nueva, "jkanime")).toBe(false);
  });

  test("si una app anterior la completa con el que se apagó, las nuevas no se quedan con la lista vieja", async () => {
    const { api, nueva, anterior } = await setUp();
    api.deploy([jkanime]);
    wait(4 * hour);
    expect(await revisar(nueva, "jkanime")).toBe(true);
    wait(4 * hour);
    expect(await revisar(anterior, "animeav1", "lain")).toBe(true);
    expect(await lista(nueva)).toEqual(["jkanime/karin"]);

    // No enseguida: como mucho, una cada 15 minutos aunque algo fuera mal.
    expect(await revisar(nueva, "jkanime", "trigun")).toBe(false);
    wait(15 * minute);
    expect(await revisar(nueva, "jkanime", "trigun")).toBe(true);
    expect(await lista(nueva)).toEqual(["jkanime/trigun"]);
  });

  test("mientras la hace, no se dice que la lista sea de ninguna hora", async () => {
    const { api, nueva, anterior } = await setUp();
    api.deploy([jkanime]);
    wait(4 * hour);
    await tomar(anterior);
    expect(await anterior.upload([], [ultimo("lain", 1, { sitio: "animeav1" })])).toBe(204);
    expect(await estado(nueva)).toMatchObject({ running: "elsewhere", ultimosAt: null });
  });

  test("entre las dos no se hacen Revisiones sin fin: dos cada 4 horas, y una si solo hay de una clase", async () => {
    const { api, nueva, anterior } = await setUp();
    api.deploy([jkanime]);
    const contar = async (...pcs: [Pc, "animeav1" | "jkanime"][]) => {
      let hechas = 0;
      for (let left = 24 * 4; left > 0; left--) {
        wait(15 * minute);
        for (const [pc, sitio] of pcs) if (await revisar(pc, sitio)) hechas++;
      }
      return hechas;
    };
    // En 24 horas.
    expect(await contar([anterior, "animeav1"])).toBe(6);
    expect(await contar([nueva, "jkanime"])).toBeLessThanOrEqual(7);
    expect(await contar([anterior, "animeav1"], [nueva, "jkanime"])).toBeLessThanOrEqual(12);
    api.deploy([animeav1, jkanime]);
    await contar([nueva, "animeav1"]);
    expect(await contar([anterior, "animeav1"], [nueva, "animeav1"])).toBe(6);
  });

  test("a la anterior no se le adelanta, y puede terminar la suya", async () => {
    const { api, anterior } = await setUp();
    api.deploy([jkanime]);
    wait(20 * minute);
    const { nextAt, lastCompletedAt } = await estado(anterior);
    expect(Date.parse(nextAt as string) - Date.parse(lastCompletedAt as string)).toBe(4 * hour);
    expect(await revisar(anterior, "animeav1")).toBe(false);
    expect(await revisar(anterior, "animeav1", "lain", true)).toBe(true);
  });
});

test("a una app anterior, un Sitio apagado le llega como que no tiene el Anime", async () => {
  const api = await createTestApi({ activos: [animeav1, jkanime], conoce: null });
  const anterior = await open(api);
  const nueva = await open(api, undefined, { conoce: sitiosConocidosValue });
  await anterior.publish("animeav1/karin", [1]);
  await anterior.publish("jkanime/lain", [1], "Lain");
  api.deploy([animeav1]);
  const sinFicha = { sitio: "jkanime", estado: "missing", ficha: null };
  expect(await anterior.fichas("animeav1/karin")).toMatchObject([
    { sitio: "animeav1", estado: "own" },
    sinFicha,
  ]);
  expect((await nueva.fichas("animeav1/karin")).map(({ sitio }) => sitio)).toEqual(["animeav1"]);
  // Tampoco se nombra si es el único que lo tiene.
  expect((await anterior.fichas("jkanime/lain"))[1]).toEqual(sinFicha);
});
