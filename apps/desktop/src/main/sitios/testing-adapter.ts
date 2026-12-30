import {
  altasUpload,
  type FichaUpload,
  fichaUpload,
  sitiosConocidos,
  type UltimoAgregado,
  ultimosAgregadosUpload,
} from "@rice-anime/shared";
import { describe, expect, test } from "vitest";
import type { AnimeEncontrado } from "../../shared/sitios.ts";
import {
  type Lectura,
  type Page,
  PageChangedError,
  type SitioAdapter,
  type UltimoPublicado,
} from "./adapter.ts";

/** Un Anime de los fixtures, con lo que su adaptador tiene que sacar de él. */
interface AnimeCase {
  slug: string;
  page: Page;
  /** Lo que el Sitio responde a su página, si le pide algo más. */
  answer?: ((path: string) => Page) | undefined;
  /** Lo que se lee, salvo sus Episodios. */
  expected: Partial<FichaUpload>;
  numbers: number[];
}

/** Las páginas guardadas de un Sitio, y lo que hay en ellas. Lo esperado se escribe mirándolas, sin el lector. */
export interface AdapterFixtures {
  search: {
    /** Sin `nextPage`, el Sitio no dice si hay otra página. */
    found: { html: string; count: number; first: AnimeEncontrado; nextPage?: number | null };
    none: string;
    /** Páginas que no son una búsqueda, o ya no se entienden. */
    changed: Record<string, string>;
  };
  ultimosAgregados: {
    found: { html: string; count: number; first: UltimoAgregado };
    /** Trae un Episodio especial, con ese número. */
    special: { html: string; number: number };
    changed: Record<string, string>;
  };
  /** `null` si el Sitio no lo publica. */
  horario: {
    /** `one` es un Anime de los que trae, con su último Episodio. */
    found: { html: string; count: number; one: { slug: string; last: UltimoPublicado } };
    changed: Record<string, string>;
  } | null;
  anime: {
    short: AnimeCase;
    long: AnimeCase;
    special: AnimeCase;
    changed: Record<string, string>;
  };
  servidores: {
    /** De qué Episodio son. Sin él, da igual. */
    episodio?: { slug: string; number: number };
    /** Varios Episodios, con los nombres de los que se pueden usar. */
    found: Record<string, { html: string; names: string[] }>;
    none: string;
    /** El de uno sin versión subtitulada. `null` si el Sitio no separa los idiomas. */
    dubbedOnly: string | null;
    changed: Record<string, string>;
  };
  /** La de algo que el Sitio no tiene. */
  missing: Page;
  verification: Page;
}

const ok = (html: string): Page => ({ status: 200, html });

