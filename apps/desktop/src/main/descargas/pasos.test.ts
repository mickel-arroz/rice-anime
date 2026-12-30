import type { AnimeEnCola, SitioId } from "@rice-anime/shared";
import { expect, test, vi } from "vitest";
import { falloTitle } from "../../shared/avisos-descargas.ts";
import type { SitioReading } from "../../shared/sitios.ts";
import type { ServidoresLeidos } from "../sitios/adapter.ts";
import { SitioUnresponsiveError } from "./episodio-en-sitios.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  folder,
  MB,
  prepareDescargas,
  type SetUp,
  serve,
  serveResumable,
  serveVideo,
  setUp,
  stagesOf,
} from "./testing-descargas.ts";

prepareDescargas();

/** Un Anime que está en los dos Sitios, con un slug distinto en cada uno. */
const enLosDos = (...episodios: number[]): AnimeEnCola => ({
  ...enCola("karin", "Karin", ...episodios),
  ...{ sitio: "animeav1", slug: "karin" },
  fichas: [
    { sitio: "animeav1", slug: "karin" },
    { sitio: "jkanime", slug: "karin-tv" },
  ],
});

/** Todos los Servidores de los dos Sitios, desordenados. */
const todos = {
  animeav1: ["StreamTape", "Voe", "MP4Upload"],
  jkanime: ["Mega", "Streamwish", "VOE", "Mp4upload"],
};

/** Los que dan enlace, con la altura de su video. `null`, si no se puede medir. */
async function conEnlaces(heights: Record<string, number | null>, more: Partial<SetUp> = {}) {
  const enlaces = Object.fromEntries(
    await Promise.all(
      Object.keys(heights).map(async (key) => [key, enlace(await serveVideo())] as const),
    ),
  );
  const measured = Object.entries(heights).flatMap(([key, height]) =>
    height === null ? [] : [[key, height] as const],
  );
  const { api = fakeApi(enLosDos(1)) } = more;
  const setup = setUp({
    ...{ porSitio: todos, enlaces, heights: Object.fromEntries(measured) },
    ...more,
    api,
  });
  return { ...setup, api };
}

/** Cambia lo que se lee en la página del Episodio en un Sitio. */
function onPage(
  { tested }: Pick<ReturnType<typeof setUp>, "tested">,
  sitio: SitioId,
  read: () => SitioReading<ServidoresLeidos>,
) {
  const { page } = tested;
  tested.page = async (episodio) => (episodio.sitio === sitio ? read() : page(episodio));
}

test("el orden completo, si ninguno da un enlace", async () => {
  const { sync, triedIn, visited, api } = await conEnlaces({}, { retryMs: [] });
  await sync();
  expect(triedIn).toEqual([
    "animeav1/MP4Upload",
    "animeav1/Voe",
    "animeav1/StreamTape",
    "jkanime/Mp4upload",
    "jkanime/VOE",
    "jkanime/Streamwish",
    "jkanime/Mega",
  ]);
  // Cada página se lee una vez.
  expect(visited).toEqual(["animeav1", "jkanime"]);
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: "animeav1", result: "failed", reason: "no-link" }]),
  );
});

test("con 1080p en AnimeAV1 no se visita jkanime", async () => {
  const { sync, triedIn, visited, api } = await conEnlaces({
    "animeav1/MP4Upload": 1080,
    "jkanime/Mp4upload": 1080,
  });
  await sync();
  expect(triedIn).toEqual(["animeav1/MP4Upload"]);
  expect(visited).toEqual(["animeav1"]);
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([
      { sitio: "animeav1", slug: "karin", result: "completed", videoServer: "MP4Upload" },
    ]),
  );
});

