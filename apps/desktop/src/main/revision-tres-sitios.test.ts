import { animeav1, jkanime, type SitioId } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import { fixture, upTo } from "./sitios/animeav1/testing.ts";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  second,
  type World,
} from "./testing-revision.ts";

/*
 * La Revisión con tres Sitios activos: AnimeAV1, AnimeFLV y jkanime, en ese orden. Los dos primeros son libres y
 * dan horario.
 */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareRevision();

const [a, f, j] = [animeav1.id, tercerSitio.id, jkanime.id] as const;
const activos = [animeav1, tercerSitio, jkanime];
const down = { status: 503, html: "" };

/** Un Anime por cada combinación de Sitios que lo tienen, con el nombre de la suya. */
const fichas: Record<string, SitioId[]> = {
  todos: [a, f, j],
  "solo-av1": [a],
  "av1-flv": [a, f],
  "av1-jk": [a, j],
  "solo-flv": [f],
  "flv-jk": [f, j],
  "solo-jk": [j],
};

const caer = ({ sites }: World, ids: SitioId[]) => {
  for (const id of ids) sites[id].respond = () => down;
};
const volver = ({ sites }: World, id: SitioId) => {
  sites[id].respond = sites[id].normal;
};
const slugsOf = (uploads: [string, unknown][]) => uploads.map(([slug]) => slug);
/** De qué Sitio es cada lista. */
const deQuien = (listas: { sitio: SitioId }[][]) => listas.map(([one]) => one?.sitio);

/** Abre con esos Sitios caídos. Cada página tarda, para ver si se leen dos a la vez. */
const openCon = (caidos: SitioId[], options: Parameters<typeof open>[0] = { fichas }) =>
  open({ activos, ...options }, (world) => {
    for (const { id } of activos) world.sites[id].delay = second;
    caer(world, caidos);
  });

test.each<{ caidos: SitioId[]; lista: SitioId; visitas: Partial<Record<SitioId, string[]>> }>([
  {
    caidos: [],
    lista: a,
    visitas: {
      [a]: [home, horario, "todos", "solo-av1", "av1-flv", "av1-jk"],
      [f]: [horario, "solo-flv", "flv-jk"],
      [j]: ["solo-jk"],
    },
  },
  {
    caidos: [a],
    lista: f,
    visitas: {
      [a]: [home],
      [f]: [home, horario, "todos", "av1-flv", "solo-flv", "flv-jk"],
      [j]: ["av1-jk", "solo-jk"],
    },
  },
  {
    // Lo que está solo en él espera a la siguiente Revisión.
    caidos: [f],
    lista: a,
    visitas: {
      [a]: [home, horario, "todos", "solo-av1", "av1-flv", "av1-jk"],
      [f]: [horario, "solo-flv", home],
      [j]: ["flv-jk", "solo-jk"],
    },
  },
  {
    caidos: [j],
    lista: a,
    visitas: {
      [a]: [home, horario, "todos", "solo-av1", "av1-flv", "av1-jk"],
      [f]: [horario, "solo-flv", "flv-jk"],
      [j]: ["solo-jk", home],
    },
  },
  {
    caidos: [a, f],
    lista: j,
    visitas: { [a]: [home], [f]: [home], [j]: [home, "todos", "av1-jk", "flv-jk", "solo-jk"] },
  },
  {
    caidos: [a, j],
    lista: f,
    visitas: {
      [a]: [home],
      [f]: [home, horario, "todos", "av1-flv", "solo-flv", "flv-jk"],
      [j]: ["av1-jk", home],
    },
  },
  {
    caidos: [f, j],
    lista: a,
    visitas: {
      [a]: [home, horario, "todos", "solo-av1", "av1-flv", "av1-jk"],
      [f]: [horario, "solo-flv", home],
      [j]: ["flv-jk", home],
    },
  },
])(
  "con $caidos caídos, la lleva $lista y cada Anime se lee en el primero que lo tiene",
  async ({ caidos, lista, visitas }) => {
    const { api, sites, inicios } = await openCon(caidos);
    await advance(3 * minute);

    expect(Object.fromEntries(activos.map(({ id }) => [id, sites[id].slugs()]))).toEqual(visitas);
    expect(deQuien(api.ultimos)).toEqual([lista]);
    expect(api.ends).toEqual(["completed"]);
    expect(inicios.max).toBe(1);
  },
);