/** Lo que se le pide a cualquier adaptador de Sitio, comprobado con sus propias páginas. */
export function testAdapter(adapter: SitioAdapter, fixtures: AdapterFixtures) {
  const { search, ultimosAgregados, horario, anime, servidores, missing, verification } = fixtures;
  const { sitio } = adapter;

  /** Lee una página guardada como lo haría el Navegador. */
  const read = async <T>(lectura: Lectura<T> | null, page: Page, answer?: AnimeCase["answer"]) => {
    if (!lectura) throw new Error("No hay nada que leer");
    // La ruta no se puede salir del Sitio.
    expect(new URL(lectura.path, sitio.url).origin).toBe(new URL(sitio.url).origin);
    const post = async (path: string) => {
      if (!answer) throw new Error(`No se esperaba ${path}`);
      return answer(path);
    };
    return lectura.read({ ...page, post });
  };
  const readSearch = (html: string) => read(adapter.search("karin", 1), ok(html));
  const readInicio = (html: string) => read(adapter.inicio(), ok(html));
  const readUltimos = async (html: string) => (await readInicio(html)).ultimos;
  const readAnime = async (
    { slug, page, answer }: Pick<AnimeCase, "slug" | "page" | "answer">,
    known: FichaUpload["listed"] | null = null,
  ) =>
    (await read(adapter.anime(slug, { known, horario: null, onProgress: () => {} }), page, answer))
      ?.ficha ?? null;
  const episodio = servidores.episodio ?? { slug: anime.short.slug, number: 1 };
  const readServidores = (page: Page) => read(adapter.servidores(episodio), page);
  const numbersOf = (leido: FichaUpload | null) => leido?.episodios.map(({ number }) => number);
  const isOwnImage = (url: string | null) => url === null || url.startsWith(sitio.imagesUrl);

  function testUltimosAgregados({ found, special, changed }: AdapterFixtures["ultimosAgregados"]) {
    test("lee los Últimos agregados en el orden de la página, como los admite la API", async () => {
      const { html, count, first } = found;
      const ultimos = await readUltimos(html);

      expect(ultimos).toHaveLength(count);
      expect(ultimos[0]).toEqual(first);
      expect(ultimosAgregadosUpload.parse(ultimos)).toEqual(ultimos);
    });

    test("los Animes recién añadidos salen de la misma página, como los admite la API", async () => {
      const { nuevos } = await readInicio(found.html);

      expect(altasUpload.parse(nuevos)).toEqual(nuevos);
    });

    test("lee un Episodio especial entre los Últimos agregados", async () => {
      const { html, number } = special;

      expect((await readUltimos(html)).map((one) => one.number)).toContain(number);
    });

    test.each(Object.entries(changed))(
      "no confunde con unos Últimos agregados vacíos %s",
      async (_case, html) => {
        await expect(readUltimos(html)).rejects.toThrow(PageChangedError);
      },
    );
  }

  function testHorario({ found, changed }: NonNullable<AdapterFixtures["horario"]>) {
    const readHorario = (html: string) => read(adapter.horario(), ok(html));

    test("lee en el horario el último Episodio de cada Anime en emisión", async () => {
      const { html, count, one } = found;
      const leido = await readHorario(html);

      expect(leido.size).toBe(count);
      expect(leido.get(one.slug)).toEqual(one.last);
    });

    test.each(Object.entries(changed))(
      "no confunde con un horario vacío %s",
      async (_case, html) => {
        await expect(readHorario(html)).rejects.toThrow(PageChangedError);
      },
    );
  }

  function testServidores({ found, none, dubbedOnly, changed }: AdapterFixtures["servidores"]) {
    const readUsable = async (html: string) => {
      const leidos = await readServidores(ok(html));
      if (leidos === "dubbed-only") throw new Error("Solo está doblado");
      return leidos;
    };

    test.each(Object.entries(found))(
      "lee los Servidores de video de %s en el orden de la página",
      async (_case, { html, names }) => {
        const leidos = await readUsable(html);

        expect(leidos.map(({ name }) => name)).toEqual(names);
        expect(leidos.filter(({ playerUrl }) => !/^https?:\/\//.test(playerUrl))).toEqual([]);
      },
    );

    if (dubbedOnly !== null) {
      test("un Episodio sin versión subtitulada no es uno sin Servidores de video", async () => {
        expect(await readServidores(ok(dubbedOnly))).toBe("dubbed-only");
      });
    }

    test("un Episodio sin Servidores de video da una lista vacía, y también uno que no existe", async () => {
      expect(await readServidores(ok(none))).toEqual([]);
      expect(await readServidores(missing)).toEqual([]);
    });

    test.each(Object.entries(changed))(
      "avisa que el Sitio cambió si la página de un Episodio %s",
      async (_case, html) => {
        await expect(readServidores(ok(html))).rejects.toThrow(PageChangedError);
      },
    );

    test("los reproductores propios se pueden abrir, si tiene alguno", async () => {
      const leidos = (
        await Promise.all(Object.values(found).map(({ html }) => readUsable(html)))
      ).flat();

      expect(leidos.some(({ tab }) => tab !== null)).toBe(adapter.ownPlayers !== null);
    });
  }

  describe(`el adaptador de ${sitio.name}`, () => {
    test("es de un Sitio de la lista", () => {
      expect(sitiosConocidos).toContain(sitio);
    });

    test("lee el slug, el título y la imagen de cada Anime encontrado, en el orden de la página", async () => {
      const { html, count, first, nextPage } = search.found;
      const { animes, ...leida } = await readSearch(html);

      expect(animes).toHaveLength(count);
      expect(animes[0]).toEqual(first);
      expect(new Set(animes.map(({ slug }) => slug)).size).toBe(count);
      expect(animes.filter(({ imageUrl }) => !isOwnImage(imageUrl))).toEqual([]);
      expect(leida).toEqual(nextPage === undefined ? {} : { nextPage });
    });

    test("una búsqueda sin Animes devuelve una lista vacía", async () => {
      expect((await readSearch(search.none)).animes).toEqual([]);
    });

    test.each(["", "   "])("con el texto %j no hay nada que buscar", (text) => {
      expect(adapter.search(text, 1)).toBeNull();
    });

    test.each(Object.entries(search.changed))(
      "no confunde con una búsqueda vacía %s",
      async (_case, html) => {
        await expect(readSearch(html)).rejects.toThrow(PageChangedError);
      },
    );

    testUltimosAgregados(ultimosAgregados);

    if (horario) testHorario(horario);
    else {
      test("dice que no publica un horario", () => {
        expect(adapter.horario()).toBeNull();
      });
    }

    test.each([
      ["corto", anime.short],
      ["largo", anime.long],
      ["con un Episodio especial", anime.special],
    ])("lee un Anime %s con todos sus Episodios, como lo admite la API", async (_case, one) => {
      const leido = await readAnime(one);

      expect(leido).toMatchObject(one.expected);
      expect(numbersOf(leido)).toEqual(one.numbers);
      expect(leido?.listed?.count).toBe(one.numbers.length);
      // La subida reparte los Episodios en partes: aquí basta con una.
      const part = { ...leido, episodios: leido?.episodios.slice(-10) };
      expect(fichaUpload(sitio.id).parse(part)).toEqual(part);
      expect(isOwnImage(leido?.imageUrl ?? null)).toBe(true);
    });

    test("con la lista que ya se conoce, no repite sus Episodios", async () => {
      const first = await readAnime(anime.long);
      const again = await readAnime(anime.long, first?.listed);

      expect(numbersOf(again)).toEqual([]);
      expect(again?.listed).toEqual(first?.listed);
    });

    test("con una lista conocida que ya no cuadra, lee todos los Episodios", async () => {
      const { numbers } = anime.long;
      const known = { count: numbers.length + 5, last: (numbers.at(-1) ?? 0) + 5 };

      expect(numbersOf(await readAnime(anime.long, known))).toEqual(numbers);
    });

    test("un Anime que no existe no es una página cambiada", async () => {
      expect(await readAnime({ slug: "no-existe", page: missing })).toBeNull();
    });

    test.each(Object.entries(anime.changed))(
      "no entiende una página de Anime %s",
      async (_case, html) => {
        const { slug, answer } = anime.short;
        await expect(readAnime({ slug, page: ok(html), answer })).rejects.toThrow(PageChangedError);
      },
    );

    testServidores(servidores);

    test("reconoce la página de su Verificación anti-bots", () => {
      expect(adapter.isVerificationPage(verification)).toBe(true);
    });

    test.each<[string, Page]>([
      ["el inicio", ok(ultimosAgregados.found.html)],
      ["una búsqueda", ok(search.found.html)],
      ["una búsqueda sin Animes", ok(search.none)],
      ["un Anime corto", anime.short.page],
      ["un Anime largo", anime.long.page],
      ...Object.entries(servidores.found).map(([name, { html }]): [string, Page] => [
        name,
        ok(html),
      ]),
      ["lo que no existe", missing],
    ])("no confunde %s con la Verificación anti-bots", (_case, page) => {
      expect(adapter.isVerificationPage(page)).toBe(false);
    });

    test("una página normal con scripts de Cloudflare no es la Verificación anti-bots", () => {
      const scripts =
        '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>' +
        '<script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></body>';
      const html = search.found.html.replace("</body>", scripts);

      expect(html).toContain("challenge-platform/scripts");
      expect(adapter.isVerificationPage({ status: 200, html })).toBe(false);
      expect(adapter.isVerificationPage({ status: 403, html })).toBe(false);
    });
  });
}
