import {
  animeav1,
  episodioUrl,
  type FichaDeAnime,
  type FichaRef,
  type FichasDeAnime,
  hasOwnImage,
  jkanime,
  porSitio,
  type Sitio,
  type SitioId,
  type UltimoAgregado,
} from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { describe, expect, test, vi } from "vitest";
import {
  type EpisodioApartado,
  type Fallo,
  noDescargas,
  type Probando,
  type SitioMirado,
} from "../../shared/descargas.ts";
import type { Caida, SitiosState } from "../../shared/sitios.ts";
import { apartadoGroups, apartadoInfo } from "./apartados.ts";
import { atrasoNotice, sitioPorElegir } from "./atraso.ts";
import { enCursoInfo } from "./descarga-en-curso.ts";
import { falloInfo } from "./fallos.ts";
import {
  conFichaElegida,
  dichoDeAnime,
  fichaAddress,
  fichasIntro,
  fichaText,
  removalText,
} from "./fichas.ts";
import { pasoFinished, pasoRunning, sitiosDeLosQueSiguen } from "./paso.ts";
import { revisarAhoraFor } from "./revisar-ahora.ts";
import { stripFor } from "./strip.ts";
import { deRespaldoText } from "./ultimos-de-respaldo.ts";

/* Lo que dicen la franja, el Detalle, los avisos y la Cola con tres Sitios: AnimeAV1, AnimeFLV y jkanime. */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const flv = tercerSitio.id;
const activos: readonly Sitio[] = [animeav1, tercerSitio, jkanime];

const now = new Date("2026-12-23T16:30:00.000Z");
const minutes = (count: number) => new Date(now.getTime() + count * 60_000).toISOString();
const caida = (cause: Caida["cause"], left = 12): Caida => ({ cause, retryAt: minutes(left) });
const [sinRespuesta, cambiado] = [caida("unresponsive"), caida("changed")];
type Caidas = Partial<Record<string, Caida>>;
const estadoDe = (verifying: readonly SitioId[], caidas: Caidas): SitiosState =>
  porSitio((id) => ({
    ...{ needsVerification: verifying.includes(id), isBlocked: verifying.includes(id) },
    caida: caidas[id] ?? null,
  }));