test("en uno que ya se sabe caído no se mira nada: lo que solo está ahí no se revisa, y lo demás pasa al siguiente", async () => {
  const { api, sites, sitios } = await openCon([f]);
  await advance(4 * hour - 5 * minute);
  // Alguien más lo acaba de probar.
  await Promise.all([
    sitios.readInicio(f, { signal: new AbortController().signal, whenAsked: "probe" }),
    advance(minute),
  ]);
  for (const { id } of activos) sites[id].visits.length = 0;

  await advance(8 * minute);
  expect(sites[f].slugs()).toEqual([]);
  expect(sites[j].slugs()).toEqual(["flv-jk", "solo-jk"]);
  expect(api.ends).toEqual(["completed", "completed"]);
});

test("con los tres caídos se cancela, y sigue con el primero que vuelva", async () => {
  const world = await openCon([a, f, j]);
  const { api, visited, inicios } = world;
  await advance(minute);
  expect(visited).toEqual([`AnimeAV1: ${home}`, `AnimeFLV: ${home}`, `jkanime: ${home}`]);
  expect(api.ends).toEqual(["cancelled"]);

  volver(world, f);
  await advance(20 * minute);
  expect(api.ends.at(-1)).toBe("completed");
  expect(deQuien(api.ultimos)).toEqual([f]);
  expect(inicios.max).toBe(1);
});

describe("cuando vuelve uno de más prioridad", () => {
  test("sus Últimos agregados reemplazan a los del otro, de uno en uno hasta el primero", async () => {
    const world = await openCon([a, f]);
    const { api, sites, inicios } = world;
    await advance(3 * minute);
    expect(deQuien(api.ultimos)).toEqual([j]);

    volver(world, f);
    await advance(20 * minute);
    expect(deQuien(api.lateUltimos)).toEqual([f]);
    expect(slugsOf(api.lateUploads)).toEqual(["todos", "av1-flv", "solo-flv", "flv-jk"]);

    volver(world, a);
    await advance(20 * minute);
    expect(deQuien(api.lateUltimos)).toEqual([f, a]);
    expect(slugsOf(api.lateUploads).slice(4)).toEqual(["todos", "solo-av1", "av1-flv", "av1-jk"]);

    // Una vez basta, y lo demás no se repite.
    const visits = activos.map(({ id }) => sites[id].visits.length);
    await advance(hour);
    expect(activos.map(({ id }) => sites[id].visits.length)).toEqual(visits);
    expect(api.ends).toEqual(["completed"]);
    expect(inicios.max).toBe(1);
  });

  test("si el primero vuelve antes, ya no hace falta leer lo mismo en el segundo", async () => {
    const world = await openCon([a, f], { fichas: { todos: [a, f, j], "flv-jk": [f, j] } });
    const { api, sites } = world;
    await advance(3 * minute);

    volver(world, a);
    await advance(20 * minute);
    expect(deQuien(api.lateUltimos)).toEqual([a]);
    expect(slugsOf(api.lateUploads)).toEqual(["todos"]);

    volver(world, f);
    await advance(20 * minute);
    expect(deQuien(api.lateUltimos)).toEqual([a]);
    expect(slugsOf(api.lateUploads)).toEqual(["todos", "flv-jk"]);
    expect(sites[f].slugs().filter((slug) => slug === "todos")).toEqual([]);
  });

  test("con solo el primero caído, vuelve del segundo a él", async () => {
    const world = await openCon([a]);
    const { api } = world;
    await advance(3 * minute);
    volver(world, a);
    await advance(20 * minute);

    expect(deQuien(api.ultimos)).toEqual([f]);
    expect(deQuien(api.lateUltimos)).toEqual([a]);
    expect(slugsOf(api.lateUploads)).toEqual(["todos", "solo-av1", "av1-flv", "av1-jk"]);
  });
});

test("si se cae el que la lleva, y después el que sigue, lo que falta pasa al último sin repetir nada", async () => {
  const animes = { uno: [a, f, j], dos: [a, f, j], tres: [a, f, j] };
  const { api, sites } = await open({ activos, fichas: animes }, ({ sites }) => {
    const caeCon = (id: SitioId, slug: string) => {
      let isDown = false;
      sites[id].respond = (name) => {
        isDown ||= name === slug;
        return isDown ? down : sites[id].normal(name);
      };
    };
    caeCon(a, "dos");
    caeCon(f, "tres");
  });
  await advance(2 * minute);

  expect(sites[a].slugs()).toEqual([home, horario, "uno", "dos", home]);
  expect(sites[f].slugs()).toEqual([horario, "dos", "tres", home]);
  expect(sites[j].slugs()).toEqual(["tres"]);
  expect(slugsOf(api.uploads)).toEqual(["uno", "dos", "tres"]);
  // La lista ya se había leído.
  expect(deQuien(api.ultimos)).toEqual([a]);
  expect(api.ends).toEqual(["completed"]);
});

