import {
  type AnimeEnCola,
  animeav1,
  type FichaRef,
  jkanime,
  type Sitio,
  type SitioId,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import { signedIn } from "../testing.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  finalFile,
  prepareDescargas,
  randomVideo,
  type SetUp,
  serve,
  serveVideo,
  setUp,
} from "./testing-descargas.ts";

/*
 * Se apaga un Sitio del que ya bajaron, o están bajando, Episodios de Karin. La API deja de dar su Ficha como
 * una de las del Anime, y solo dice cuál es.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareDescargas();

const todos: Sitio[] = [animeav1, tercerSitio, jkanime];
/** Karin tiene otro slug en cada uno. */
const slugs = { animeav1: "karin", [tercerSitio.id]: "karin-flv", jkanime: "karin-tv" };
const fichaEn = ({ id }: Sitio): FichaRef => ({ sitio: id, slug: slugs[id] });

/** Lo que toca de Karin con esos Sitios activos. En cada uno tiene otro título. */
function karinEn(activos: Sitio[], ...episodios: number[]): AnimeEnCola {
  const [primero = animeav1] = activos;
  const apagadas = todos.filter((one) => !activos.includes(one)).map(fichaEn);
  return {
    ...enCola("karin", primero === animeav1 ? "Karin" : `Karin de ${primero.name}`, ...episodios),
    ...fichaEn(primero),
    fichas: activos.map(fichaEn),
    ...(apagadas.length > 0 && { apagadas }),
  };
}

const enTodos = (...names: string[]) =>
  Object.fromEntries(todos.map(({ id }) => [id, names])) as Record<SitioId, string[]>;

test.each<[string, Sitio[]]>([
  ["AnimeAV1", [tercerSitio, jkanime]],
  ["AnimeFLV", [animeav1, jkanime]],
  ["jkanime", [animeav1, tercerSitio]],
  ["todos menos AnimeAV1", [animeav1]],
  ["todos menos AnimeFLV", [tercerSitio]],
  ["todos menos jkanime", [jkanime]],
])(
  "al apagar %s sigue en la misma carpeta, no repite nada y al reactivarlo tampoco",
  async (_what, quedan) => {
    const api = fakeApi();
    const enlaces = { Uno: enlace(await serveVideo()) };
    const activos = [...todos];
    const { sync, descargas, visited } = setUp({
      ...{ api, activos, enlaces },
      porSitio: enTodos("Uno"),
    });
    // Bajó uno de cada Sitio, cuando no se sabía que eran el mismo Anime.
    const [apagado = animeav1] = todos.filter((one) => !quedan.includes(one));
    api.cola = [
      { ...enCola("karin", "Karin", 1), ...fichaEn(apagado), fichas: [fichaEn(apagado)] },
    ];
    await sync();
    await vi.waitFor(() => expect(api.reports).toHaveLength(1));

    activos.splice(0, activos.length, ...quedan);
    api.cola = [karinEn(quedan, 2)];
    visited.length = 0;
    await sync();
    await vi.waitFor(() => expect(api.reports).toHaveLength(2));
    expect(await files()).toEqual(["Karin"]);
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);

    expect(visited.every((id) => quedan.some((one) => one.id === id))).toBe(true);

    activos.splice(0, activos.length, ...todos);
    api.cola = [karinEn(todos, 3)];
    await sync();
    await vi.waitFor(() => expect(api.reports).toHaveLength(3));
    expect(await files()).toEqual(["Karin"]);
    expect(await files("Karin")).toEqual(["01.mp4", "02.mp4", "03.mp4"]);
    // Son del mismo Anime, bajaran de donde bajaran.
    const { terminadas, emparejados } = descargas.getState();
    expect(terminadas.map(({ number }) => number)).toEqual([3, 2, 1]);
    expect(emparejados).toHaveLength(1);
  },
);

/** Karin empieza a bajar de jkanime, y se queda esperando a la mitad hasta que se diga. */
async function aMedias({ isRequested = false, sigueActivo = false } = {}) {
  const bytes = randomVideo();
  const espera = { release: () => {}, cut: () => {} };
  const released = new Promise<void>((resolve) => {
    espera.release = resolve;
  });
  const url = await serve((request, response) => {
    espera.cut = () => request.socket.destroy();
    response.setHeader("content-length", bytes.length).setHeader("etag", '"uno"');
    response.setHeader("accept-ranges", "bytes");
    response.write(bytes.subarray(0, bytes.length / 2));
    released.then(() => response.end(bytes.subarray(bytes.length / 2)));
  });
  const activos = [animeav1, jkanime];
  const porSitio: SetUp["porSitio"] = { animeav1: [], jkanime: ["Uno"] };
  const karin = karinEn(activos, 1, 2);
  const episodios = karin.episodios.map((one) => ({ ...one, isRequested }));
  const api = fakeApi({ ...karin, startEpisodio: isRequested ? null : 1, episodios });
  const enlaces = { "jkanime/Uno": enlace(url), "animeav1/Dos": enlace(await serveVideo()) };
  const open = () => setUp({ api, activos, enlaces, porSitio, saveMs: 5 });
  const abierta = open();
  abierta.descargas.sessionChecked(downloading);
  await vi.waitFor(() => {
    const stage = abierta.descargas.getState().current?.stage;
    expect(stage?.name === "downloading" && stage.receivedBytes > 0).toBe(true);
  });
  const world = { bytes, release: espera.release, cut: () => espera.cut(), api, abierta, open };
  if (sigueActivo) return world;
  // Se apaga jkanime. Desde entonces, AnimeAV1 sí los tiene.
  activos.splice(0, activos.length, animeav1);
  porSitio.animeav1 = ["Dos"];
  api.cola = [karinEn(activos, 1, 2)];
  return world;
}

