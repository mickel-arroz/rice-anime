import { describe, expect, test } from "vitest";
import type { CasillaState } from "./casillas.ts";
import {
  canBeSuelto,
  dragFrom,
  dragTo,
  type Elegibles,
  elegidosText,
  extendTo,
  moveTo,
  preguntaText,
  press,
  type SueltosMarcados,
  sinMarcar,
  sueltosIn,
} from "./sueltos.ts";

/** Doce Episodios y el 6.5. Ya bajó el 9. */
const anime: Elegibles = {
  numbers: [1, 2, 3, 4, 5, 6, 6.5, 7, 8, 9, 10, 11, 12],
  canPick: (number) => number !== 9,
};
const after = (...steps: ((marcados: SueltosMarcados) => SueltosMarcados)[]) =>
  sueltosIn(
    steps.reduce((marcados, step) => step(marcados), sinMarcar),
    anime,
  );
const pressed = (number: number) => (marcados: SueltosMarcados) => press(marcados, number, anime);
const extended = (to: number, from?: number) => (marcados: SueltosMarcados) =>
  extendTo(marcados, to, anime, from);

test("se eligen los que se pueden pedir: ni los descargados ni los que están en la cola", () => {
  const canPick = {
    ...{ off: true, special: true, failed: true, cancelled: true, missing: true, changed: true },
    ...{ downloaded: false, downloading: false, queued: false, paused: false },
    ...{ apart: false, "no-sitio": false, upcoming: false },
  } satisfies Record<CasillaState, boolean>;
  for (const [state, expected] of Object.entries(canPick)) {
    expect(canBeSuelto(state as CasillaState), state).toBe(expected);
  }
});

describe("pulsando", () => {
  test("cada uno se marca o se desmarca, también un especial, y salen en orden", () => {
    expect(after(pressed(11), pressed(6.5), pressed(7), pressed(3), pressed(11))).toEqual([
      3, 6.5, 7,
    ]);
  });

  test("uno que no se puede pedir no se marca", () => {
    expect(after(pressed(9))).toEqual([]);
  });

  test("el que deja de poderse pedir sale de lo elegido", () => {
    const marcados = press(press(sinMarcar, 7, anime), 8, anime);
    expect(sueltosIn(marcados, { ...anime, canPick: (number) => number !== 7 })).toEqual([8]);
  });
});

describe("un rango", () => {
  test("va desde el último pulsado, en cualquier sentido, y salta los especiales y los que no se pueden", () => {
    expect(after(pressed(5), extended(11))).toEqual([5, 6, 7, 8, 10, 11]);
    expect(after(pressed(8), extended(6))).toEqual([6, 7, 8]);
  });

  test("se encoge si se vuelve atrás, y conserva lo que ya estaba elegido", () => {
    expect(after(pressed(2), pressed(5), extended(8), extended(6))).toEqual([2, 5, 6]);
    expect(after(pressed(6.5), pressed(5), extended(8), extended(5))).toEqual([5, 6.5]);
  });

  test("sin haber pulsado ninguno, es solo ese", () => {
    expect(after(extended(6.5))).toEqual([6.5]);
  });

  test("con el teclado empieza donde está el foco, aunque antes se pulsara otro", () => {
    expect(after(pressed(2), (one) => moveTo(one, 7), extended(8, 7), extended(10, 8))).toEqual([
      2, 7, 8, 10,
    ]);
    // El foco llegó ahí de otra manera.
    expect(after(pressed(2), extended(11, 12))).toEqual([2, 11, 12]);
  });

  test("arrastrar desde uno marcado los desmarca", () => {
    const drag = (from: number, to: number) => (marcados: SueltosMarcados) =>
      dragTo(dragFrom(marcados, from), to, anime);
    expect(after(drag(3, 5))).toEqual([3, 4, 5]);
    const removing = [pressed(2), extended(7), drag(6, 4)];
    expect(after(...removing)).toEqual([2, 3, 7]);
    // Después, Mayús vuelve a marcar, y no devuelve los que quitó.
    expect(after(...removing, extended(12))).toEqual([2, 3, 6, 7, 8, 10, 11, 12]);
    expect(after(...removing, extended(5, 6))).toEqual([2, 3, 5, 6, 7]);
    expect(after(...removing, pressed(11), extended(12))).toEqual([2, 3, 7, 11, 12]);
  });
});

test("dice cuántos y cuáles van, y al pedirlos, que bajan igual", () => {
  expect(elegidosText([7])).toEqual({
    count: "1 elegido:",
    which: "el 7",
    confirm: "Descargar 1 Episodio",
  });
  expect(elegidosText([7, 8, 10, 11])).toEqual({
    count: "4 elegidos:",
    which: "el 7, 8, 10 y 11",
    confirm: "Descargar 4 Episodios",
  });
  expect(preguntaText([7])).toBe(
    "El 7 ya está en la cola. Baja igual, lo sigas o no. Si lo sigues, ahora eliges desde cuál.",
  );
  expect(preguntaText([7, 8, 9])).toBe(
    "Del 7 al 9 ya están en la cola. Bajan igual, lo sigas o no. Si lo sigues, ahora eliges desde cuál.",
  );
});