describe("la verificación del último", () => {
  const pide = (world: World) => {
    world.sites[j].respond = () => verificationPage;
  };

  test("si solo queda él, sale el aviso de siempre y se espera", async () => {
    const { api, sites } = await open({ activos, fichas }, (world) => {
      caer(world, [a, f]);
      pide(world);
    });
    await advance(9 * minute);
    expect(sites[j].notifications).toBe(1);
    expect(api.ends).toEqual([]);

    sites[j].solve();
    await advance(minute);
    expect(deQuien(api.ultimos)).toEqual([j]);
    expect(api.ends).toEqual(["completed"]);
  });

  test.each([
    ["no responden", down],
    ["la piden también, y son libres", verificationPage],
  ])(
    "si los demás %s y nadie la pasa, no se insiste al olvidar sus caídas",
    async (_case, page) => {
      const { api, sites } = await open({ activos, fichas }, (world) => {
        for (const id of [a, f]) world.sites[id].respond = () => page;
        pide(world);
      });
      await advance(hour);
      expect(api.ends).not.toContain("completed");
      expect(activos.map(({ id }) => sites[id].notifications)).toEqual([0, 0, 1]);

      sites[j].solve();
      await advance(minute);
      expect(deQuien(api.ultimos)).toEqual([j]);
      expect(api.ends.at(-1)).toBe("completed");
    },
  );

  test("si otro la lleva no se espera: se avisa, y lo suyo se lee al pasarla", async () => {
    const { api, sites } = await open({ activos, fichas }, (world) => {
      caer(world, [a]);
      pide(world);
    });
    await advance(2 * minute);
    expect(api.ends).toEqual(["completed"]);
    expect(sites[j].notifications).toBe(1);
    expect(api.lateUploads).toEqual([]);

    sites[j].solve();
    await advance(minute);
    expect(slugsOf(api.lateUploads)).toEqual(["av1-jk", "solo-jk"]);
  });
});

test("si el que pide la verificación no es el último, se avisa y la lleva el que va después", async () => {
  const orden = [animeav1, jkanime, tercerSitio];
  const { api, sites } = await open({ activos: orden, fichas: { karin: [a, j, f] } }, (world) => {
    caer(world, [a]);
    world.sites[j].respond = () => verificationPage;
  });
  await advance(minute);
  expect(sites[j].notifications).toBe(1);
  expect(deQuien(api.ultimos)).toEqual([f]);
  expect(api.ends).toEqual(["completed"]);

  sites[j].solve();
  await advance(minute);
  expect(deQuien(api.lateUltimos)).toEqual([j]);
  expect(slugsOf(api.lateUploads)).toEqual(["karin"]);
});

