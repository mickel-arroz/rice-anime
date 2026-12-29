import type { FichaPorRevisar } from "@rice-anime/shared";
import { expect, test } from "vitest";
import { createTestApi } from "./testing.ts";
import {
  ago,
  alta,
  day,
  hour,
  minute,
  open,
  openAfter,
  prepareClock,
  ultimo,
  waitToRevise,
} from "./testing-animes-nuevos.ts";
import { upTo, wait } from "./testing-fichas.ts";

prepareClock();

test("los Animes que un Sitio acaba de añadir los ve cualquier Usuario, del más nuevo al más antiguo", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  expect(await beto.nuevos()).toEqual([]);

  const [karin, bleach] = [
    alta("karin", { addedAt: ago(3 * day) }),
    alta("bleach", { addedAt: ago(day) }),
  ];
  await ana.revise([karin, bleach]);

  expect(await beto.nuevos()).toEqual(
    [bleach, karin].map(({ sitio, slug, title, imageUrl, tipo, addedAt }) => ({
      ...{ sitio, slug, title, imageUrl, tipo, since: addedAt, episodioCount: 1 },
      fichas: [{ sitio, slug }],
    })),
  );
});

test("dura 7 días desde que su Sitio lo añadió, con el reloj de la API", async () => {
  const pc = await open(await createTestApi());
  await pc.revise([alta("karin", { addedAt: ago(7 * day - minute) })]);
  expect(await pc.slugs()).toEqual(["karin"]);

  wait(minute);
  expect(await pc.slugs()).toEqual(["karin"]);
  wait(1);
  expect(await pc.slugs()).toEqual([]);
});

test("el que se añadió hace más de 7 días no entra, y una fecha futura cuenta como la de ahora", async () => {
  const pc = await open(await createTestApi());
  const now = ago(0);
  await pc.revise([
    alta("viejo", { addedAt: ago(7 * day + 1) }),
    alta("hace-meses", { addedAt: "2026-10-07T12:34:28.884Z" }),
    alta("adelantado", { addedAt: ago(-30 * day) }),
  ]);

  expect(await pc.nuevos()).toMatchObject([{ slug: "adelantado", since: now }]);
  // Leerlo otra vez cuando ya pasó un rato no lo alarga.
  wait(2 * day);
  await pc.revise([alta("adelantado", { addedAt: ago(-28 * day) })]);
  expect(await pc.nuevos()).toMatchObject([{ slug: "adelantado", since: now }]);
});

test("el que todavía no tiene Episodios no sale, y vale cualquiera, empiece por el que empiece", async () => {
  const pc = await open(await createTestApi());
  await pc.revise([alta("anunciado")], []);
  waitToRevise();
  await pc.revise([alta("segunda-temporada")], [13]);
  waitToRevise();
  await pc.revise([alta("especial")], [0.5]);

  expect((await pc.slugs()).sort()).toEqual(["especial", "segunda-temporada"]);
});

test("también sale si su Episodio solo se conoce por los Últimos agregados", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  const nuevo = alta("karin");
  // Se publicó hace menos de media hora: para verlo no se espera.
  await pc.upload([nuevo], [ultimo("karin", 1, { publishedAt: ago(5 * minute) })]);

  expect(await pc.nuevos()).toMatchObject([{ slug: "karin", imageUrl: nuevo.imageUrl }]);
  // Al seguirlo, ese Episodio espera en la Cola lo que falta.
  await pc.follow("animeav1/karin");
  const cola = await pc.read<{ episodios: object[] }[]>("/descargas");
  expect(cola[0]?.episodios).toMatchObject([{ number: 1, readyAt: ago(-25 * minute) }]);
});

test("si se vio sin Episodios, cuenta desde que se detecta el primero, y dura sus 7 días completos", async () => {
  const api = await createTestApi();
  const addedAt = ago(day);
  await (await open(api)).revise([alta("anunciado", { addedAt })], []);
  const pc = await openAfter(api, 20 * day);
  await pc.revise([alta("anunciado", { addedAt })], []);
  expect(await pc.nuevos()).toEqual([]);

  wait(4 * hour);
  await pc.revise([alta("anunciado", { addedAt })]);
  expect(await pc.nuevos()).toMatchObject([{ slug: "anunciado", since: ago(0) }]);

  const later = await openAfter(api, 7 * day);
  expect(await later.slugs()).toEqual(["anunciado"]);
  wait(1);
  expect(await later.slugs()).toEqual([]);
});

