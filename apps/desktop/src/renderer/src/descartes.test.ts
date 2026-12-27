import type { AnimeNuevo } from "@rice-anime/shared";
import { expect, test } from "vitest";
import {
  type DescarteAction,
  failedDescartes,
  noDescartes,
  reduceDescartes,
  shownNuevos,
} from "./descartes.ts";

const nuevo = (slug: string, hour: number): AnimeNuevo => ({
  ...{ sitio: "animeav1", slug, title: slug, imageUrl: null },
  fichas: [{ sitio: "animeav1", slug }],
  since: `2026-12-24T${hour}:00:00.000Z`,
});
const [karin, bleach, toriko] = [nuevo("karin", 12), nuevo("bleach", 11), nuevo("toriko", 10)];
const todos = [karin, bleach, toriko];

const press = (anime: AnimeNuevo, isDiscarded: boolean): DescarteAction => ({
  ...{ type: "press", anime, isDiscarded },
});
const settle = (anime: AnimeNuevo, isDiscarded: boolean, isSaved: boolean): DescarteAction => ({
  ...{ type: "settle", anime, isDiscarded, isSaved },
});
const endOffer: DescarteAction = { type: "endOffer" };

const after = (...actions: DescarteAction[]) => actions.reduce(reduceDescartes, noDescartes);
/** Lo que se ve, en corto: uno difuminado es "(bleach)". */
const shown = (animes: AnimeNuevo[], ...actions: DescarteAction[]) =>
  shownNuevos(animes, after(...actions)).map(({ anime, isFaded }) =>
    isFaded ? `(${anime.slug})` : anime.slug,
  );
const failures = (animes: AnimeNuevo[], ...actions: DescarteAction[]) =>
  failedDescartes(animes, after(...actions)).map(({ anime, kind }) => `${kind} ${anime.slug}`);

test("al pulsar “No me interesa” se difumina en su lugar, y al pulsar “Deshacer” vuelve, sin esperar a la API", () => {
  expect(shown(todos)).toEqual(["karin", "bleach", "toriko"]);
  expect(shown(todos, press(bleach, true))).toEqual(["karin", "(bleach)", "toriko"]);
  expect(shown(todos, press(bleach, true), press(bleach, false))).toEqual([
    ...["karin", "bleach", "toriko"],
  ]);
});

test("el difuminado sigue en su lugar aunque la lista nueva ya no lo traiga, y se va al terminar la oferta", () => {
  const saved = [press(bleach, true), settle(bleach, true, true)];
  expect(shown([karin, toriko], ...saved)).toEqual(["karin", "(bleach)", "toriko"]);
  // Llegó otro más nuevo.
  expect(shown([nuevo("naruto", 13), karin, toriko], ...saved)).toEqual([
    ...["naruto", "karin", "(bleach)", "toriko"],
  ]);
  expect(shown([karin, toriko], ...saved, endOffer)).toEqual(["karin", "toriko"]);
  expect(after(...saved, endOffer).list).toEqual([]);
});

test("mientras se guarda, una lista que todavía lo trae no lo devuelve, ni una que no lo trae lo quita", () => {
  expect(shown(todos, press(bleach, true), endOffer)).toEqual(["karin", "toriko"]);

  const restoring = [press(bleach, true), settle(bleach, true, true), press(bleach, false)];
  expect(shown([karin, toriko], ...restoring)).toEqual(["karin", "bleach", "toriko"]);
  expect(shown(todos, ...restoring, settle(bleach, false, true))).toEqual([
    ...["karin", "bleach", "toriko"],
  ]);
});

test("varios difuminados a la vez, y al quitar el último Anime queda solo él", () => {
  const dos = [press(karin, true), press(bleach, true)];
  expect(shown(todos, ...dos)).toEqual(["(karin)", "(bleach)", "toriko"]);
  expect(shown(todos, ...dos, press(karin, false))).toEqual(["karin", "(bleach)", "toriko"]);
  expect(shown([karin], press(karin, true))).toEqual(["(karin)"]);
  expect(shown([], press(karin, true), settle(karin, true, true), endOffer)).toEqual([]);
});

test("si falla “No me interesa”, la card vuelve y se dice hasta que se cierra o se vuelve a intentar", () => {
  const failed = [press(bleach, true), settle(bleach, true, false)];
  expect(shown(todos, ...failed)).toEqual(["karin", "bleach", "toriko"]);
  expect(failures(todos, ...failed)).toEqual(["discard bleach"]);

  expect(failures(todos, ...failed, { type: "dismiss", anime: bleach })).toEqual([]);
  expect(failures(todos, ...failed, press(bleach, true))).toEqual([]);
  // Sí se había guardado: la lista ya no lo trae.
  expect(failures([karin, toriko], ...failed)).toEqual([]);
  expect(shown([karin, toriko], ...failed)).toEqual(["karin", "toriko"]);
});

test("si falla “Deshacer”, vuelve a difuminarse con otro plazo, y al terminar sigue fuera", () => {
  const discarded = [press(bleach, true), settle(bleach, true, true), endOffer];
  const failed = [...discarded, press(bleach, false), settle(bleach, false, false)];
  expect(shown([karin, toriko], ...failed)).toEqual(["karin", "(bleach)", "toriko"]);
  expect(failures([karin, toriko], ...failed)).toEqual(["restore bleach"]);
  expect(after(...failed).offerCount).toBe(after(...discarded).offerCount + 1);

  expect(shown([karin, toriko], ...failed, endOffer)).toEqual(["karin", "toriko"]);
  expect(failures([karin, toriko], ...failed, endOffer)).toEqual(["restore bleach"]);
});

test("pulsados los dos seguidos, solo cuenta cómo quedó", () => {
  const both = [press(bleach, true), press(bleach, false)];
  // Falló el primero, y el segundo lo dejó como se ve.
  const firstFailed = [...both, settle(bleach, true, false), settle(bleach, false, true)];
  expect(shown(todos, ...firstFailed)).toEqual(["karin", "bleach", "toriko"]);
  expect(failures(todos, ...firstFailed)).toEqual([]);
  // Mientras tanto, lo que responde al primero no cambia lo que se ve.
  expect(shown(todos, ...both, settle(bleach, true, true))).toEqual(["karin", "bleach", "toriko"]);
  // Fallaron los dos: nunca salió de los Animes nuevos.
  const neither = [...both, settle(bleach, true, false), settle(bleach, false, false)];
  expect(shown(todos, ...neither)).toEqual(["karin", "bleach", "toriko"]);
  expect(failures(todos, ...neither)).toEqual([]);
  // Se guardó el primero, y el segundo no.
  const secondFailed = [...both, settle(bleach, true, true), settle(bleach, false, false)];
  expect(shown([karin, toriko], ...secondFailed)).toEqual(["karin", "(bleach)", "toriko"]);
  expect(failures([karin, toriko], ...secondFailed)).toEqual(["restore bleach"]);
});

test("el plazo vuelve a empezar con cada uno que se quita, y no al deshacer", () => {
  const { offerCount } = after(press(karin, true), press(bleach, true));
  expect(offerCount).toBe(2);
  const actions = [press(karin, true), press(bleach, true), settle(karin, true, true)];
  expect(after(...actions, press(karin, false)).offerCount).toBe(2);
});
