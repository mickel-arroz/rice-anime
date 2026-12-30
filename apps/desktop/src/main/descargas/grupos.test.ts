import { type AnimeEnCola, animeav1, jkanime, type Sitio, type SitioId } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import type { Servidor } from "../sitios/adapter.ts";
import { VerificationNeededError } from "./enlaces.ts";
import {
  downloading,
  enCola,
  enlace,
  fakeApi,
  files,
  prepareDescargas,
  type SetUp,
  serve,
  serveVideo,
  setUp,
  stagesOf,
} from "./testing-descargas.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareDescargas();

const animeflv = tercerSitio.id;
const losDos = [animeav1, jkanime];
const losTres = [animeav1, tercerSitio, jkanime];

/** Un Anime que está en todos, con el mismo slug. */
const enTodos = (...episodios: number[]): AnimeEnCola => ({
  ...enCola("karin", "Karin", ...episodios),
  sitio: "animeav1",
  fichas: losTres.map(({ id }) => ({ sitio: id, slug: "karin" })),
});

const todos = {
  animeav1: ["MP4Upload", "Voe"],
  [animeflv]: ["MP4Upload", "Voe"],
  jkanime: ["Mp4upload", "VOE", "Mega"],
};

/** Dan enlace los que se diga, con la altura de su video. `null`, si no se puede medir. */
async function conVideos(
  activos: Sitio[],
  videos: Record<string, number | null>,
  more: Partial<SetUp> = {},
) {
  const api = fakeApi(enTodos(1));
  const enlaces = Object.fromEntries(
    await Promise.all(
      Object.keys(videos).map(async (key) => [key, enlace(await serveVideo())] as const),
    ),
  );
  const heights = Object.fromEntries(
    Object.entries(videos).flatMap(([key, height]) => (height ? [[key, height] as const] : [])),
  );
  return { ...setUp({ activos, porSitio: todos, enlaces, heights, api, ...more }), api };
}

interface Caso {
  what: string;
  activos: Sitio[];
  videos: Record<string, number | null>;
  /** De dónde baja: `<Sitio>/<Servidor>`. */
  from: string;
  visited: string[];
}

const conDos: Caso[] = [
  {
    what: "1. un 1080p libre",
    videos: { "animeav1/MP4Upload": 1080, "jkanime/Mp4upload": 1080 },
    from: "animeav1/MP4Upload",
    visited: ["animeav1"],
  },
  {
    what: "2. un 720p libre, antes que un 1080p con verificación",
    videos: { "animeav1/MP4Upload": 720, "jkanime/Mp4upload": 1080 },
    from: "animeav1/MP4Upload",
    visited: ["animeav1"],
  },
  {
    what: "2. también si lo da uno de los que casi nunca sirven",
    videos: { "animeav1/MP4Upload": 480, "animeav1/Voe": 720, "jkanime/Mp4upload": 1080 },
    from: "animeav1/Voe",
    visited: ["animeav1"],
  },
  {
    what: "3. un 1080p con verificación, antes que otro de menos",
    videos: { "animeav1/MP4Upload": 480, "jkanime/Mp4upload": 720, "jkanime/VOE": 1080 },
    from: "jkanime/VOE",
    visited: ["animeav1", "jkanime"],
  },
  {
    what: "4. un 720p con verificación, antes que uno libre de menos",
    videos: { "animeav1/MP4Upload": 480, "jkanime/Mp4upload": 720 },
    from: "jkanime/Mp4upload",
    visited: ["animeav1", "jkanime"],
  },
  {
    what: "4. también si lo da uno de los que casi nunca sirven",
    videos: { "animeav1/MP4Upload": 480, "jkanime/Mega": 720 },
    from: "jkanime/Mega",
    visited: ["animeav1", "jkanime"],
  },
  {
    what: "4. también si otro del mismo Sitio da uno de menos",
    videos: { "jkanime/VOE": 480, "jkanime/Mega": 720 },
    from: "jkanime/Mega",
    visited: ["animeav1", "jkanime"],
  },
  {
    what: "4. un 720p con verificación, antes que uno libre sin medir",
    videos: { "animeav1/MP4Upload": null, "jkanime/Mp4upload": 720 },
    from: "jkanime/Mp4upload",
    visited: ["animeav1", "jkanime"],
  },
  {
    what: "5. uno de menos, primero el libre",
    videos: { "animeav1/MP4Upload": 360, "jkanime/Mp4upload": 480 },
    from: "animeav1/MP4Upload",
    visited: ["animeav1", "jkanime"],
  },
  {
    what: "5. uno de menos con verificación, si no hay otro",
    videos: { "jkanime/Mp4upload": 480 },
    from: "jkanime/Mp4upload",
    visited: ["animeav1", "jkanime"],
  },
].map((caso) => ({ ...caso, activos: losDos }));

