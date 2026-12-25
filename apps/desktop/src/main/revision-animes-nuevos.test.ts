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

test("si AnimeAV1 pide la verificación con ellos no la espera, y al pasarla los lee", async () => {
  const { api, site, onPendienteRead } = await open({ slugs: [] }, ({ api, site }) => {
    api.porLeer = [enAnimeav1("grotesqqque"), enAnimeav1("fool-night")];
    site.respond = (name) => (name === home ? site.normal(name) : verificationPage);
  });
  await advance(minute);
  expect(api.ends).toEqual(["completed"]);
  expect(api.uploads).toEqual([]);
  expect(onPendienteRead).not.toHaveBeenCalled();

  site.pass();
  await advance(minute);
  expect(api.lateUploads.map(([slug]) => slug)).toEqual(["grotesqqque", "fool-night"]);
  // Ya se pueden mostrar.
  expect(onPendienteRead).toHaveBeenCalledTimes(1);
});

test("si AnimeAV1 no trae ninguno, los Últimos agregados se guardan igual y no pregunta nada", async () => {
  const { api } = await open({ slugs: [] }, ({ site }) => {
    site.respond = (name) => {
      const { html } = site.normal(name);
      return { status: 200, html: html.replace("latestMedia:", "otra:") };
    };
  });
  await advance(minute);

  expect(api.ultimos[0]).toHaveLength(20);
  expect(api.nuevos).toEqual([[]]);
  expect(api.names()).not.toContain("GET /revision/animes-nuevos");
  expect(api.ends).toEqual(["completed"]);
});

test("si la Revisión la lleva jkanime, no trae ninguno", async () => {
  const { api } = await open({ slugs: [] }, ({ site }) => {
    site.respond = () => ({ status: 503, html: "" });
  });
  await advance(minute);

  expect(api.nuevos).toEqual([[]]);
  expect(api.ends).toEqual(["completed"]);
});