test("si el Servidor no da enlace se pasa a jkanime, y el registro dice de dónde salió", async () => {
  const { sync, api, descargas, states } = await conEnlaces({ "jkanime/Mp4upload": 1080 });
  await sync();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([
      { sitio: "jkanime", slug: "karin-tv", result: "completed", videoServer: "Mp4upload" },
    ]),
  );
  // Sigue siendo el mismo Episodio, y su archivo va a la carpeta de siempre.
  expect(descargas.getState().terminadas).toMatchObject([
    { number: 1, exitosa: { origen: { sitio: "jkanime", videoServer: "Mp4upload" } }, last: null },
  ]);
  expect(await files("Karin")).toEqual(["01.mp4"]);
  expect(await files()).toEqual(["Karin"]);
  expect(stagesOf(states, "resolving").flatMap(({ probando }) => probando ?? [])).toEqual([
    { sitio: "animeav1", servidores: ["MP4Upload"], principal: null },
    { sitio: "animeav1", servidores: ["Voe"], principal: null },
    { sitio: "animeav1", servidores: ["StreamTape"], principal: null },
    { sitio: "jkanime", servidores: ["Mp4upload"], principal: "nothing" },
  ]);
  expect(stagesOf(states, "downloading").at(-1)?.origen).toEqual({
    ...{ sitio: "jkanime", videoServer: "Mp4upload" },
  });
});

test("si el video no existe se pasa a jkanime, sin gastar reintentos", async () => {
  const setup = await conEnlaces(
    { "jkanime/Mp4upload": 1080 },
    {
      enlaces: {
        "animeav1/MP4Upload": enlace(
          await serve((_request, response) => response.writeHead(404).end()),
        ),
        "jkanime/Mp4upload": enlace(await serveVideo()),
      },
    },
  );
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([
      { sitio: "jkanime", result: "completed", attempts: 1 },
    ]),
  );
});

test.each<[string, SitioReading<ServidoresLeidos>]>([
  ["el Episodio no está", { status: "read", value: [] }],
  ["solo está doblado", { status: "read", value: "dubbed-only" }],
  ["no se entiende su página", { status: "changed" }],
  ["AnimeAV1 pide la verificación", { status: "verification" }],
])("se pasa a jkanime a la primera si %s", async (_why, reading) => {
  const setup = await conEnlaces({ "jkanime/Mp4upload": 1080 });
  onPage(setup, "animeav1", () => reading);
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([
      { sitio: "jkanime", result: "completed", attempts: 1 },
    ]),
  );
  // Al Usuario no se le pide nada que no haga falta.
  expect(setup.verified).toEqual([]);
});

test("si AnimeAV1 no está disponible se empieza en jkanime, a la primera", async () => {
  const setup = await conEnlaces({ "jkanime/Mp4upload": 1080 });
  onPage(setup, "animeav1", () => ({ status: "unresponsive" }));
  setup.tested.down.add("animeav1");
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([
      { sitio: "jkanime", result: "completed", attempts: 1 },
    ]),
  );
});

test("un Episodio suelto que no responde se reintenta, y después se pasa a jkanime", async () => {
  const setup = await conEnlaces({ "jkanime/Mp4upload": 1080 });
  onPage(setup, "animeav1", () => ({ status: "unresponsive" }));
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([
      { sitio: "jkanime", result: "completed", attempts: 4 },
    ]),
  );
  expect(setup.visited).toEqual(["animeav1", "animeav1", "animeav1", "animeav1", "jkanime"]);
});

test("agotados los reintentos de un fallo pasajero se pasa a jkanime, con un archivo nuevo", async () => {
  const servidor = await serveResumable();
  servidor.cutAfter = 2 * MB;
  servidor.failsRange = 100;
  const setup = await conEnlaces(
    {},
    {
      enlaces: {
        "animeav1/MP4Upload": enlace(servidor.url),
        "jkanime/Mp4upload": enlace(await serveVideo()),
      },
      heights: { "animeav1/MP4Upload": 1080, "jkanime/Mp4upload": 1080 },
    },
  );
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([
      { sitio: "jkanime", result: "completed", attempts: 4, sizeBytes: 5000 },
    ]),
  );
  // Los reintentos fueron con el mismo Servidor.
  expect(setup.triedIn).toEqual([
    ...Array(4).fill("animeav1/MP4Upload"),
    ...["animeav1/Voe", "animeav1/StreamTape", "jkanime/Mp4upload"],
  ]);
  expect(await files("Karin")).toEqual(["01.mp4"]);
});