test("visto sin Episodios, cuentan desde el primero aunque lleguen varios de golpe, y otro no reinicia el plazo", async () => {
  const pc = await open(await createTestApi());
  const nuevos = [alta("anunciado", { addedAt: ago(30 * day) })];
  await pc.revise(nuevos, []);
  wait(day);
  await pc.revise(nuevos, upTo(12));
  const since = ago(0);

  wait(3 * day);
  await pc.revise(nuevos, [0.5, ...upTo(13)]);
  expect(await pc.nuevos()).toMatchObject([{ slug: "anunciado", since }]);
});

test("el que ya salió de la lista entra cuando un Episodio suyo aparece en los Últimos agregados", async () => {
  const pc = await open(await createTestApi());
  await pc.revise([alta("anunciado", { addedAt: ago(30 * day) })], []);
  waitToRevise();
  await pc.take();
  await pc.upload([alta("otro")]);
  expect(await pc.porLeer()).toEqual(["otro"]);
  await pc.end();
  expect(await pc.nuevos()).toEqual([]);

  waitToRevise();
  await pc.take();
  await pc.upload([], [ultimo("anunciado", 1, { publishedAt: ago(hour) })]);
  expect(await pc.nuevos()).toMatchObject([{ slug: "anunciado", since: ago(0) }]);
  // Ya se sabe todo lo que hace falta: no hay que leerlo.
  expect(await pc.porLeer()).toEqual([]);
});

test("visto por primera vez con su primer Episodio en los Últimos agregados, cuenta desde que se publicó", async () => {
  const api = await createTestApi();
  const pc = await open(api);
  const publishedAt = ago(2 * hour);
  const anunciado = alta("anunciado", { addedAt: ago(30 * day) });
  const recienAnadido = alta("recien-anadido", { addedAt: ago(hour) });
  await pc.take();
  await pc.upload(
    [anunciado, recienAnadido, alta("adelantado", { addedAt: ago(30 * day) })],
    [
      ultimo("anunciado", 1, { publishedAt }),
      // Se publicó antes de la fecha del Anime: vale la del Anime.
      ultimo("recien-anadido", 1, { publishedAt }),
      ultimo("adelantado", 1, { publishedAt: ago(-day) }),
    ],
  );
  await pc.end();
  expect(await pc.nuevos()).toMatchObject([
    { slug: "adelantado", since: ago(0) },
    { slug: "recien-anadido", since: recienAnadido.addedAt },
    { slug: "anunciado", since: publishedAt },
  ]);

  // Ni otro Episodio, ni leer su Ficha, le cambian la fecha.
  wait(day);
  await pc.take();
  await pc.upload(
    [anunciado],
    [
      ultimo("anunciado", 2, { publishedAt: ago(hour) }),
      ultimo("anunciado", 0.5, { publishedAt: ago(hour) }),
    ],
  );
  await pc.readFicha("anunciado", [0.5, 1, 2, 3]);
  await pc.end();
  expect((await pc.nuevos()).at(-1)).toMatchObject({ slug: "anunciado", since: publishedAt });

  const later = await openAfter(api, 6 * day - 2 * hour);
  expect(await later.slugs()).toContain("anunciado");
  wait(1);
  expect(await later.slugs()).not.toContain("anunciado");
});

test("si no se sabe si el de los Últimos agregados es el primero, se lee su Ficha una vez", async () => {
  const pc = await open(await createTestApi());
  const publishedAt = ago(hour);
  const nuevos = ["segunda-temporada", "a-medias"].map((slug) =>
    alta(slug, { addedAt: ago(60 * day) }),
  );
  const ultimos = nuevos.map(({ slug }) => ultimo(slug, 13, { publishedAt }));
  await pc.take();
  await pc.upload(nuevos, ultimos);
  // Hasta leerla no se da por nuevo.
  expect(await pc.nuevos()).toEqual([]);
  expect((await pc.porLeer()).sort()).toEqual(["a-medias", "segunda-temporada"]);

  await pc.readFicha("segunda-temporada", [13]);
  await pc.readFicha("a-medias", upTo(13));
  expect(await pc.nuevos()).toMatchObject([{ slug: "segunda-temporada", since: publishedAt }]);
  expect(await pc.porLeer()).toEqual([]);
  await pc.end();
  waitToRevise();
  await pc.take();
  await pc.upload(nuevos, ultimos);
  expect(await pc.porLeer()).toEqual([]);
});