const conTres: Caso[] = [
  {
    what: "1. el 1080p del segundo libre, antes que el 720p del primero",
    videos: { "animeav1/MP4Upload": 720, "animeflv/MP4Upload": 1080, "jkanime/Mp4upload": 1080 },
    from: "animeflv/MP4Upload",
    visited: ["animeav1", "animeflv"],
  },
  {
    what: "2. el 720p del segundo libre",
    videos: { "animeav1/MP4Upload": 480, "animeflv/MP4Upload": 720, "jkanime/Mp4upload": 1080 },
    from: "animeflv/MP4Upload",
    visited: ["animeav1", "animeflv"],
  },
  {
    what: "2. a 720p en los dos libres, el primero de la lista",
    videos: { "animeav1/MP4Upload": 720, "animeflv/MP4Upload": 720 },
    from: "animeav1/MP4Upload",
    visited: ["animeav1", "animeflv"],
  },
  {
    what: "3. el 1080p con verificación",
    videos: { "animeav1/MP4Upload": 480, "animeflv/MP4Upload": null, "jkanime/Mp4upload": 1080 },
    from: "jkanime/Mp4upload",
    visited: ["animeav1", "animeflv", "jkanime"],
  },
  {
    what: "4. el 720p con verificación",
    videos: { "animeflv/MP4Upload": 480, "jkanime/Mp4upload": 720 },
    from: "jkanime/Mp4upload",
    visited: ["animeav1", "animeflv", "jkanime"],
  },
  {
    what: "4. también si lo da uno de los que casi nunca sirven, y los demás dan menos",
    videos: {
      "animeav1/Voe": 480,
      "animeflv/MP4Upload": 360,
      "jkanime/VOE": null,
      "jkanime/Mega": 720,
    },
    from: "jkanime/Mega",
    visited: ["animeav1", "animeflv", "jkanime"],
  },
  {
    what: "5. entre los de menos, el primero de la lista",
    videos: { "animeav1/MP4Upload": 360, "animeflv/MP4Upload": 480, "jkanime/Mp4upload": 540 },
    from: "animeav1/MP4Upload",
    visited: ["animeav1", "animeflv", "jkanime"],
  },
].map((caso) => ({ ...caso, activos: losTres }));

const conOtroOrden: Caso[] = [
  {
    what: "a igual calidad manda el orden de la lista",
    activos: [tercerSitio, animeav1, jkanime],
    videos: { "animeav1/MP4Upload": 1080, "animeflv/MP4Upload": 1080 },
    from: "animeflv/MP4Upload",
    visited: ["animeflv"],
  },
  {
    what: "los libres van antes aunque la lista empiece por uno con verificación",
    activos: [jkanime, animeav1],
    videos: { "animeav1/MP4Upload": 720, "jkanime/Mp4upload": 1080 },
    from: "animeav1/MP4Upload",
    visited: ["animeav1"],
  },
  {
    what: "uno que no está en la lista no se visita",
    activos: [tercerSitio],
    videos: { "animeav1/MP4Upload": 1080, "animeflv/MP4Upload": 480, "jkanime/Mp4upload": 1080 },
    from: "animeflv/MP4Upload",
    visited: ["animeflv"],
  },
];