describe("la franja", () => {
  const strip = (verifying: readonly SitioId[], caidas: Caidas, lista = activos) =>
    stripFor({
      ...{ offline: false, sitios: estadoDe(verifying, caidas), activos: lista },
      ...{ descargas: noDescargas, revision: null, paso: null, startFailed: false },
      ...{ actualizacion: null, now },
    });
  const text = (...input: Parameters<typeof strip>) => {
    const { notice } = strip(...input);
    return notice && [notice.title, notice.detail].filter(Boolean).join(" | ");
  };

  const versionNueva = "Hace falta una versión nueva de rice-anime para volver a";
  const nadaQueHacer = "No tienes que hacer nada.";
  const guardado = "Lo que sigues está guardado.";
  test.each<[Caidas, string]>([
    [
      { animeav1: sinRespuesta },
      `AnimeAV1 no responde: usamos AnimeFLV | Volvemos a probar en 12 min. ${nadaQueHacer}`,
    ],
    [
      { animeav1: sinRespuesta, animeflv: caida("unresponsive", 5) },
      `AnimeAV1 y AnimeFLV no responden: usamos jkanime | Volvemos a probar en 5 min. ${nadaQueHacer}`,
    ],
    // El que cambió su página no vuelve solo: se dice cuándo se prueba el otro.
    [
      { animeav1: sinRespuesta, animeflv: caida("changed", 5) },
      `AnimeAV1 no responde y AnimeFLV cambió su página: usamos jkanime | Volvemos a probar en 12 min. ${nadaQueHacer}`,
    ],
    [
      { animeav1: cambiado, animeflv: cambiado },
      `AnimeAV1 y AnimeFLV cambiaron su página: usamos jkanime | ${versionNueva} leerlos.`,
    ],
    [
      { animeav1: sinRespuesta, jkanime: sinRespuesta },
      `AnimeAV1 no responde: usamos AnimeFLV | Volvemos a probar en 12 min. ${nadaQueHacer}`,
    ],
    [
      { animeav1: sinRespuesta, animeflv: caida("unresponsive", 5), jkanime: sinRespuesta },
      `AnimeAV1, AnimeFLV y jkanime no responden | Lo intentaremos otra vez en unos 5 min. ${guardado}`,
    ],
    [
      { animeav1: sinRespuesta, animeflv: cambiado, jkanime: sinRespuesta },
      `AnimeAV1 y jkanime no responden y AnimeFLV cambió su página | Lo intentaremos otra vez en unos 12 min. ${guardado}`,
    ],
  ])("dice cuáles no se pueden leer y cuál se usa: %j", (caidas, said) => {
    expect(text([], caidas)).toBe(said);
  });

  test("si el primero funciona, de los demás no dice nada", () => {
    expect(strip([], { animeflv: sinRespuesta, jkanime: sinRespuesta }).notice).toBeNull();
  });

  test.each<[readonly SitioId[], Caidas, string]>([
    [
      ["jkanime"],
      {},
      "jkanime pide una verificación | Hace falta para lo que solo está en jkanime. Lo demás sigue con AnimeAV1.",
    ],
    [
      ["jkanime"],
      { animeav1: sinRespuesta },
      "jkanime pide una verificación | Hace falta para lo que solo está en jkanime. Lo demás sigue con AnimeFLV.",
    ],
    [
      ["jkanime"],
      { animeav1: sinRespuesta, animeflv: sinRespuesta },
      "jkanime pide una verificación | AnimeAV1 y AnimeFLV no responden, así que sin ella no podemos buscar, revisar ni descargar.",
    ],
    [
      ["jkanime"],
      { animeav1: cambiado, animeflv: sinRespuesta },
      "jkanime pide una verificación | AnimeAV1 cambió su página y AnimeFLV no responde, así que sin ella no podemos buscar, revisar ni descargar.",
    ],
  ])("con la verificación de %j y %j, dice para qué hace falta", (verifying, caidas, said) => {
    expect(text(verifying, caidas)).toBe(said);
  });

  test("si la piden varios ofrece la del primero", () => {
    // Uno libre nunca la pide: aquí ninguno lo es.
    const lista = activos.map((sitio) => ({ ...sitio, isLibre: false }));
    expect(text(["animeav1", "jkanime"], {}, lista)).toBe(
      "AnimeAV1 pide una verificación | Mientras no la pases, usamos AnimeFLV.",
    );
    expect(text(["animeav1", flv, "jkanime"], {}, lista)).toBe(
      "AnimeAV1 pide una verificación | AnimeFLV y jkanime también. Pasa primero esta: con ella casi nunca hacen falta las otras.",
    );
  });

  test("con un solo Sitio activo no nombra ninguno más", () => {
    expect(text([], { jkanime: sinRespuesta }, [jkanime])).toBe(
      `jkanime no responde | Lo intentaremos otra vez en unos 12 min. ${guardado}`,
    );
    expect(text(["jkanime"], { animeav1: sinRespuesta }, [jkanime])).toBe(
      "jkanime pide una verificación | Sin ella no podemos buscar, revisar ni descargar.",
    );
  });

  test("“Revisar ahora” se puede mientras quede uno que leer", () => {
    const reason = (verifying: readonly SitioId[], caidas: Caidas) =>
      revisarAhoraFor({
        ...{ offline: false, isStarting: false, revision: null, now },
        ...{ sitios: estadoDe(verifying, caidas), activos },
      }).reason;
    expect(reason(["jkanime"], { animeav1: sinRespuesta })).toBeNull();
    expect(reason(["jkanime"], { animeav1: sinRespuesta, animeflv: cambiado })).toBe(
      "Antes, pasa la verificación",
    );
  });
});

