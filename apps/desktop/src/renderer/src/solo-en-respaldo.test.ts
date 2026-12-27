import type { SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { AnimeEncontrado } from "../../shared/sitios.ts";
import { isSoloEnRespaldo, isSoloEnRespaldoSeguido } from "./solo-en-respaldo.ts";

const anime = (sitio: SitioId, slug: string, title: string): AnimeEncontrado => ({
  ...{ sitio, slug, title },
  imageUrl: null,
});
const karin = anime("jkanime", "karin", "Karin");
const read = (...animes: AnimeEncontrado[]) =>
  ({ status: "read", value: { animes, nextPage: null } }) as const;

test("lo está si AnimeAV1 se leyó entero y no tiene ninguno igual", () => {
  expect(isSoloEnRespaldo(karin, read())).toBe(true);
  expect(isSoloEnRespaldo(karin, read(anime("animeav1", "karin-2", "Karin 2")))).toBe(true);
});

test("no lo está si AnimeAV1 tiene uno con la misma dirección o el mismo nombre", () => {
  expect(isSoloEnRespaldo(karin, read(anime("animeav1", "karin", "Chibi Vampire")))).toBe(false);
  const pokemon = anime("jkanime", "pokemon", "Pokémon: ¡Sol y Luna!");
  expect(isSoloEnRespaldo(pokemon, read(anime("animeav1", "sm", "Pokemon - Sol y Luna")))).toBe(
    false,
  );
});

test("dos nombres sin letras latinas no son el mismo", () => {
  const found = anime("jkanime", "uno", "進撃の巨人");
  expect(isSoloEnRespaldo(found, read(anime("animeav1", "dos", "鬼滅の刃")))).toBe(true);
});

test("no se dice si no se sabe: si quedan páginas puede estar en ellas, y sin leer no hay nada", () => {
  const animes = Array.from({ length: 40 }, (_, index) =>
    anime("animeav1", `otro-${index}`, `Otro ${index}`),
  );
  expect(isSoloEnRespaldo(karin, { status: "read", value: { animes, nextPage: 3 } })).toBe(false);
  expect(isSoloEnRespaldo(karin, read(...animes))).toBe(true);
  expect(isSoloEnRespaldo(karin, { status: "unresponsive" })).toBe(false);
  expect(isSoloEnRespaldo(karin, null)).toBe(false);
});

test("los de AnimeAV1 nunca lo están", () => {
  expect(isSoloEnRespaldo(anime("animeav1", "karin", "Karin"), read())).toBe(false);
});

test("de uno que ya sigue manda lo que sabe la API; si aún no lo buscó, lo que dijo la búsqueda", () => {
  const sola = { fichas: [{ sitio: "jkanime" as const, slug: "karin" }] };
  const emparejado = { fichas: [{ sitio: "animeav1" as const, slug: "karin" }, ...sola.fichas] };
  const said = (fichas: typeof sola, isSoloEnRespaldo: boolean, isInSearch: boolean) =>
    isSoloEnRespaldoSeguido({ ...fichas, isSoloEnRespaldo }, isInSearch);

  expect(said(sola, true, false)).toBe(true);
  expect(said(sola, false, true)).toBe(true);
  expect(said(sola, false, false)).toBe(false);
  // Emparejado con uno de otro título, que la búsqueda no reconoce.
  expect(said(emparejado as typeof sola, false, true)).toBe(false);
  expect(isSoloEnRespaldoSeguido(undefined, true)).toBe(true);
  expect(isSoloEnRespaldoSeguido(undefined, false)).toBe(false);
});