describe.each([
  ["con dos Sitios", conDos],
  ["con tres Sitios", conTres],
  ["con otra lista", conOtroOrden],
])("de dónde se baja %s", (_which, casos) => {
  test.each(casos)("$what", async ({ activos, videos, from, visited }) => {
    const setup = await conVideos(activos, videos);
    await setup.sync();
    await vi.waitFor(() => expect(setup.api.reports).toHaveLength(1));
    const [report] = setup.api.reports;
    expect(report).toMatchObject({ result: "completed", attempts: 1 });
    expect(`${report?.sitio}/${report?.videoServer}`).toBe(from);
    expect(setup.visited).toEqual(visited);
  });
});

/** Todos los Sitios enlazan la misma dirección. */
const conLaMisma = (enlaces: SetUp["enlaces"] = {}, retryMs = [1, 1, 1]) => {
  const api = fakeApi(enTodos(1));
  const servidores = [{ name: "MP4Upload", playerUrl: "https://reproductor.example/karin" }];
  return { ...setUp({ api, activos: losTres, servidores, enlaces, retryMs }), api };
};

test("la misma dirección en dos Sitios no se prueba dos veces", async () => {
  const gone = await serve((_request, response) => response.writeHead(404).end());
  for (const enlaces of [{}, { MP4Upload: enlace(gone) }]) {
    const setup = conLaMisma(enlaces, []);
    await setup.sync();
    expect(setup.triedIn).toEqual(["animeav1/MP4Upload"]);
  }
});

test("si falla solo por ahora, sus reintentos no se repiten en el otro Sitio", async () => {
  const busy = await serve((_request, response) => response.writeHead(503).end());
  const setup = conLaMisma({ MP4Upload: enlace(busy) });
  const { page } = setup.tested;
  // A la mitad AnimeAV1 deja de tenerlo: en el otro es el mismo, y ya gastó dos.
  setup.tested.page = async (episodio) =>
    episodio.sitio === "animeav1" && setup.tested.triedIn.length >= 2
      ? { status: "read", value: [] }
      : page(episodio);
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ result: "failed", attempts: 4 }]),
  );
  expect(setup.triedIn).toEqual([
    ...Array(2).fill("animeav1/MP4Upload"),
    ...Array(2).fill("animeflv/MP4Upload"),
  ]);
});

/** Ese Sitio pide la verificación en la página del Episodio. */
function askIn({ tested }: Pick<ReturnType<typeof setUp>, "tested">, ...sitios: SitioId[]) {
  const { page } = tested;
  tested.page = async (episodio) =>
    sitios.includes(episodio.sitio) ? { status: "verification" } : page(episodio);
}

test("un Sitio libre que pide la verificación cuenta como caído: ni se ofrece pasarla ni se espera", async () => {
  const setup = await conVideos([animeav1, tercerSitio], {}, { retryMs: [] });
  askIn(setup, "animeav1", animeflv);
  await setup.sync();
  expect(setup.descargas.getState().apartados).toEqual([]);
  expect(setup.verifiedIn).toEqual([]);
  expect(setup.descargas.getState().terminadas).toMatchObject([
    {
      last: {
        fallo: {
          reason: "sitio-unresponsive",
          sitios: [
            { sitio: "animeav1", found: "unresponsive" },
            { sitio: animeflv, found: "unresponsive" },
          ],
        },
      },
    },
  ]);
});

test("si la pide un reproductor de un Sitio libre, se sigue sin él", async () => {
  const setup = await conVideos(losTres, { "animeflv/MP4Upload": 1080 });
  const { resolve } = setup.tested;
  setup.tested.resolve = async (servidor: Servidor, sitio) => {
    if (sitio === "animeav1") throw new VerificationNeededError(servidor.playerUrl);
    return resolve(servidor, sitio);
  };
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: animeflv, result: "completed" }]),
  );
  expect(setup.verifiedIn).toEqual([]);
});

test("si los libres no lo dan, se pide solo la verificación del que la tiene", async () => {
  const setup = await conVideos(losTres, {});
  askIn(setup, "animeav1", "jkanime");
  setup.tested.passVerification = () => new Promise(() => {});
  setup.descargas.sessionChecked(downloading);
  await vi.waitFor(() =>
    expect(setup.descargas.getState().apartados).toMatchObject([
      { cause: { name: "verification", sitio: "jkanime" }, enPrincipal: "failed" },
    ]),
  );
  expect(setup.verifiedIn).toEqual(["jkanime"]);
});