describe("los Últimos agregados", () => {
  const de = (sitio: SitioId, caidas: Caidas) =>
    deRespaldoText([{ sitio } as UltimoAgregado], estadoDe([], caidas), activos);

  test("dicen de qué Sitio son y cuáles faltan", () => {
    expect(de(flv, { animeav1: sinRespuesta })).toBe(
      "De AnimeFLV, mientras AnimeAV1 no está disponible.",
    );
    expect(de("jkanime", { animeav1: sinRespuesta, animeflv: cambiado })).toBe(
      "De jkanime, mientras AnimeAV1 y AnimeFLV no están disponibles.",
    );
  });

  test("callan si son del primero, o si ya se puede leer uno anterior", () => {
    expect(de("animeav1", {})).toBeNull();
    expect(de("jkanime", { animeav1: sinRespuesta })).toBeNull();
    expect(de(flv, { animeav1: sinRespuesta, animeflv: sinRespuesta })).toBeNull();
    expect(deRespaldoText([], estadoDe([], {}), activos)).toBeNull();
  });
});

const episodios = (first: number, last: number) => ({ first, last, lastDetectedAt: minutes(0) });
const fila = (
  sitio: SitioId,
  estado: FichaDeAnime["estado"],
  range: ReturnType<typeof episodios> | null = null,
): FichaDeAnime => ({
  ...{ sitio, estado },
  ficha: ["own", "paired", "chosen"].includes(estado)
    ? { slug: "karin", title: "Karin", imageUrl: null, isListed: true, episodios: range }
    : null,
});
const filas = (
  ...estados: [FichaDeAnime["estado"], FichaDeAnime["estado"], FichaDeAnime["estado"]]
) => activos.map(({ id }, index) => fila(id, estados[index] ?? "pending"));

describe("el aviso de que un Anime va atrasado", () => {
  const con = (...estados: Parameters<typeof filas>): FichasDeAnime => ({
    ...{ sitios: filas(...estados), episodios: [] },
    atraso: { number: 7, expectedAt: null },
  });
  const saltado = "Se saltó el Episodio 7: ya tiene el siguiente.";

  test.each<[Parameters<typeof filas>, string, string, SitioId | null]>([
    [
      ["own", "pending", "paired"],
      "AnimeAV1",
      " En cada Revisión lo buscamos también en AnimeFLV y jkanime.",
      null,
    ],
    [
      ["own", "missing", "pending"],
      "AnimeAV1",
      " En cada Revisión lo buscamos también en jkanime.",
      null,
    ],
    [
      ["own", "paired", "unclear"],
      "AnimeAV1",
      " En cada Revisión lo buscamos también en AnimeFLV. Elige cuál es en jkanime y lo buscamos también ahí.",
      "jkanime",
    ],
    // El botón abre uno: el primero.
    [
      ["own", "unclear", "unclear"],
      "AnimeAV1",
      " Elige cuál es en AnimeFLV y lo buscamos también ahí.",
      flv,
    ],
    [
      ["own", "missing", "missing"],
      "AnimeAV1",
      " En AnimeFLV y jkanime no encontramos este Anime.",
      null,
    ],
    [
      ["own", "none", "missing"],
      "AnimeAV1",
      " En jkanime no encontramos este Anime. Dijiste que este Anime no está en AnimeFLV.",
      null,
    ],
    [
      ["own", "none", "none"],
      "AnimeAV1",
      " Dijiste que este Anime no está en AnimeFLV ni en jkanime.",
      null,
    ],
    // Va atrasado el que lo lleva, y se mira en los que van después.
    [
      ["missing", "own", "paired"],
      "AnimeFLV",
      " En cada Revisión lo buscamos también en jkanime.",
      null,
    ],
    [["missing", "missing", "own"], "jkanime", "", null],
  ])("con sus Fichas en %j", (estados, late, plan, elegir) => {
    const fichas = con(...estados);
    expect(atrasoNotice(fichas, () => false, now)).toEqual({
      title: `${late} va atrasado con este Anime`,
      text: `${saltado}${plan}`,
      canChoose: elegir !== null,
    });
    expect(sitioPorElegir(fichas)).toBe(elegir);
  });
});