test("el corte de un Servidor no lo descarta porque se gastaran los reintentos de otro", async () => {
  const servidor = await serveResumable();
  servidor.cutAfter = 2 * MB;
  const setup = await conEnlaces(
    {},
    {
      enlaces: {
        "animeav1/MP4Upload": enlace(
          await serve((_request, response) => response.writeHead(503).end()),
        ),
        "jkanime/Mp4upload": enlace(servidor.url),
        "jkanime/VOE": enlace(await serveVideo()),
      },
      heights: { "animeav1/MP4Upload": 1080, "jkanime/Mp4upload": 1080, "jkanime/VOE": 720 },
    },
  );
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([
      { sitio: "jkanime", videoServer: "Mp4upload", result: "completed", attempts: 5 },
    ]),
  );
  expect(setup.triedIn).toEqual([
    ...Array(4).fill("animeav1/MP4Upload"),
    ...["animeav1/Voe", "animeav1/StreamTape"],
    ...Array(2).fill("jkanime/Mp4upload"),
  ]);
  // Cada uno cuenta los suyos.
  expect(stagesOf(setup.states, "retrying").map(({ retry }) => retry)).toEqual([1, 2, 3, 1]);
});

test("si fallan todos, los reintentos de una Descarga tienen un máximo", async () => {
  const busy = enlace(await serve((_request, response) => response.writeHead(503).end()));
  const names = [...todos.animeav1, ...todos.jkanime];
  const setup = await conEnlaces(
    {},
    { enlaces: Object.fromEntries(names.map((name) => [name, busy])) },
  );
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ result: "failed", reason: "network" }]),
  );
  const retries = stagesOf(setup.states, "retrying");
  // Los de 3 Servidores, y no los de los 7.
  expect(retries.map(({ retry }) => retry)).toEqual([1, 2, 3, 1, 2, 3, 1, 2, 3]);
  expect(setup.api.reports[0]?.attempts).toBe(10);
});

test("si ningún Sitio tiene el Episodio falla a la primera", async () => {
  const setup = await conEnlaces({}, { porSitio: {} });
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ reason: "no-link", attempts: 1 }]),
  );
  expect(setup.visited).toEqual(["animeav1", "jkanime"]);
});

test("con 720p en AnimeAV1 no se visita jkanime, aunque ahí esté a 1080p", async () => {
  const setup = await conEnlaces({ "animeav1/MP4Upload": 720, "jkanime/VOE": 1080 });
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "animeav1", videoServer: "MP4Upload" }]),
  );
  expect(setup.visited).toEqual(["animeav1"]);
});

test.each([
  ["menos de 720p", 480],
  ["una resolución que no se pudo medir", null],
])("con %s se compara con jkanime, y gana la mayor", async (_what, height) => {
  const better = await conEnlaces({ "animeav1/MP4Upload": height, "jkanime/VOE": 1080 });
  await better.sync();
  await vi.waitFor(() =>
    expect(better.api.reports).toMatchObject([{ sitio: "jkanime", videoServer: "VOE" }]),
  );
  expect(better.triedIn).toEqual([
    ...["animeav1/MP4Upload", "animeav1/Voe", "animeav1/StreamTape"],
    ...["jkanime/Mp4upload", "jkanime/VOE", "jkanime/Streamwish"],
  ]);
  expect(
    stagesOf(better.states, "resolving").findLast(({ probando }) => probando)?.probando?.principal,
  ).toBe("lower");
});