test("un video de menos ya encontrado no espera la verificación de otro Sitio", async () => {
  const setup = await conVideos(losTres, { "animeflv/MP4Upload": 480 });
  askIn(setup, "jkanime");
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: animeflv, result: "completed" }]),
  );
  expect(setup.verifiedIn).toEqual([]);
});

test("tampoco se conforma con uno de menos porque un reproductor pida la verificación", async () => {
  const setup = await conVideos(losDos, { "jkanime/Mp4upload": 480, "jkanime/Mega": 720 });
  const { resolve } = setup.tested;
  setup.tested.resolve = async (servidor: Servidor, sitio) => {
    if (servidor.name === "VOE") throw new VerificationNeededError(servidor.playerUrl);
    return resolve(servidor, sitio);
  };
  await setup.sync();
  await vi.waitFor(() =>
    expect(setup.api.reports).toMatchObject([{ sitio: "jkanime", videoServer: "Mega" }]),
  );
  expect(setup.verifiedIn).toEqual([]);
});

test("mientras se busca, dice qué dio el principal, y no otro", async () => {
  const setup = await conVideos(losTres, {
    "animeflv/MP4Upload": 480,
    "jkanime/Mp4upload": 1080,
  });
  await setup.sync();
  const probando = stagesOf(setup.states, "resolving").flatMap(({ probando }) => probando ?? []);
  expect(probando.find(({ sitio }) => sitio === "jkanime")?.principal).toBe("nothing");
});

test("lo que ya está en el disco no se vuelve a bajar al cambiar la lista, ni cambia de carpeta", async () => {
  const first = await conVideos([animeav1, jkanime], { "animeav1/MP4Upload": 1080 });
  await first.sync();
  await vi.waitFor(() => expect(first.api.reports).toHaveLength(1));

  const second = await conVideos([jkanime, tercerSitio], { "animeflv/MP4Upload": 1080 });
  second.api.cola = [enTodos(1, 2)];
  await second.sync();
  await vi.waitFor(() => expect(second.api.reports).toHaveLength(2));
  // Del 1 no se miró nada.
  expect(second.pages).toEqual(["karin/2"]);
  expect(await files()).toEqual(["Karin"]);
  expect(await files("Karin")).toEqual(["01.mp4", "02.mp4"]);
});

describe("si la API manda otra lista con la app abierta", () => {
  test("la que ya empezó termina en su Sitio, y las siguientes usan la nueva", async () => {
    const setup = await conVideos(losDos, {
      "animeav1/MP4Upload": 1080,
      "animeflv/MP4Upload": 1080,
    });
    setup.api.cola = [enTodos(1, 2)];
    const { resolve } = setup.tested;
    setup.tested.resolve = async (servidor, sitio) => {
      setup.tested.activos = [tercerSitio];
      return resolve(servidor, sitio);
    };
    await setup.sync();
    await vi.waitFor(() => expect(setup.api.reports).toHaveLength(2));
    expect(setup.visited).toEqual(["animeav1", animeflv]);
  });

  test("lo que esperaba la verificación de uno que se apagó baja de otro, sin pasarla", async () => {
    const setup = await conVideos(losDos, { "animeflv/MP4Upload": 1080 });
    askIn(setup, "animeav1", "jkanime");
    setup.tested.passVerification = () => new Promise(() => {});
    setup.descargas.sessionChecked(downloading);
    await vi.waitFor(() => expect(setup.descargas.getState().apartados).toHaveLength(1));

    setup.tested.activos = [tercerSitio];
    setup.descargas.retryApartados();
    await vi.waitFor(() =>
      expect(setup.api.reports).toMatchObject([{ sitio: animeflv, result: "completed" }]),
    );
  });

  test("si dice que uno ya no es libre, se le pide al Usuario su verificación", async () => {
    const setup = await conVideos([{ ...animeav1, isLibre: false }], {});
    askIn(setup, "animeav1");
    setup.tested.passVerification = () => new Promise(() => {});
    setup.descargas.sessionChecked(downloading);
    await vi.waitFor(() =>
      expect(setup.descargas.getState().apartados).toMatchObject([
        { cause: { name: "verification", sitio: "animeav1" } },
      ]),
    );
  });
});