test("también cuenta como verlo sin Episodios leerlo tarde, sin el candado", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  await pc.upload([alta("anunciado", { addedAt: ago(30 * day) })]);
  await pc.end();
  // AnimeAV1 pedía la verificación: su Ficha se lee al pasarla.
  await pc.publish("animeav1/anunciado", []);

  wait(day);
  await pc.publish("animeav1/anunciado", [1]);
  expect(await pc.nuevos()).toMatchObject([{ slug: "anunciado", since: ago(0) }]);
});

test("una lectura que falla o que no llegó al final no cuenta como verlo sin Episodios", async () => {
  const pc = await open(await createTestApi());
  const nuevos = [alta("sin-leer"), alta("a-medias")].map((one) => ({
    ...one,
    addedAt: ago(30 * day),
  }));
  await pc.take();
  await pc.upload(nuevos);
  const parte = {
    title: "A",
    imageUrl: null,
    description: null,
    tipo: null,
    estado: null,
    episodios: [],
  };
  expect((await pc.send("PUT", "/revision/fichas/animeav1/a-medias", parte)).status).toBe(204);
  await pc.end();

  waitToRevise();
  await pc.revise(nuevos, upTo(3));
  expect(await pc.nuevos()).toEqual([]);
});

test("abrir el Detalle de uno anunciado no lo hace nuevo, ni le quita sus 7 días", async () => {
  const pc = await open(await createTestApi());
  const addedAt = ago(30 * day);
  // Abierto antes de la primera Revisión: sin Episodios, o ya con el primero.
  await pc.publish("animeav1/antiguo", []);
  await pc.publish("animeav1/anunciado", [1]);
  await pc.revise([alta("visto-vacio", { addedAt })], []);
  waitToRevise();
  await pc.take();
  const publishedAt = ago(hour);
  await pc.upload(
    ["antiguo", "anunciado"].map((slug) => alta(slug, { addedAt })),
    [ultimo("antiguo", 9, { publishedAt }), ultimo("anunciado", 1, { publishedAt })],
  );
  expect(await pc.porLeer()).toEqual(["antiguo", "anunciado"]);
  await pc.readFicha("antiguo", upTo(9));
  await pc.end();
  expect(await pc.nuevos()).toMatchObject([{ slug: "anunciado", since: publishedAt }]);

  // El que una Revisión vio vacío cuenta desde que el Detalle encuentra su Episodio.
  wait(day);
  await pc.publish("animeav1/visto-vacio", []);
  await pc.publish("animeav1/visto-vacio", [1]);
  expect(await pc.nuevos()).toMatchObject([
    { slug: "visto-vacio", since: ago(0) },
    { slug: "anunciado", since: publishedAt },
  ]);
});

test("abrir el Detalle de un Anime antiguo no lo hace nuevo, aunque el Catálogo no lo tuviera", async () => {
  const pc = await open(await createTestApi());
  await pc.publish("animeav1/monster", upTo(74), "Monster");
  await pc.publish("jkanime/monster", upTo(74), "Monster");
  expect(await pc.nuevos()).toEqual([]);

  // Tampoco lo cambia de fecha si es de los de la lista.
  await pc.revise([alta("karin", { addedAt: ago(6 * day) })]);
  wait(2 * day);
  await pc.publish("animeav1/karin", upTo(2));
  expect(await pc.nuevos()).toEqual([]);
});

test("una Revisión no borra los de la anterior ni les cambia la fecha", async () => {
  const pc = await open(await createTestApi());
  const [karin, bleach] = [alta("karin", { addedAt: ago(2 * day) }), alta("bleach")];
  await pc.revise([karin]);

  wait(4 * hour);
  await pc.revise([bleach]);
  expect(await pc.slugs()).toEqual(["bleach", "karin"]);
  // Aunque su Sitio diga ahora otra, y también si no trae ninguno.
  waitToRevise();
  await pc.revise([{ ...karin, addedAt: ago(0) }]);
  waitToRevise();
  await pc.revise([]);
  expect(await pc.nuevos()).toMatchObject([
    { slug: "bleach", since: bleach.addedAt },
    { slug: "karin", since: karin.addedAt },
  ]);
});

