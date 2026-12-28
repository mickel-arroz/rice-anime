import { expect, test } from "vitest";
import { createTestApi } from "./testing.ts";
import {
  ago,
  alta,
  day,
  hour,
  open as openRevisor,
  openAfter as openRevisorAfter,
  prepareClock,
  ultimo,
  waitToRevise,
} from "./testing-animes-nuevos.ts";
import { type TestApi, upTo, wait } from "./testing-fichas.ts";

/*
 * Los Animes nuevos con los dos Sitios: los que estrenan en jkanime mientras AnimeAV1 no está disponible, y
 * que un mismo Anime salga una sola vez.
 */

prepareClock();

const cover = (slug: string) => `https://cdn.jkdesa.com/assets/images/animes/image/${slug}.jpg`;

/** Un Anime que publica Episodios en jkanime. Si uno es el 1, ahí es nuevo. */
interface EnJkanime {
  slug: string;
  title?: string;
  episodios?: number[];
}

const conJkanime = (pc: Awaited<ReturnType<typeof openRevisor>>) => ({
  ...pc,
  /** Una Revisión entera con AnimeAV1 caído: lo que trae el inicio de jkanime, que no dice fechas. */
  async reviseEnJkanime(...nuevos: EnJkanime[]) {
    const deJkanime = nuevos.map(({ slug, title = slug.toUpperCase(), episodios = [1] }) => ({
      ...{ sitio: "jkanime", slug, title },
      episodios,
    }));
    await pc.take();
    const status = await pc.upload(
      deJkanime
        .filter(({ episodios }) => episodios.includes(1))
        .map(({ episodios: _, ...anime }) => ({ ...anime, imageUrl: cover(anime.slug) })),
      deJkanime.flatMap(({ episodios, ...anime }) =>
        episodios.map((number) => ({ ...anime, number, imageUrl: null })),
      ),
    );
    expect(status).toBe(204);
    await pc.end();
  },
  /** Los que ve, cada uno con todas sus Fichas: "animeav1/karin + jkanime/karin". */
  async animes() {
    return (await pc.nuevos()).map(({ fichas }) =>
      fichas.map(({ sitio, slug }) => `${sitio}/${slug}`).join(" + "),
    );
  },
});

const open = async (api: TestApi) => conJkanime(await openRevisor(api));
const openAfter = async (api: TestApi, ms: number) => conJkanime(await openRevisorAfter(api, ms));

test("el que estrena en jkanime sale 7 días desde que se detectó, y verlo otra vez no lo alarga", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  const since = ago(0);
  await pc.reviseEnJkanime({ slug: "karin", title: "Karin" });
  expect(await pc.nuevos()).toEqual([
    {
      ...{ sitio: "jkanime", slug: "karin", title: "Karin", imageUrl: cover("karin"), since },
      fichas: [{ sitio: "jkanime", slug: "karin" }],
    },
  ]);

  wait(4 * hour);
  await pc.reviseEnJkanime({ slug: "karin", title: "Karin", episodios: [1, 2] });
  expect(await pc.nuevos()).toMatchObject([{ slug: "karin", since }]);

  const later = await openAfter(api, 7 * day - 4 * hour);
  expect(await later.animes()).toEqual(["jkanime/karin"]);
  wait(1);
  expect(await later.animes()).toEqual([]);
});

test("también cuenta si jkanime publica la temporada entera de golpe, y no si solo publica otros", async () => {
  const pc = await open(await createTestApi());
  await pc.reviseEnJkanime(
    { slug: "entera", episodios: upTo(12) },
    { slug: "en-emision", episodios: [12] },
  );
  expect(await pc.animes()).toEqual(["jkanime/entera"]);
});

test("con AnimeAV1 otra vez, la Revisión no pide leer ninguna Ficha de jkanime", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  // De ese no se supo su carátula.
  const karin = { sitio: "jkanime", slug: "karin", title: "Karin", imageUrl: null };
  await pc.upload([karin], [{ ...karin, number: 1 }]);
  expect(await pc.porLeer()).toEqual(["karin"]);
  await pc.end();

  waitToRevise();
  await pc.take();
  await pc.upload([alta("bleach")]);
  expect(await pc.porLeer()).toEqual(["bleach"]);
});