test("si jkanime no da más resolución se baja lo de AnimeAV1, sin probar los que casi nunca sirven", async () => {
  const setup = await conEnlaces({
    ...{ "animeav1/MP4Upload": 720, "jkanime/Streamwish": 720 },
    ...{ "jkanime/Mega": 1080, "animeav1/Voe": 1080 },
  });
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "animeav1", videoServer: "MP4Upload" }]),
  );
  expect(setup.triedIn).not.toContain("jkanime/Mega");
  expect(setup.triedIn).not.toContain("animeav1/Voe");
});

test("si para comparar hace falta la verificación de jkanime, se baja lo de AnimeAV1 sin esperar", async () => {
  const setup = await conEnlaces({ "animeav1/MP4Upload": 720, "jkanime/Mp4upload": 1080 });
  onPage(setup, "jkanime", () => ({ status: "verification" }));
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "animeav1", result: "completed" }]),
  );
  expect(setup.verified).toEqual([]);
});

test("los que casi nunca dan enlace se prueban si nada anterior sirve", async () => {
  const setup = await conEnlaces({ "jkanime/Mega": 480 });
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "jkanime", videoServer: "Mega" }]),
  );
  const last = await conEnlaces(
    { "animeav1/StreamTape": 480 },
    { usuario: "beto", api: fakeApi(enLosDos(2)) },
  );
  await last.sync();
  await vi.waitFor(() =>
    expect(last.api.reports).toMatchObject([{ sitio: "animeav1", videoServer: "StreamTape" }]),
  );
});

test("solo falla si nada sirve en los dos, y dice qué pasó en cada uno", async () => {
  const setup = await conEnlaces({}, { retryMs: [] });
  await setup.sync();
  expect(setup.descargas.getState().terminadas).toMatchObject([
    {
      last: {
        fallo: {
          reason: "no-link",
          sitios: [
            { sitio: "animeav1", found: "servidores", servidores: 3 },
            { sitio: "jkanime", found: "servidores", servidores: 4 },
          ],
        },
      },
    },
  ]);
});

test("solo doblado en AnimeAV1 y sin él en jkanime: falla a la primera con ese motivo", async () => {
  const setup = await conEnlaces({}, { porSitio: {} });
  onPage(setup, "animeav1", () => ({ status: "read", value: "dubbed-only" }));
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ reason: "dubbed-only", attempts: 1 }]),
  );
  expect(setup.descargas.getState().terminadas).toMatchObject([
    {
      last: {
        fallo: { sitios: [{ found: "dubbed-only" }, { sitio: "jkanime", found: "missing" }] },
      },
    },
  ]);
});

test("si AnimeAV1 no lo tiene y jkanime no responde, falla por jkanime tras los reintentos", async () => {
  const setup = await conEnlaces({}, { porSitio: {} });
  onPage(setup, "jkanime", () => ({ status: "unresponsive" }));
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ reason: "sitio-unresponsive", attempts: 4 }]),
  );
});

test("lo que esperaba la verificación de jkanime se vuelve a probar en AnimeAV1 tras cada Revisión", async () => {
  const setup = await conEnlaces({ "animeav1/MP4Upload": 1080 });
  const { tested, descargas, api } = setup;
  let isPublished = false;
  const { page } = tested;
  tested.page = async (episodio) => {
    if (episodio.sitio === "jkanime") return { status: "verification" };
    return isPublished ? page(episodio) : { status: "read", value: [] };
  };
  tested.passVerification = () => new Promise(() => {});
  descargas.sessionChecked(downloading);
  const isWaiting = (visits: number) =>
    vi.waitFor(() => {
      expect(tested.visited).toHaveLength(visits);
      expect(descargas.getState()).toMatchObject({
        current: null,
        apartados: [
          {
            ...{ number: 1, enPrincipal: "no-episodio" },
            cause: { name: "verification", sitio: "jkanime" },
          },
        ],
      });
    });
  await isWaiting(2);

  descargas.retryApartados();
  await isWaiting(4);

  isPublished = true;
  descargas.retryApartados();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: "animeav1", result: "completed", attempts: 1 }]),
  );
});