test("al seguirlo deja de salir solo para ese Usuario, y al dejar de seguirlo vuelve", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  await ana.revise([alta("karin")]);

  await ana.follow("animeav1/karin");
  expect(await ana.slugs()).toEqual([]);
  expect(await beto.slugs()).toEqual(["karin"]);

  await ana.unfollow("animeav1/karin");
  expect(await ana.slugs()).toEqual(["karin"]);
});

test("un Visto que no se sigue sigue saliendo", async () => {
  const pc = await open(await createTestApi());
  await pc.revise([alta("karin")]);
  await pc.send("PUT", "/fichas/animeav1/karin", {
    ...{ title: "karin", description: null, imageUrl: null, tipo: "series", estado: "finished" },
    ...{ episodios: [{ number: 1 }], listed: { count: 1, last: 1 } },
  });
  await pc.follow("animeav1/karin");
  expect(await pc.slugs()).toEqual([]);

  const { status } = await pc.send("PUT", "/vistos/animeav1/karin", { calificacion: 4 });
  expect(status).toBe(200);
  expect(await pc.slugs()).toEqual(["karin"]);
});

test("dice todas las Fichas del Anime, y seguirlo por cualquiera lo quita", async () => {
  const pc = await open(await createTestApi());
  await pc.revise([alta("karin")]);
  await pc.publish("jkanime/karin", [1], "KARIN");
  await pc.pair("animeav1/karin", "jkanime/karin");

  expect(await pc.nuevos()).toMatchObject([
    {
      ...{ sitio: "animeav1", slug: "karin" },
      fichas: [
        { sitio: "animeav1", slug: "karin" },
        { sitio: "jkanime", slug: "karin" },
      ],
    },
  ]);
  await pc.follow("jkanime/karin");
  expect(await pc.nuevos()).toEqual([]);
});

test("de uno que está en las dos listas del inicio valen el título y la carátula de la de recién añadidos", async () => {
  const pc = await open(await createTestApi());
  const karin = alta("karin", { title: "Karin" });
  await pc.take();
  const imageUrl = "https://cdn.animeav1.com/thumbnails/karin.jpg";
  expect(await pc.upload([karin], [ultimo("karin", 1, { title: "Karin TV", imageUrl })])).toBe(204);

  expect(await pc.nuevos()).toMatchObject([{ title: "Karin", imageUrl: karin.imageUrl }]);
});

test("la carátula de la lista no cambia la que ya se conocía, y rellena la que faltaba", async () => {
  const pc = await open(await createTestApi());
  const imageUrl = "https://cdn.animeav1.com/covers/otra.jpg";
  await pc.take();
  await pc.readFicha("karin", [1], { imageUrl });
  await pc.readFicha("bleach", [1]);

  await pc.upload([alta("karin"), alta("bleach"), alta("toriko", { imageUrl: null })]);
  await pc.readFicha("toriko", [1]);

  const images = (await pc.nuevos()).map((one) => [one.slug, one.imageUrl]);
  expect(Object.fromEntries(images)).toEqual({
    karin: imageUrl,
    bleach: "https://cdn.animeav1.com/covers/bleach.jpg",
    toriko: null,
  });
});

test("un título de más de 200 letras llega entero", async () => {
  const pc = await open(await createTestApi());
  const title = "Reencarné como el farero ".repeat(9).trim();
  await pc.take();
  await pc.upload([alta("farero", { title })], [ultimo("farero", 1, { title })]);

  expect(title.length).toBeGreaterThan(200);
  expect(await pc.nuevos()).toMatchObject([{ slug: "farero", title }]);
});

test("solo los sube quien tiene el candado", async () => {
  const api = await createTestApi();
  const [ana, beto] = [await open(api), await open(api)];
  expect(await beto.upload([alta("karin")], [ultimo("karin", 1)])).toBe(409);
  await ana.take();
  expect(await beto.upload([alta("karin")], [ultimo("karin", 1)])).toBe(409);
  expect((await beto.send("GET", "/revision/animes-nuevos")).status).toBe(409);

  expect(await ana.nuevos()).toEqual([]);
  expect((await ana.send("GET", "/fichas/animeav1/karin")).status).toBe(404);
});