describe("las Fichas del Detalle", () => {
  const textos = (...estados: Parameters<typeof filas>) => {
    const sitios = filas(...estados);
    return sitios.map((one) => fichaText(one, sitios));
  };

  test("cada una dice con cuál sigue el Anime, y cuándo se busca", () => {
    const sinHacerFalta = "Todavía no ha hecho falta.";
    expect(textos("own", "pending", "pending").slice(1)).toEqual([
      `${sinHacerFalta} Si AnimeAV1 no tiene un Episodio, la buscamos solos.`,
      `${sinHacerFalta} Si AnimeAV1 no tiene un Episodio, la buscamos solos.`,
    ]);
    expect(textos("own", "paired", "pending")[2]).toBe(
      `${sinHacerFalta} Si AnimeAV1 y AnimeFLV no tienen un Episodio, la buscamos solos.`,
    );
    const [enAv1, , enJkanime] = textos("missing", "own", "pending");
    expect(enAv1).toBe("No la encontramos. Este Anime sigue con AnimeFLV.");
    expect(enJkanime).toBe(`${sinHacerFalta} Si AnimeFLV no tiene un Episodio, la buscamos solos.`);
    expect(textos("pending", "missing", "own").slice(0, 2)).toEqual([
      "Todavía no la hemos buscado. Este Anime sigue con jkanime.",
      "No la encontramos. Este Anime sigue con jkanime.",
    ]);
  });

  test("dicen de dónde salen el nombre y la portada si no es del primero", () => {
    expect(fichasIntro(filas("missing", "own", "pending"))).toContain(
      "El nombre y la portada salen de AnimeFLV.",
    );
    expect(fichasIntro(filas("own", "missing", "pending"))).not.toContain("portada");
  });

  test("al quitar la que lleva el Anime, dice con cuál sigue", () => {
    const salen = (sitio: SitioId, ...estados: Parameters<typeof filas>) =>
      removalText(sitio, "Karin", filas(...estados));
    expect(salen("animeav1", "own", "paired", "paired")).toContain("pasan a salir de AnimeFLV");
    expect(salen("animeav1", "own", "missing", "paired")).toContain("pasan a salir de jkanime");
    expect(salen(flv, "missing", "own", "paired")).toContain("pasan a salir de jkanime");
    expect(salen(flv, "own", "paired", "paired")).toContain("deja de buscar ahí");
  });

  test("el Tipo y el Estado son los de la Ficha del Sitio que va antes", () => {
    const guardado = { tipo: "series", estado: "airing" } as const;
    const leido = { tipo: "ona", estado: "finished" } as const;
    const deAnime = { sitios: filas("missing", "own", "paired"), episodios: [], ...guardado };
    expect(dichoDeAnime("jkanime", leido, deAnime)).toEqual(guardado);
    expect(dichoDeAnime(flv, leido, deAnime)).toEqual(leido);
    // La candidata de uno que va antes, y que todavía no tiene.
    expect(dichoDeAnime("animeav1", leido, deAnime)).toEqual(leido);
  });

  test("al elegir una, siguen los Episodios de todas las demás", () => {
    const detectedAt = minutes(0);
    const fichas: FichasDeAnime = {
      sitios: [
        fila("animeav1", "own", episodios(1, 2)),
        fila(flv, "paired", episodios(4, 5)),
        fila("jkanime", "paired", episodios(1, 30)),
      ],
      episodios: [1, 2, 4, 5, 30].map((number) => ({ number, detectedAt })),
    };
    const elegida: FichaRef = { sitio: "jkanime", slug: "otra" };
    const con = conFichaElegida(elegida, [], fichas);
    expect(con.deOtras.map(({ number }) => number)).toEqual([1, 2, 4, 5]);
    expect(con.emparejados).toEqual([
      { sitio: "animeav1", slug: "karin" },
      { sitio: flv, slug: "karin" },
      elegida,
    ]);
  });
});

