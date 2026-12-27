import { porSitio, type Sitio, sitioPrincipal, sitioRespaldo } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { AnimeEncontrado, SitioState } from "../../shared/sitios.ts";
import { type AnimeSearch, type Busqueda, busquedaFor } from "./busqueda.ts";

const bien: SitioState = { needsVerification: false, isBlocked: false, caida: null };
const bloqueado: SitioState = { ...bien, needsVerification: true, isBlocked: true };
const caido = (cause: "unresponsive" | "changed"): SitioState => ({
  ...bien,
  caida: { cause, retryAt: "2026-12-24T20:15:00.000Z" },
});

const anime: AnimeEncontrado = {
  ...{ sitio: "jkanime", slug: "karin", title: "Karin", imageUrl: null },
};
const read = (...value: AnimeEncontrado[]) => ({ status: "read" as const, value });
const unresponsive = { status: "unresponsive" } as const;
const changed = { status: "changed" } as const;
const verification = { status: "verification" } as const;
const cancelled = { status: "cancelled" } as const;
type Reading = AnimeSearch["principal"];
const solo = (principal: Reading): AnimeSearch => ({
  ...{ id: "una", text: "karin" },
  ...{ principal, respaldo: null },
});
const enRespaldo = (principal: Reading, reading: Reading, isAutomatic: boolean): AnimeSearch => ({
  ...solo(principal),
  respaldo: { reading, isAutomatic },
});
const pedida = (reading: Reading) => enRespaldo(read(), reading, false);
const sola = (principal: Reading, reading: Reading) => enRespaldo(principal, reading, true);

const av1: Sitio = sitioPrincipal;
const jk: Sitio = sitioRespaldo;
const loading = (sitio = jk) => ({ name: "loading", sitio }) as const;
const problem = (problem: "unresponsive" | "changed" | "verification", sitio = jk) =>
  ({ name: "problem", sitio, problem }) as const;
const results = (animes: AnimeEncontrado[], sitio = jk) =>
  ({ name: "results", sitio, animes }) as const;

type Case = [
  what: string,
  search: AnimeSearch,
  sitios: Partial<Record<"animeav1" | "jkanime", SitioState>>,
  shown: Pick<Busqueda, "contenido"> & Partial<Busqueda>,
];
test.each<Case>([
  ["mientras se busca en AnimeAV1", solo(null), {}, { contenido: loading(av1) }],
  // No se le espera: se sigue en jkanime.
  [
    "mientras se busca en AnimeAV1, aunque pida la verificación",
    solo(null),
    { animeav1: bloqueado },
    { contenido: loading(av1) },
  ],
  ["si otra búsqueda ocupa su lugar", solo(cancelled), {}, { contenido: loading(av1) }],
  [
    "lo que dio AnimeAV1",
    solo(read(anime)),
    {},
    { contenido: results([anime], av1), ofreceRespaldo: true },
  ],
  [
    "que AnimeAV1 no tiene nada",
    solo(read()),
    {},
    { contenido: results([], av1), ofreceRespaldo: true },
  ],
  [
    "que falló una búsqueda en AnimeAV1, que sigue disponible",
    solo(unresponsive),
    {},
    { contenido: problem("unresponsive", av1), ofreceRespaldo: true },
  ],
  [
    "mientras se busca en jkanime porque lo pidió",
    pedida(null),
    {},
    { origen: { because: null }, contenido: loading() },
  ],
  [
    "que jkanime pide la verificación, si lo pidió y falta por leer",
    pedida(null),
    { jkanime: bloqueado },
    { origen: { because: null }, contenido: problem("verification") },
  ],
  [
    "lo que dio jkanime porque lo pidió, y se puede volver aunque AnimeAV1 haya caído",
    pedida(read(anime)),
    { animeav1: caido("unresponsive") },
    { origen: { because: null }, contenido: results([anime]) },
  ],
  [
    "que falló jkanime porque lo pidió",
    pedida(changed),
    {},
    { origen: { because: null }, contenido: problem("changed") },
  ],
  [
    "mientras se busca solo en jkanime",
    sola(unresponsive, null),
    { animeav1: caido("unresponsive") },
    { origen: { because: "unresponsive" }, contenido: loading() },
  ],
  [
    "lo que dio jkanime sin pedirlo, y por qué",
    sola(verification, read(anime)),
    { animeav1: bloqueado },
    { origen: { because: "verification" }, contenido: results([anime]) },
  ],
  // El motivo es el de ahora, no el que tenía al buscar.
  [
    "que ya se puede volver, si AnimeAV1 volvió después",
    sola(unresponsive, read(anime)),
    {},
    { origen: { because: null }, contenido: results([anime]) },
  ],
  [
    "por qué no es de AnimeAV1 ahora, aunque al buscar fuera por otra cosa",
    sola(unresponsive, read(anime)),
    { animeav1: caido("changed") },
    { origen: { because: "changed" }, contenido: results([anime]) },
  ],
  [
    "solo el fallo de jkanime, si nadie pidió buscar ahí",
    sola(unresponsive, unresponsive),
    { animeav1: caido("unresponsive") },
    { contenido: problem("unresponsive") },
  ],
  [
    "la verificación de AnimeAV1 antes que la de jkanime, si la piden los dos",
    sola(verification, verification),
    { animeav1: bloqueado, jkanime: bloqueado },
    { contenido: problem("verification", av1) },
  ],
  [
    "la verificación de jkanime, si AnimeAV1 está caído",

    sola(unresponsive, verification),
    { animeav1: caido("unresponsive"), jkanime: bloqueado },
    { contenido: problem("verification") },
  ],
])("muestra %s", (_what, search, sitios, shown) => {
  expect(busquedaFor(search, { ...porSitio(() => bien), ...sitios })).toEqual({
    origen: null,
    ofreceRespaldo: false,
    ...shown,
  });
});