test("si los dos piden la verificación, solo se espera la de jkanime", async () => {
  const setup = await conEnlaces({ "jkanime/Mp4upload": 1080 });
  const { tested, descargas, api } = setup;
  const { page } = tested;
  const asking = new Set<SitioId>(["animeav1", "jkanime"]);
  const passed = Promise.withResolvers<void>();
  tested.page = async (episodio) =>
    asking.has(episodio.sitio) ? { status: "verification" } : page(episodio);
  tested.passVerification = () => passed.promise;
  descargas.sessionChecked(downloading);
  await vi.waitFor(() =>
    expect(descargas.getState().apartados).toMatchObject([{ cause: { sitio: "jkanime" } }]),
  );
  // AnimeAV1 es libre: si la pide, cuenta como caído.
  expect(tested.verifiedIn).toEqual(["jkanime"]);

  asking.delete("jkanime");
  passed.resolve();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: "jkanime", result: "completed" }]),
  );
});

/** Un Anime del que solo se conoce su Ficha de AnimeAV1, donde nada sirve. */
const soloEnAnimeAV1 = (...episodios: number[]): AnimeEnCola => ({
  ...enLosDos(...episodios),
  fichas: [{ sitio: "animeav1", slug: "karin" }],
});

test("si jkanime no responde al buscar ahí el Anime, los avisos no culpan a AnimeAV1", async () => {
  const setup = await conEnlaces({}, { api: fakeApi(soloEnAnimeAV1(1)) });
  const { tested, api, descargas, states } = setup;
  tested.findFicha = async () => {
    throw new SitioUnresponsiveError("El Sitio no responde");
  };
  await setup.sync();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ reason: "sitio-unresponsive", attempts: 4 }]),
  );
  const fallos = [
    ...stagesOf(states, "retrying").map(({ fallo }) => fallo),
    ...descargas
      .getState()
      .terminadas.flatMap(({ last }) => (last?.status === "failed" ? [last.fallo] : [])),
  ];
  expect(new Set(fallos.map((fallo) => falloTitle(fallo, "Windows")))).toEqual(
    new Set(["jkanime no respondió"]),
  );
  expect(fallos.at(-1)?.sitios).toEqual([
    { sitio: "animeav1", found: "servidores", servidores: 3 },
    { sitio: "jkanime", found: "unresponsive", servidores: 0 },
  ]);
});

test("si la coincidencia en jkanime no es clara no se baja nada: se pide elegir la Ficha, una vez", async () => {
  const setup = await conEnlaces(
    { "jkanime/Mp4upload": 1080 },
    { api: fakeApi(soloEnAnimeAV1(1, 2)) },
  );
  const { tested, descargas, api } = setup;
  tested.findFicha = async () => ({ status: "unclear" });
  await setup.sync();
  const cause = { name: "choose", sitio: "jkanime" };
  expect(descargas.getState().apartados).toMatchObject([
    // Lo tenía, pero no se pudo bajar.
    { number: 1, cause, enPrincipal: "failed" },
    { number: 2, cause },
  ]);
  // Antes de pedirlo se probó todo lo de AnimeAV1.
  expect(tested.triedIn).toContain("animeav1/Voe");
  expect(await files()).toEqual([]);
  descargas.retryApartados();
  await setup.sync();
  expect(setup.notified).toEqual(["Elige Karin en jkanime, Episodio 1"]);

  // Al elegirla siguen los dos.
  api.cola = [enLosDos(1, 2)];
  await descargas.reload();
  descargas.fichaChosen({ sitio: "animeav1", slug: "karin" });
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([
      { sitio: "jkanime", slug: "karin-tv", number: 1, attempts: 1 },
      { sitio: "jkanime", slug: "karin-tv", number: 2, attempts: 1 },
    ]),
  );
});

