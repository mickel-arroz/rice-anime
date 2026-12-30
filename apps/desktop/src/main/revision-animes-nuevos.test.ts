import { animeav1, jkanime as sitioJkanime } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { verificationPage } from "./sitios/jkanime/testing.ts";
import {
  advance,
  home,
  horario,
  hour,
  minute,
  open,
  prepareRevision,
  progressOf,
  second,
} from "./testing-revision.ts";

/*
 * Los Animes recién añadidos que la Revisión encuentra en el inicio de un Sitio. La API dice cuáles hay que
 * leer, y aquí se leen después de todo lo que sigue algún Usuario.
 */

prepareRevision();

const enAnimeav1 = (slug: string) => ({ sitio: "animeav1" as const, slug });
const enJkanime = (slug: string) => ({ sitio: "jkanime" as const, slug });

test("los sube con los Últimos agregados, de la misma visita al inicio", async () => {
  const { api, site } = await open();
  await advance(second);

  expect(site.slugs()).toEqual([home]);
  expect(api.nuevos).toHaveLength(1);
  expect(api.nuevos[0]).toHaveLength(20);
  expect(api.nuevos[0]?.[0]).toMatchObject({ sitio: "animeav1", slug: "grotesqqque" });
});

test("lee los que faltan al final, después de los que alguien sigue", async () => {
  const { api, visited, saved, states } = await open(
    { slugs: ["bleach"], respaldo: ["toriko"] },
    ({ api }) => {
      api.porLeer = [enAnimeav1("grotesqqque"), enAnimeav1("fool-night")];
    },
  );
  await advance(minute);

  expect(visited).toEqual([
    ...[`AnimeAV1: ${home}`, `AnimeAV1: ${horario}`, "AnimeAV1: bleach", "jkanime: toriko"],
    ...["AnimeAV1: grotesqqque", "AnimeAV1: fool-night"],
  ]);
  expect(api.uploads.map(([slug]) => slug)).toEqual([
    ...["bleach", "toriko", "grotesqqque", "fool-night"],
  ]);
  expect(saved).toContain("grotesqqque");
  expect(progressOf(states).at(-1)).toBe("animeav1: 4 de 4");
  expect(api.ends).toEqual(["completed"]);
});

test("no repite el que ya leyó la Revisión que se retoma", async () => {
  const { api, site } = await open({ slugs: [] }, ({ api }) => {
    api.porLeer = [
      { ...enAnimeav1("grotesqqque"), alreadyRevised: true },
      enAnimeav1("fool-night"),
    ];
  });
  await advance(minute);

  expect(site.slugs()).toEqual([home, "fool-night"]);
  expect(api.ends).toEqual(["completed"]);
});

test("el que no tiene Episodios se vuelve a mirar en la siguiente Revisión, hasta que los tenga", async () => {
  const { api, site, saved } = await open({ slugs: [] }, ({ api, site }) => {
    api.porLeer = [enAnimeav1("grotesqqque")];
    site.episodios = [];
  });
  await advance(minute);
  // La API sabe que la lista se leyó entera, y que estaba vacía.
  const vacia = { episodios: [], listed: { count: 0, last: null } };
  expect(api.uploads).toEqual([["grotesqqque", expect.objectContaining(vacia)]]);
  expect(saved).toEqual([]);

  site.episodios = [1];
  await advance(4 * hour);
  expect(site.slugs()).toEqual([home, "grotesqqque", home, "grotesqqque"]);
  expect(api.uploads.at(-1)?.[1]).toMatchObject({ listed: { count: 1, last: 1 } });
  expect(saved).toEqual(["grotesqqque"]);
  expect(api.ends).toEqual(["completed", "completed"]);
});

test("si uno falla sigue con los demás, y la Revisión se completa", async () => {
  const { api, site } = await open({ slugs: [] }, ({ api, site }) => {
    api.porLeer = [enAnimeav1("grotesqqque"), enAnimeav1("fool-night")];
    site.respond = (name) =>
      name === "grotesqqque" ? { status: 500, html: "" } : site.normal(name);
  });
  await advance(minute);

  expect(site.slugs()).toEqual([home, "grotesqqque", home, "fool-night"]);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["fool-night"]);
  expect(api.ends).toEqual(["completed"]);
});