test.each([
  ["de un Sitio desconocido", { sitio: "otro" }],
  ["con una imagen ajena a su Sitio", { imageUrl: "https://x.example/a.jpg" }],
  ["con una imagen de otro Sitio", { imageUrl: "https://cdn.jkdesa.com/a.jpg" }],
  ["con un slug inválido", { slug: "../karin" }],
  ["sin título", { title: " " }],
  ["con una fecha que no lo es", { addedAt: "ayer" }],
])("rechaza un Anime nuevo %s, y no guarda nada", async (_case, changes) => {
  const pc = await open(await createTestApi());
  await pc.take();
  const malo = { ...alta("karin"), ...changes };

  expect(await pc.upload([alta("bleach"), malo], [ultimo("bleach", 1)])).toBe(400);

  expect(await pc.nuevos()).toEqual([]);
  expect((await pc.send("GET", "/fichas/animeav1/bleach")).status).toBe(404);
});

test("rechaza una lista que repite un Anime, y una subida que no la trae", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  expect(await pc.upload([alta("karin"), alta("karin")])).toBe(400);
  expect(await pc.upload(undefined)).toBe(400);
  expect((await pc.send("PUT", "/revision/inicio", [ultimo("a", 1)])).status).toBe(400);
});

test("la lista que llega tarde, sin el candado, no trae Animes nuevos", async () => {
  const pc = await open(await createTestApi());
  await pc.take();
  await pc.upload([], [ultimo("karin", 1, { sitio: "jkanime" })]);
  await pc.end();

  expect((await pc.send("PUT", "/ultimos-agregados", [ultimo("bleach", 1)])).status).toBe(204);
  expect(await pc.nuevos()).toEqual([]);
});

test("la Revisión pide leer los que no tienen Episodios y, una vez, los que van a salir sin algún dato", async () => {
  const pc = await open(await createTestApi());
  const hace = (days: number) => ({ addedAt: ago(days * day) });
  await pc.revise([alta("ya-leido"), alta("sin-episodios")], []);
  waitToRevise();
  await pc.take();
  await pc.readFicha("ya-leido", [1]);
  await pc.readFicha("viejo-con-episodios", [1]);
  await pc.upload(
    [
      alta("ya-leido"),
      alta("nuevo", hace(2)),
      alta("viejo-con-episodios", { ...hace(60), imageUrl: null }),
      alta("viejo-sin-leer", hace(61)),
      alta("en-los-ultimos", { ...hace(3), tipo: "series" }),
      alta("sin-caratula", { ...hace(4), imageUrl: null }),
    ],
    [ultimo("en-los-ultimos", 1), ultimo("sin-caratula", 1)],
  );

  // El que ya no está en la lista de su Sitio no se vuelve a mirar.
  expect(await pc.porLeer()).toEqual(["nuevo", "en-los-ultimos", "sin-caratula", "viejo-sin-leer"]);
  await pc.readFicha("nuevo", [1]);
  // Su Sitio no dice el Estado: no se vuelve a preguntar.
  await pc.readFicha("en-los-ultimos", [1]);
  await pc.readFicha("viejo-sin-leer", [1]);
  await pc.readFicha("sin-caratula", [1], { imageUrl: "https://cdn.animeav1.com/covers/9.jpg" });
  expect(await pc.porLeer()).toEqual([]);
});

test("el que sigue sin Episodios se pide en cada Revisión, sin repetirlo si se retoma una cancelada", async () => {
  const pc = await open(await createTestApi());
  const alreadyRevised = async () => {
    await pc.take();
    await pc.upload([alta("karin")]);
    const [karin] = await pc.read<FichaPorRevisar[]>("/revision/animes-nuevos");
    return karin?.alreadyRevised;
  };
  expect(await alreadyRevised()).toBe(false);
  await pc.readFicha("karin", []);
  await pc.end("cancelled");
  wait(minute);
  expect(await alreadyRevised()).toBe(true);
  await pc.end();
  waitToRevise();
  expect(await alreadyRevised()).toBe(false);
});

test("sin sesión no se ven", async () => {
  const api = await createTestApi();
  const { token } = await api.seedSession();
  expect((await api.app.request("/animes-nuevos")).status).toBe(401);
  // No hace falta un Dispositivo.
  expect((await api.requestAs(token, "/animes-nuevos")).status).toBe(200);
});