test.each([
  ["primero estaba en AnimeAV1", 3 * day, day, 3 * day],
  ["primero salió en jkanime", day, 3 * day, 3 * day],
])(
  "dos Fichas emparejadas son un solo Anime, con los datos de AnimeAV1 y la fecha más antigua (%s)",
  async (_case, enAnimeav1, enJkanime, oldest) => {
    const pc = await open(await createTestApi());
    const start = Date.now();
    await pc.reviseEnJkanime({ slug: "karin-jk", title: "KARIN" });
    wait(enJkanime);
    const nuevo = alta("karin", { addedAt: ago(enAnimeav1) });
    await pc.revise([nuevo]);
    await pc.publish("jkanime/karin-jk", [1], "KARIN");
    expect(await pc.pair("animeav1/karin", "jkanime/karin-jk")).toBe("paired");

    const { sitio, slug, title, imageUrl, tipo } = nuevo;
    expect(await pc.nuevos()).toEqual([
      {
        ...{ sitio, slug, title, imageUrl, tipo, episodioCount: 1 },
        since: new Date(start + enJkanime - oldest).toISOString(),
        fichas: [
          { sitio: "animeav1", slug: "karin" },
          { sitio: "jkanime", slug: "karin-jk" },
        ],
      },
    ]);
  },
);

test("dice cuántos Episodios tiene, y cuenta una vez el que está en sus dos Fichas, emparejadas o no", async () => {
  const pc = await open(await createTestApi());
  await pc.revise([alta("karin")], [1, 2, 4]);
  const counts = async () => (await pc.nuevos()).map(({ episodioCount }) => episodioCount);
  expect(await counts()).toEqual([3]);

  // Aquí falta el 2, y hay otros dos: uno de ellos, especial.
  await pc.publish("jkanime/karin", [1, 3, 3.5, 4], "KARIN");
  expect(await pc.animes()).toEqual(["animeav1/karin + jkanime/karin"]);
  expect(await counts()).toEqual([5]);

  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  expect(await counts()).toEqual([5]);
});

test("sin haber leído la lista de ninguna de sus Fichas, no dice cuántos Episodios tiene", async () => {
  const pc = await open(await createTestApi());
  // En los Últimos agregados salieron el 1 y el 3: puede tener más.
  await pc.reviseEnJkanime({ slug: "karin", title: "Karin", episodios: [1, 3] });
  const [anime] = await pc.nuevos();
  expect(anime).toMatchObject({ slug: "karin" });
  expect(anime).not.toHaveProperty("episodioCount");

  await pc.publish("jkanime/karin", upTo(3));
  expect(await pc.nuevos()).toMatchObject([{ slug: "karin", episodioCount: 3 }]);
});

test("anunciado en AnimeAV1 sin Episodios, cuenta desde que estrena en jkanime", async () => {
  const pc = await open(await createTestApi());
  const anunciado = alta("karin", { addedAt: ago(30 * day) });
  await pc.revise([anunciado], []);
  wait(day);
  await pc.reviseEnJkanime({ slug: "karin" });
  const since = ago(0);
  const expected = [{ sitio: "animeav1", slug: "karin", since, fichas: [{}, {}] }];
  expect(await pc.nuevos()).toMatchObject(expected);

  // Cuando sale también ahí, no empieza otra vez.
  wait(day);
  await pc.revise([anunciado]);
  expect(await pc.nuevos()).toMatchObject(expected);
});

test("emparejarlas después no lo duplica ni reinicia su fecha", async () => {
  const pc = await open(await createTestApi());
  const since = ago(0);
  await pc.reviseEnJkanime({ slug: "karin" });
  wait(day);
  await pc.revise([alta("karin", { addedAt: ago(0) })]);
  await pc.publish("jkanime/karin", [1], "KARIN");
  const fichas = [
    { sitio: "animeav1", slug: "karin" },
    { sitio: "jkanime", slug: "karin" },
  ];
  const expected = [{ ...fichas[0], since, fichas }];
  expect(await pc.nuevos()).toMatchObject(expected);

  wait(hour);
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  expect(await pc.nuevos()).toMatchObject(expected);
});