test("los enlaces y las portadas son los de cualquier Sitio conocido", () => {
  const ficha = { sitio: flv, slug: "karin" };
  expect(fichaAddress(ficha)).toBe("animeflv.test/anime/karin");
  expect(episodioUrl(ficha, 3)).toBe("https://animeflv.test/ver/karin-3");
  const portada = (url: string) => hasOwnImage({ sitio: flv, imageUrl: url });
  expect(portada("https://cdn.animeflv.test/karin.jpg")).toBe(true);
  expect(portada("https://otra.test/karin.jpg")).toBe(false);
});

describe("lo que espera al Usuario", () => {
  const apartado: EpisodioApartado = {
    ...{ sitio: "animeav1", slug: "karin", title: "Karin", startEpisodio: 1, number: 6 },
    ...{ cause: { name: "verification", sitio: "jkanime" }, enPrincipal: "no-episodio" },
  };

  test("nombra el primer Sitio, sea cual sea", () => {
    expect(apartadoInfo(apartado, activos).text).toContain("AnimeAV1 no lo tiene todavía.");
    const sinAv1 = [tercerSitio, jkanime];
    expect(apartadoInfo(apartado, sinAv1).text).toContain("AnimeFLV no lo tiene todavía.");
    expect(apartadoGroups([apartado], sinAv1)[0]?.text).toContain("si ya salió en AnimeFLV.");
  });

  test("con un solo Sitio no promete mirar en otro", () => {
    expect(apartadoInfo(apartado, [jkanime]).text).toBe("Al pasarla baja solo.");
    expect(apartadoGroups([apartado], [jkanime])[0]?.text).toBe("Pásala una vez y sigue solo.");
    const elegir = { ...apartado, cause: { name: "choose", sitio: "jkanime" } } as const;
    expect(apartadoInfo(elegir, [jkanime]).text).toBe("En jkanime hay varios Animes parecidos.");
  });
});

describe("las Descargas", () => {
  const mirado = (sitio: SitioId, found: SitioMirado["found"], servidores = 0): SitioMirado => ({
    ...{ sitio, found, servidores },
  });
  const textOf = (reason: Fallo["reason"], ...sitios: SitioMirado[]) =>
    falloInfo(
      { attempts: 4, fallo: { reason, sitios, path: null, saved: null } },
      { system: "Windows", activos },
    ).text;

  test("un fallo cuenta lo que pasó en cada Sitio", () => {
    expect(
      textOf(
        "no-link",
        mirado("animeav1", "servidores", 2),
        mirado(flv, "servidores", 3),
        mirado("jkanime", "servidores", 5),
      ),
    ).toBe("Probamos 2 en AnimeAV1, 3 en AnimeFLV y 5 en jkanime.");
    expect(
      textOf(
        "no-link",
        mirado("animeav1", "missing"),
        mirado(flv, "missing"),
        mirado("jkanime", "servidores", 5),
      ),
    ).toBe(
      "Probamos los 5 que tiene jkanime para este Episodio. AnimeAV1 y AnimeFLV no lo tienen.",
    );
    expect(
      textOf(
        "dubbed-only",
        mirado("animeav1", "dubbed-only"),
        mirado(flv, "missing"),
        mirado("jkanime", "missing"),
      ),
    ).toBe(
      "AnimeAV1 lo tiene doblado y AnimeFLV y jkanime no lo tienen. La app solo baja la versión subtitulada.",
    );
  });

  test("con dos caídos, y con cada uno por lo suyo", () => {
    expect(
      textOf(
        "sitio-unresponsive",
        mirado("animeav1", "unresponsive"),
        mirado(flv, "unresponsive"),
        mirado("jkanime", "unresponsive"),
      ),
    ).toBe("AnimeAV1 y AnimeFLV tampoco respondieron, y jkanime puede estar caído.");
    expect(
      textOf(
        "sitio-unresponsive",
        mirado("animeav1", "missing"),
        mirado(flv, "servidores", 2),
        mirado("jkanime", "unresponsive"),
      ),
    ).toBe(
      "AnimeAV1 no tiene este Episodio, AnimeFLV no dio un enlace, y jkanime puede estar caído.",
    );
  });

  test("dice por qué no baja de los que van antes", () => {
    const sinEl = [mirado("animeav1", "missing"), mirado(flv, "missing")];
    expect(textOf("network", ...sinEl, mirado("jkanime", "servidores", 5))).toBe(
      "AnimeAV1 y AnimeFLV no tienen este Episodio. Pasó en los 4 intentos.",
    );
    expect(textOf("network", mirado("animeav1", "dubbed-only"), mirado(flv, "servidores", 2))).toBe(
      "AnimeAV1 solo tiene este Episodio doblado. Pasó en los 4 intentos.",
    );
    // Bajaba del primero: lo que pase en los demás no explica nada.
    expect(textOf("network", mirado("animeav1", "servidores", 2), mirado(flv, "missing"))).toBe(
      "Pasó en los 4 intentos.",
    );
  });

  test("al pasar a otro Sitio nombra el primero de la lista", () => {
    const probando: Probando = { sitio: "jkanime", servidores: ["VOE"], principal: "nothing" };
    const info = enCursoInfo(
      { stage: { name: "resolving", probando } },
      { now, system: "Windows", activos: [tercerSitio, jkanime] },
    );
    expect(info.text).toContain("AnimeFLV no lo dio. Probamos VOE en jkanime.");
  });
});