test("la que ya está bajando de él termina, y las demás van a otro Sitio", async () => {
  const { bytes, release, api, abierta } = await aMedias();
  await abierta.descargas.reload();
  release();

  await vi.waitFor(() => expect(api.reports).toHaveLength(2));
  expect(api.reports).toMatchObject([
    { sitio: "jkanime", number: 1, result: "completed" },
    { sitio: "animeav1", number: 2, result: "completed" },
  ]);
  expect(await finalFile()).toEqual(bytes);
  // Para el 2 ya no se miró en jkanime.
  expect(abierta.pages).toEqual(["karin/1", "karin-tv/1", "karin/2"]);
});

test("la que quedó a medias al cerrar la app no vuelve a su Sitio: empieza en otro", async () => {
  const { api, abierta, open } = await aMedias();
  await abierta.descargas.stop();
  abierta.descargas.dispose();

  const { sync, visited } = open();
  await sync();
  await vi.waitFor(() => expect(api.reports).toHaveLength(2));
  expect(new Set(visited)).toEqual(new Set(["animeav1"]));
  expect(api.reports).toMatchObject([
    { sitio: "animeav1", number: 1, result: "completed" },
    { sitio: "animeav1", number: 2, result: "completed" },
  ]);
  expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
});

describe("si la Cola deja de traer la que está bajando porque su Sitio se apagó", () => {
  /** El Episodio 1 solo lo tenía jkanime, y ya va por la mitad. */
  async function sinCola(isRequested = false) {
    const world = await aMedias({ isRequested });
    const { api, abierta } = world;
    api.cola = [];
    await abierta.descargas.reload();
    return world;
  }
  const currentOf = ({ descargas }: ReturnType<typeof setUp>) => descargas.getState().current;
  const uno = { sitio: animeav1.id, slug: slugs.animeav1, number: 1 };

  test.each([false, true])(
    "termina y queda registrada (pedida a mano: %s)",
    async (isRequested) => {
      const { api, abierta, release, bytes } = await sinCola(isRequested);
      // Otra Sincronización, y todo lo demás en pausa por "Descargar ahora", tampoco la cortan.
      abierta.descargas.downloadNow(uno);
      abierta.descargas.setPausa({ ...uno, number: 7 }, true);
      await abierta.descargas.reload();
      expect(currentOf(abierta)).toMatchObject({ number: 1, stage: { name: "downloading" } });
      release();

      await vi.waitFor(() => expect(api.reports).toHaveLength(1));
      expect(api.reports).toMatchObject([
        { sitio: "jkanime", slug: "karin-tv", number: 1, result: "completed" },
      ]);
      expect(await finalFile()).toEqual(bytes);
      await vi.waitFor(() => expect(currentOf(abierta)).toBeNull());
      expect(abierta.descargas.getState().terminadas).toMatchObject([{ number: 1, last: null }]);
      expect(abierta.pages).toEqual(["karin/1", "karin-tv/1"]);
    },
  );

  test.each<[string, (abierta: ReturnType<typeof setUp>) => void]>([
    ["pausarla", ({ descargas }) => descargas.setPausa(uno, true)],
    ["pausarlo todo", ({ descargas }) => descargas.setPausaDeTodo(true)],
    [
      "dejar de seguir el Anime",
      ({ descargas, tested }) => {
        tested.isQuerido = false;
        descargas.learn([]);
      },
    ],
    [
      "desactivar las descargas",
      ({ descargas }) => descargas.sessionChecked(signedIn({ downloadsSince: null })),
    ],
  ])("%s la corta", async (_what, act) => {
    const { api, abierta } = await sinCola();
    expect(currentOf(abierta)).not.toBeNull();
    act(abierta);
    await vi.waitFor(() => expect(currentOf(abierta)).toBeNull());
    await abierta.attemptsEnded(1);
    expect(api.reports).toEqual([]);
    expect(abierta.notified).toEqual([]);
  });

  test("cancelarla la deja cancelada, como siempre", async () => {
    const { api, abierta } = await sinCola();
    abierta.descargas.cancel(uno);
    await vi.waitFor(() => expect(api.reports).toMatchObject([{ number: 1, result: "cancelled" }]));
  });

  test("si se corta, no se busca en otra parte ni cuenta como fallida", async () => {
    const { api, abierta, cut } = await sinCola();
    cut();
    await vi.waitFor(() => expect(currentOf(abierta)).toBeNull());
    await abierta.attemptsEnded(1);
    expect(api.reports).toEqual([]);
    expect(abierta.notified).toEqual([]);
  });
});

test("si su Sitio sigue activo, la que deja de estar en la Cola se corta", async () => {
  const { api, abierta } = await aMedias({ sigueActivo: true });
  api.cola = [];
  await abierta.descargas.reload();
  expect(abierta.descargas.getState().current).toBeNull();
  await abierta.attemptsEnded(1);
  expect(api.reports).toEqual([]);
});