test("si AnimeAV1 se cae con ellos la Revisión se completa igual, y los pide la siguiente", async () => {
  const { api, site } = await open({ slugs: ["bleach"] }, ({ api, site }) => {
    api.porLeer = [enAnimeav1("grotesqqque")];
    let isDown = false;
    site.respond = (name) => {
      isDown ||= name === "grotesqqque";
      return isDown ? { status: 503, html: "" } : site.normal(name);
    };
  });
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach"]);

  site.respond = site.normal;
  await advance(4 * hour + minute);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["bleach", "bleach", "grotesqqque"]);
});

test("si jkanime lleva la Revisión y la pide con ellos no la espera, y al pasarla los lee", async () => {
  const { api, jkanime, onPendienteRead } = await open(
    { slugs: [], activos: [sitioJkanime, animeav1] },
    ({ api, jkanime }) => {
      api.porLeer = [enJkanime("grotesqqque"), enJkanime("fool-night")];
      jkanime.respond = (name) => (name === home ? jkanime.normal(name) : verificationPage);
    },
  );
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  expect(api.uploads).toEqual([]);
  expect(onPendienteRead).not.toHaveBeenCalled();

  jkanime.pass();
  await advance(minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["grotesqqque", "fool-night"]);
  // Ya se pueden mostrar.
  expect(onPendienteRead).toHaveBeenCalledTimes(1);
});

test("si AnimeAV1 la pide con ellos es que no responde: no se le ofrece a nadie, y esperan a la siguiente", async () => {
  const { api, site, visited, sitios } = await open({ slugs: [] }, ({ api, site }) => {
    api.porLeer = [enAnimeav1("grotesqqque"), enAnimeav1("fool-night")];
    site.respond = (name) => (name === home ? site.normal(name) : verificationPage);
  });
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  expect(api.uploads).toEqual([]);
  expect(site.notifications).toBe(0);
  // Su inicio se lee: no está caído.
  expect(sitios.isDown("animeav1")).toBe(false);
  expect(visited.some((name) => name.startsWith("jkanime"))).toBe(false);

  site.respond = site.normal;
  await advance(4 * hour);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["grotesqqque", "fool-night"]);
});

test("si AnimeAV1 no trae ninguno, los Últimos agregados se guardan igual y lee los que ya faltaban", async () => {
  const { api } = await open({ slugs: [] }, ({ api, site }) => {
    // De una lista anterior: hace falta para saber desde cuándo es nuevo.
    api.porLeer = [enAnimeav1("grotesqqque")];
    site.respond = (name) => {
      const { html } = site.normal(name);
      return { status: 200, html: html.replace("latestMedia:", "otra:") };
    };
  });
  await advance(minute);

  expect(api.ultimos[0]).toHaveLength(20);
  expect(api.nuevos).toEqual([[]]);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["grotesqqque"]);
  expect(api.ends).toEqual(["completed"]);
});

const down = { status: 503, html: "" };
/** Los que publican su Episodio 1 en el inicio de jkanime. */
const nuevosDeJkanime = [
  "zhen-hun-jie-5th-season",
  "luo-xiaohei-zhanji-xueqian-pian",
  "jian-wangchao-2",
];
const slugsOf = (nuevos: { slug: string }[] = []) => nuevos.map(({ slug }) => slug);

test("con AnimeAV1 caído son los que publican ahí su Episodio 1, y solo se leen los que pide la API", async () => {
  const { api, visited } = await open(
    { slugs: ["bleach"], enLosDos: ["bleach"] },
    ({ api, site }) => {
      site.respond = () => down;
      api.porLeer = [enJkanime("jian-wangchao-2")];
    },
  );
  await advance(minute);

  expect(api.nuevos).toHaveLength(1);
  expect(api.nuevos[0]?.every(({ sitio }) => sitio === "jkanime")).toBe(true);
  expect(slugsOf(api.nuevos[0])).toEqual(nuevosDeJkanime);
  // Al final, después de los que alguien sigue.
  expect(visited).toEqual([
    ...[`AnimeAV1: ${home}`, `jkanime: ${home}`, "jkanime: bleach", "jkanime: jian-wangchao-2"],
  ]);
  expect(api.ends).toEqual(["completed"]);
});