test("si la Ficha se eligió en otro Dispositivo, sigue al sincronizar", async () => {
  const setup = await conEnlaces(
    { "jkanime/Mp4upload": 1080 },
    { api: fakeApi(soloEnAnimeAV1(1)) },
  );
  const { tested, descargas, api } = setup;
  tested.findFicha = async () => ({ status: "unclear" });
  await setup.sync();
  expect(descargas.getState().apartados).toHaveLength(1);

  api.cola = [enLosDos(1)];
  await descargas.reload();
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: "jkanime", slug: "karin-tv", attempts: 1 }]),
  );
  expect(descargas.getState().apartados).toEqual([]);
});

test("si AnimeAV1 pide la verificación, se pide elegir la Ficha de jkanime, y al elegirla sigue", async () => {
  const setup = await conEnlaces(
    { "jkanime/Mp4upload": 1080 },
    { api: fakeApi(soloEnAnimeAV1(1)) },
  );
  const { tested, descargas, api } = setup;
  onPage(setup, "animeav1", () => ({ status: "verification" }));
  tested.passVerification = () => new Promise(() => {});
  tested.findFicha = async () => ({ status: "unclear" });
  await setup.sync();
  expect(descargas.getState().apartados).toMatchObject([
    { cause: { name: "choose", sitio: "jkanime" } },
  ]);

  api.cola = [enLosDos(1)];
  await descargas.reload();
  descargas.fichaChosen({ sitio: "animeav1", slug: "karin" });
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: "jkanime", slug: "karin-tv", attempts: 1 }]),
  );
});

test("si lo da otro Servidor de AnimeAV1, no se pide elegir la Ficha de jkanime", async () => {
  const setup = await conEnlaces({ "animeav1/Voe": 1080 }, { api: fakeApi(soloEnAnimeAV1(1)) });
  setup.tested.findFicha = async () => ({ status: "unclear" });
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "animeav1", videoServer: "Voe" }]),
  );
  expect(setup.notified).toEqual(["Karin, Episodio 1"]);
});

test("si el Usuario dice que no está en jkanime, falla sin volver a pedirlo", async () => {
  const setup = await conEnlaces({}, { api: fakeApi(soloEnAnimeAV1(1)) });
  const { tested, descargas, api } = setup;
  tested.findFicha = async () => ({ status: "unclear" });
  await setup.sync();
  expect(descargas.getState().apartados).toHaveLength(1);

  tested.findFicha = async () => ({ status: "missing" });
  descargas.fichaChosen({ sitio: "animeav1", slug: "karin" });
  await vi.waitFor(() =>
    expect(api.reports).toMatchObject([{ sitio: "animeav1", result: "failed", reason: "no-link" }]),
  );
});

test("con menos de 1080p ya encontrado, una coincidencia dudosa tampoco se espera", async () => {
  const setup = await conEnlaces(
    { "animeav1/MP4Upload": 720 },
    { api: fakeApi(soloEnAnimeAV1(1)) },
  );
  setup.tested.findFicha = async () => ({ status: "unclear" });
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "animeav1", videoServer: "MP4Upload" }]),
  );
});

test("volver a descargar uno desde otro Sitio reemplaza al anterior", async () => {
  const first = await conEnlaces({ "animeav1/MP4Upload": 1080 });
  await first.sync();
  await vi.waitFor(() => expect(first.api.reports).toHaveLength(1));
  const again = enLosDos(1);
  first.api.cola = [
    { ...again, episodios: [{ number: 1, isAgain: true, isRequested: true, readyAt: null }] },
  ];
  first.tested.resolve = async (_servidor, sitio) =>
    sitio === "jkanime" ? enlace(await serveVideo(6000)) : null;
  await first.sync();
  await vi.waitFor(() => expect(first.api.reports).toHaveLength(2));
  expect(first.descargas.getState().terminadas).toMatchObject([
    { exitosa: { problem: null, origen: { sitio: "jkanime" } } },
  ]);
  expect(await files("Karin")).toEqual(["01.mp4"]);
  expect(folder).toBeTruthy();
});