test("las que un Usuario separa a mano son dos Animes para él, aunque se llamen igual, y uno para los demás", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.reviseEnJkanime({ slug: "karin" });
  waitToRevise();
  await ana.revise([alta("karin")]);
  await ana.publish("jkanime/karin", [1], "KARIN");
  await ana.publish("jkanime/otro", [1], "Otro");
  expect(await ana.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  const juntas = ["animeav1/karin + jkanime/karin"];
  const separadas = ["jkanime/karin", "animeav1/karin"];

  // La quita.
  expect(await ana.choose("animeav1/karin", "jkanime")).toBe(200);
  expect(await ana.animes()).toEqual(separadas);
  expect(await beto.animes()).toEqual(juntas);
  // La cambia por otra.
  expect(await ana.choose("animeav1/karin", "jkanime/otro")).toBe(200);
  expect(await ana.animes()).toEqual(["jkanime/karin", "animeav1/karin + jkanime/otro"]);
  expect(await beto.animes()).toEqual(juntas);
  // La vuelve a poner.
  expect(await ana.choose("animeav1/karin", "jkanime/karin")).toBe(200);
  expect(await ana.animes()).toEqual(juntas);
  // Y la quita desde la otra.
  expect(await ana.choose("jkanime/karin", "animeav1")).toBe(200);
  expect(await ana.animes()).toEqual(separadas);
});

test("lo que un Usuario hace con una de las que separó no vale para la otra", async () => {
  const pc = await open(await createTestApi());
  await pc.reviseEnJkanime({ slug: "karin" });
  waitToRevise();
  await pc.revise([alta("karin")]);
  // Nunca se emparejaron: solo se llaman igual, y dice que ahí no está.
  expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);

  await pc.follow("jkanime/karin");
  expect(await pc.animes()).toEqual(["animeav1/karin"]);
  await pc.unfollow("jkanime/karin");
  const fichas = [{ sitio: "jkanime", slug: "karin" }];
  await pc.send("PUT", "/animes-nuevos/descartes", { fichas, isDiscarded: true });
  expect(await pc.animes()).toEqual(["animeav1/karin"]);
});

test("el que ya estaba no le quita lo nuevo al que un Usuario separó de él", async () => {
  const api = await createTestApi();
  await (await open(api)).publish("jkanime/karin", [1], "Karin");
  const pc = await openAfter(api, 20 * day);
  await pc.revise([alta("karin")]);
  expect(await pc.pair("animeav1/karin", "jkanime/karin")).toBe("paired");
  expect(await pc.animes()).toEqual([]);

  expect(await pc.choose("animeav1/karin", "jkanime")).toBe(200);
  expect(await pc.animes()).toEqual(["animeav1/karin"]);
});

test("seguirlo por cualquiera de sus Fichas lo quita, estén emparejadas o no", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.reviseEnJkanime({ slug: "karin" }, { slug: "bleach-jk", title: "Bleach" });
  waitToRevise();
  await ana.revise([alta("karin"), alta("bleach")]);
  await ana.publish("jkanime/bleach-jk", [1], "Bleach");
  expect(await ana.pair("animeav1/bleach", "jkanime/bleach-jk")).toBe("paired");
  const todos = ["animeav1/bleach + jkanime/bleach-jk", "animeav1/karin + jkanime/karin"];
  expect(await ana.animes()).toEqual(todos);

  for (const ficha of ["animeav1/karin", "jkanime/karin"]) {
    await ana.follow(ficha);
    expect(await ana.animes()).toEqual([todos[0]]);
    await ana.unfollow(ficha);
  }
  for (const ficha of ["animeav1/bleach", "jkanime/bleach-jk"]) {
    await ana.follow(ficha);
    expect(await ana.animes()).toEqual([todos[1]]);
    await ana.unfollow(ficha);
  }
  expect(await ana.animes()).toEqual(todos);
  expect(await beto.animes()).toEqual(todos);
});

test("sin emparejar se juntan por su slug o su título, sin emparejarlos en la base", async () => {
  const pc = await open(await createTestApi());
  await pc.reviseEnJkanime(
    { slug: "karin", title: "Chibi Vampire" },
    { slug: "demons-crest-tv", title: "Demons’ Crést" },
  );
  waitToRevise();
  await pc.revise([
    alta("karin", { addedAt: ago(day) }),
    alta("demons-crest", { title: "Demons' Crest", addedAt: ago(2 * day) }),
  ]);
  await pc.publish("animeav1/demons-crest", [1], "Demons' Crest");

  expect(await pc.nuevos()).toMatchObject([
    { sitio: "animeav1", slug: "karin", title: "KARIN" },
    { sitio: "animeav1", slug: "demons-crest", title: "Demons' Crest" },
  ]);
  expect(await pc.animes()).toEqual([
    "animeav1/karin + jkanime/karin",
    "animeav1/demons-crest + jkanime/demons-crest-tv",
  ]);
  expect((await pc.fichas("animeav1/karin")).map(({ estado }) => estado)).toEqual([
    "own",
    "pending",
  ]);
});