describe("un Anime atrasado", () => {
  /** Le falta el Episodio 13, que ya tocaba. */
  const atrasar = ({ api }: World, porBuscar: SitioId[] = []) => {
    const faltan = { esperado: 13, saltado: null };
    const needsSearch = porBuscar.length > 0;
    api.atrasados = api.fichas.map(({ slug }) => ({ slug, needsSearch, porBuscar, faltan }));
  };

  test.each([
    ["se para en el primero que lo tiene", 13, ["karin"], []],
    ["si el siguiente no lo tiene, pasa al último", 12, ["karin"], ["karin"]],
  ])("%s", async (_case, last, enFlv, enJk) => {
    const { api, sites } = await open({ activos, fichas: { karin: [a, f, j] } }, (world) => {
      atrasar(world);
      world.sites[f].episodios = upTo(last);
    });
    await advance(minute);

    expect(sites[f].slugs()).toEqual(enFlv);
    expect(sites[j].slugs()).toEqual(enJk);
    expect(api.ends).toEqual(["completed"]);
  });

  test("si el siguiente está caído, pasa al último", async () => {
    const { api, sites } = await open({ activos, fichas: { karin: [a, f, j] } }, (world) => {
      atrasar(world);
      caer(world, [f]);
    });
    await advance(minute);

    expect(sites[j].slugs()).toEqual(["karin"]);
    expect(api.ends).toEqual(["completed"]);
  });

  test("con el primero caído, lo que tampoco tiene el que la lleva se mira en el último, sin leerlo dos veces", async () => {
    const { api, sites } = await open({ activos, fichas: { karin: [a, f, j] } }, (world) => {
      atrasar(world);
      caer(world, [a]);
    });
    await advance(minute);

    expect(sites[f].slugs()).toEqual([home, horario, "karin"]);
    expect(sites[j].slugs()).toEqual(["karin"]);
    expect(api.ends).toEqual(["completed"]);
  });

  test.each([
    ["y se para donde lo encuentra", 13, ["animeflv: karin"]],
    ["y sigue si ahí tampoco está el Episodio", 12, ["animeflv: karin", "jkanime: karin"]],
  ])("sin Ficha en los demás se busca por orden, %s", async (_case, last, buscados) => {
    const { api } = await open({ activos, fichas: { karin: [a] } }, (world) => {
      atrasar(world, [f, j]);
      world.sites[f].episodios = upTo(last);
    });
    await advance(minute);

    expect(api.buscados).toEqual(buscados);
    expect(api.ends).toEqual(["completed"]);
  });

  test("solo se busca en los Sitios que dice la API", async () => {
    const { api } = await open({ activos, fichas: { karin: [a] } }, (world) => {
      atrasar(world, [j]);
    });
    await advance(minute);

    expect(api.buscados).toEqual(["jkanime: karin"]);
  });

  test("el que falta en medio de la lista tiene que estar entre lo leído: la que ya se conocía no lo tenía", async () => {
    const { sites } = await open({ activos, fichas: { karin: [a, f, j] } }, ({ api }) => {
      const faltan = { esperado: null, saltado: 5 };
      api.atrasados = [{ slug: "karin", needsSearch: false, porBuscar: [], faltan }];
    });
    await advance(minute);

    expect([sites[f].slugs(), sites[j].slugs()]).toEqual([["karin"], ["karin"]]);
  });

  test("el que solo empieza en el segundo se mira en el último", async () => {
    const { sites } = await open({ activos, fichas: { karin: [f, j] } }, ({ api }) => {
      const faltan = { esperado: 13, saltado: null };
      api.atrasados = [{ sitio: f, slug: "karin", needsSearch: false, porBuscar: [], faltan }];
    });
    await advance(minute);

    expect(sites[j].slugs()).toEqual(["karin"]);
  });

  test("si el último pide la verificación no se notifica, y al pasarla se lee", async () => {
    const { api, sites } = await open({ activos, fichas: { karin: [a, f, j] } }, (world) => {
      atrasar(world);
      world.sites[j].respond = () => verificationPage;
    });
    await advance(minute);
    expect(api.ends).toEqual(["completed"]);
    expect(sites[j].notifications).toBe(0);

    sites[j].pass();
    await advance(minute);
    expect(slugsOf(api.lateUploads)).toEqual(["karin"]);
  });
});

test("los que van al día no se buscan ni se leen en ningún otro Sitio", async () => {
  const { api, sites } = await open({ activos, fichas: { karin: [a], bleach: [a, f, j] } });
  await advance(9 * hour);

  expect(api.ends).toEqual(["completed", "completed", "completed"]);
  expect(sites[f].visits).toEqual([]);
  expect(sites[j].visits).toEqual([]);
  expect(api.buscados).toEqual([]);
});

describe("la fecha prevista", () => {
  const enEmision = "hotaru-no-yomeiri";
  const abrir = (caidos: SitioId[], sinHorario: SitioId[]) =>
    open({ activos, fichas: { [enEmision]: [a, f] } }, (world) => {
      for (const id of [a, f]) {
        const { normal } = world.sites[id];
        world.sites[id].respond = (name) => {
          if (name === horario && sinHorario.includes(id)) return down;
          return name === enEmision
            ? { status: 200, html: fixture("anime-en-emision.html") }
            : normal(name);
        };
      }
      caer(world, caidos);
    });

  test("con el primero caído sale del horario del siguiente", async () => {
    const { api } = await abrir([a], []);
    await advance(minute);
    expect(api.uploads[0]?.[1].expected).toEqual({ number: 12, at: "2026-12-25T16:13:55.571Z" });
  });

  test("si ninguno la da no se inventa: no se sube ninguna", async () => {
    const { api } = await abrir([a], [f]);
    await advance(minute);
    expect(api.uploads).toHaveLength(1);
    expect(api.uploads[0]?.[1]).not.toHaveProperty("expected");
    expect(api.ends).toEqual(["completed"]);
  });
});