test("mientras AnimeAV1 funcione no se visita jkanime, aunque antes los trajera de ahí", async () => {
  const { api, site, jkanime } = await open({ slugs: ["bleach"] }, ({ site }) => {
    site.respond = () => down;
  });
  await advance(minute);
  expect(slugsOf(api.nuevos[0])).toEqual(nuevosDeJkanime);
  const { length } = jkanime.visits;

  site.respond = site.normal;
  api.porLeer = [enAnimeav1("grotesqqque")];
  await advance(9 * hour);
  expect(api.ends).toEqual(["completed", "completed", "completed"]);
  const despues = api.nuevos.slice(1).flat();
  expect(despues.every(({ sitio }) => sitio === "animeav1")).toBe(true);
  expect(jkanime.visits).toHaveLength(length);
  expect(jkanime.notifications).toBe(0);
});

test("si jkanime pide la verificación se espera la de siempre, con un solo aviso, y al pasarla los trae", async () => {
  const { api, jkanime } = await open({ slugs: [] }, ({ api, site, jkanime }) => {
    site.respond = () => down;
    jkanime.respond = () => verificationPage;
    api.porLeer = [enJkanime("jian-wangchao-2")];
  });
  await advance(9 * minute);
  expect(api.nuevos).toEqual([]);
  expect(jkanime.notifications).toBe(1);

  jkanime.solve();
  await advance(minute);
  expect(slugsOf(api.nuevos[0])).toEqual(nuevosDeJkanime);
  expect(api.uploads.map(([slug]) => slug)).toEqual(["jian-wangchao-2"]);
  expect(api.ends).toEqual(["completed"]);
  expect(jkanime.notifications).toBe(1);
});

test("si nadie la pasa los trae la siguiente Revisión que se pueda hacer, sin volver a avisar", async () => {
  const { api, jkanime } = await open({ slugs: [] }, ({ site, jkanime }) => {
    site.respond = () => down;
    jkanime.respond = () => verificationPage;
  });
  await advance(40 * minute);
  expect(api.ends).not.toContain("completed");
  expect(api.nuevos).toEqual([]);
  expect(jkanime.notifications).toBe(1);

  jkanime.solve();
  await advance(minute);
  expect(slugsOf(api.nuevos[0])).toEqual(nuevosDeJkanime);
  expect(api.ends.at(-1)).toBe("completed");
  expect(jkanime.notifications).toBe(1);
});

test.each([
  ["AnimeAV1 no responde", down],
  ["AnimeAV1 pide la suya, y es libre", verificationPage],
])(
  "si la verificación caduca justo con ellos la Revisión se completa, y al pasarla se leen (%s)",
  async (_case, page) => {
    const { api, site, jkanime, onPendienteRead } = await open(
      { slugs: [] },
      ({ api, site, jkanime }) => {
        site.respond = () => page;
        jkanime.respond = (name) => (name === home ? jkanime.normal(name) : verificationPage);
        api.porLeer = [enJkanime("zhen-hun-jie-5th-season"), enJkanime("jian-wangchao-2")];
      },
    );
    await advance(minute);
    expect(slugsOf(api.nuevos[0])).toEqual(nuevosDeJkanime);
    expect(api.ends).toEqual(["completed"]);
    expect(api.uploads).toEqual([]);
    expect({ animeav1: site.notifications, jkanime: jkanime.notifications }).toEqual({
      ...{ animeav1: 0, jkanime: 1 },
    });

    jkanime.pass();
    await advance(minute);
    expect(api.lateUploads.map(([slug]) => slug)).toEqual([
      ...["zhen-hun-jie-5th-season", "jian-wangchao-2"],
    ]);
    expect(onPendienteRead).toHaveBeenCalledTimes(1);
  },
);