describe("el paso a otro Sitio", () => {
  const siguen = ["Karin", "Bleach"];
  const sigue = (title: string, sitio: SitioId) => ({ title, sitio });

  test("dice de cuál a cuál", () => {
    const desde = sitiosDeLosQueSiguen(
      siguen,
      [sigue("Karin", flv), sigue("Bleach", "jkanime"), sigue("Toriko", "animeav1")],
      activos,
    );
    expect(pasoFinished({ passed: 0, siguen }, { desde, hacia: animeav1 })).toMatchObject({
      title: "Tus Animes siguen con AnimeFLV y jkanime",
      text: expect.stringContaining("No pudimos asegurar cuáles son en AnimeAV1"),
    });
    const { title, text } = pasoFinished(
      { passed: 3, siguen: ["Karin"] },
      {
        desde: sitiosDeLosQueSiguen(["Karin"], [sigue("Karin", "jkanime")], [tercerSitio, jkanime]),
        hacia: tercerSitio,
      },
    );
    expect(title).toBe("Tus Animes ya usan AnimeFLV");
    expect(text).toContain("Sigue con jkanime, como antes: Karin. Si está en AnimeFLV, ábrelo");
    expect(pasoRunning({ status: "running", done: 1, total: 2 }, tercerSitio).title).toBe(
      "Pasando tus Animes a AnimeFLV",
    );
  });

  test("si no se sabe con cuál siguen, no lo inventa", () => {
    expect(sitiosDeLosQueSiguen(siguen, null, activos)).toEqual([]);
    const { title, text } = pasoFinished({ passed: 0, siguen }, { desde: [], hacia: animeav1 });
    expect(title).toBe("Tus Animes siguen como antes");
    expect(text).toMatch(/^No pudimos asegurar cuáles son en AnimeAV1: Karin y 1 más\. /);
    expect(pasoFinished({ passed: 1, siguen }, { desde: [], hacia: animeav1 }).text).toContain(
      "Siguen como antes: Karin y 1 más.",
    );
    // Con dos Sitios solo puede ser el otro.
    expect(sitiosDeLosQueSiguen(siguen, null, [animeav1, jkanime])).toEqual([jkanime]);
  });
});