test("dos temporadas distintas no se juntan, aunque solo cambie un signo", async () => {
  const pc = await open(await createTestApi());
  const temporadas = [
    ["k-on", "K-On!", "k-on-2nd-season", "K-On!!"],
    ["gintama", "Gintama", "gintama-2011", "Gintama'"],
    ["karin", "Karin", "karin-2nd-season", "Karin 2nd Season"],
  ] as const;
  await pc.reviseEnJkanime(...temporadas.map(([, , slug, title]) => ({ slug, title })));
  waitToRevise();
  await pc.revise(temporadas.map(([slug, title]) => alta(slug, { title })));
  for (const [slug, title] of temporadas) await pc.publish(`animeav1/${slug}`, [1], title);

  expect((await pc.animes()).sort()).toEqual(
    temporadas.flatMap(([a, , b]) => [`animeav1/${a}`, `jkanime/${b}`]).sort(),
  );
});

test("si dos de un Sitio se llaman igual no se elige uno, salvo por su slug", async () => {
  const pc = await open(await createTestApi());
  await pc.reviseEnJkanime(
    { slug: "ranma-tv", title: "Ranma" },
    { slug: "fruits-2", title: "Fruits" },
  );
  waitToRevise();
  const nuevos = ["ranma-1", "ranma-2", "fruits-1", "fruits-2"];
  await pc.revise(nuevos.map((slug) => alta(slug)));
  for (const slug of nuevos) {
    await pc.publish(`animeav1/${slug}`, [1], slug.startsWith("ranma") ? "Ranma" : "Fruits");
  }

  expect((await pc.animes()).sort()).toEqual([
    ...["animeav1/fruits-1", "animeav1/fruits-2 + jkanime/fruits-2"],
    ...["animeav1/ranma-1", "animeav1/ranma-2", "jkanime/ranma-tv"],
  ]);
});

test.each([
  ["en jkanime", "jkanime/karin", "KARIN"],
  ["en AnimeAV1, con el mismo slug", "animeav1/karin", "Chibi Vampire"],
  ["en AnimeAV1, con el mismo título", "animeav1/chibi-vampire", "Karin"],
])(
  "el que ya estaba en el Catálogo con Episodios no es nuevo porque jkanime publique su Episodio 1 (%s)",
  async (_case, ficha, title) => {
    const api = await createTestApi();
    // Sin el 1: es el que llega ahora.
    await (await open(api)).publish(ficha, [2, 3, 4], title);
    const pc = await openAfter(api, 20 * day);
    await pc.reviseEnJkanime({ slug: "karin" }, { slug: "bleach" });

    expect(await pc.animes()).toEqual(["jkanime/bleach"]);
  },
);

test("tampoco si lo que ya estaba es su otra Ficha, emparejada", async () => {
  const api = await createTestApi();
  const before = await open(api);
  await before.publish("animeav1/chibi-vampire", [1], "Karin");
  const pc = await openAfter(api, 20 * day);
  await pc.reviseEnJkanime({ slug: "karin", title: "Karin" });
  await pc.publish("jkanime/karin", [1]);
  expect(await pc.pair("jkanime/karin", "animeav1/chibi-vampire")).toBe("paired");

  expect(await pc.animes()).toEqual([]);
});

test("el que solo se conoce por abrir su Detalle no sale, aunque sea de otro Sitio", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("animeav1/monster", upTo(74), "Monster");
  await pc.reviseEnJkanime({ slug: "karin" });
  expect(await pc.animes()).toEqual(["jkanime/karin"]);
});

test("lo que un Usuario corrige a mano no cambia lo que ven los demás", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.reviseEnJkanime({ slug: "chibi-vampire" });
  waitToRevise();
  await ana.revise([alta("karin")]);
  expect(await ana.choose("animeav1/karin", "jkanime/chibi-vampire")).toBe(200);

  expect(await ana.animes()).toEqual(["animeav1/karin + jkanime/chibi-vampire"]);
  expect((await beto.animes()).sort()).toEqual(["animeav1/karin", "jkanime/chibi-vampire"]);
});

test("el Episodio 1 que llega por los Últimos agregados de AnimeAV1 sigue sin bastar", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  await pc.upload([], [ultimo("karin", 1)]);
  await pc.end();
  expect(await pc.nuevos()).toEqual([]);
});
