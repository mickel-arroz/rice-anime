import { expect, test } from "vitest";
import {
  planStart,
  restartText,
  type StartPlan,
  sigueSoloNuevos,
  startText as startTextOf,
} from "./episodio-inicio.ts";

const startText = (plan: StartPlan) => startTextOf(plan, "jkanime");

const list = (...numbers: number[]) => numbers.map((number) => ({ number, detectedAt: null }));
const seven = list(1, 2, 3, 4, 5, 6, 6.5, 7, 7.5);

test("sugiere el último Episodio no especial", () => {
  const plan = planStart(seven, true, "last");

  expect(plan.start).toBe(7);
  expect(startText(plan)).toBe("Descarga el 7 y los que salgan después");
});

test("al elegir otro cuenta los ya publicados, sin los especiales", () => {
  const plan = planStart(seven, true, 5);

  expect(plan.start).toBe(5);
  expect(startText(plan)).toBe("Descarga 3 ya publicados y los que salgan después");
});

test("solo nuevos empieza en el que sigue al último no especial", () => {
  const plan = planStart(seven, true, "new");

  expect(plan.start).toBe(8);
  expect(startText(plan)).toBe("Solo nuevos: nada de lo publicado, empieza en el 8");
});

test("con la lista incompleta no supone cuál es el último, pero deja elegir una casilla", () => {
  for (const choice of ["last", "new"] as const) {
    const plan = planStart(seven, false, choice);
    expect(plan.start).toBeNull();
    expect(startText(plan)).toContain("Pulsa una casilla");
  }
  expect(startText(planStart(seven, false, 5))).toBe(
    "Descarga al menos 3 ya publicados y los que salgan después",
  );
});

test("si aparecen Episodios al terminar la lectura, lo elegido se conserva y lo sugerido se corrige", () => {
  const longer = [...seven, ...list(8, 9)];

  expect(planStart(longer, true, 5).start).toBe(5);
  expect(startText(planStart(longer, true, 5))).toContain("Descarga 5 ya publicados");
  expect(planStart(longer, true, "last").start).toBe(9);
});

test.each([[[]], [[0.5]]])("sin Episodios que elegir (%j) empieza en el 1", (numbers) => {
  const plan = planStart(list(...numbers), true, "last");

  expect(plan.start).toBe(1);
  expect(startText(plan)).toBe("Todavía no hay Episodios: empieza en el 1, cuando salga");
  expect(planStart(list(...numbers), false, "last").start).toBeNull();
});

test("al elegirlo otra vez se dice que lo que ya tiene no se repite", () => {
  const doce = list(...Array.from({ length: 12 }, (_, index) => index + 1));

  expect(restartText(planStart(doce, true, "last"))).toBe(
    "Descarga 1 ya publicado y los que salgan después. Lo que ya tienes no se repite.",
  );
  expect(restartText(planStart(doce, true, 10))).toBe(
    "Descarga 3 ya publicados y los que salgan después. Lo que ya tienes no se repite.",
  );
  expect(restartText(planStart(doce, true, "new"))).toBe(
    "Solo nuevos: nada de lo publicado, empieza en el 13.",
  );
  expect(restartText(planStart([], true, "last"))).toBe(
    "Todavía no hay Episodios: empieza en el 1, cuando salga.",
  );
});

test.each([
  ["last", 7, "Descarga el 7", "Descarga 1 ya publicado. Lo que ya tienes no se repite."],
  [5, 5, "Descarga 3 ya publicados", "Descarga 3 ya publicados. Lo que ya tienes no se repite."],
  [
    "new",
    8,
    "Solo nuevos: nada de lo publicado. Está finalizado y no se espera ninguno más",
    "Solo nuevos: nada de lo publicado. Está finalizado y no se espera ninguno más.",
  ],
] as const)(
  "de un Anime finalizado no promete más Episodios (%s)",
  (choice, start, text, restart) => {
    const plan = planStart(seven, true, choice, "finished");

    // Si el Sitio saca otro igualmente, empieza ahí.
    expect(plan.start).toBe(start);
    expect(startText(plan)).toBe(text);
    expect(restartText(plan)).toBe(restart);
  },
);

test.each([
  ["finished", 13, 12, true],
  ["finished", 12, 12, false],
  ["airing", 13, 12, false],
  [undefined, 13, 12, false],
] as const)(
  "con estado %s, inicio %d y último %d: sigue solo lo que no se espera, %s",
  (estado, startEpisodio, number, expected) => {
    const lastEpisodio = { number, detectedAt: "2026-12-25T10:00:00.000Z" };
    expect(sigueSoloNuevos({ estado, startEpisodio, lastEpisodio })).toBe(expected);
  },
);
