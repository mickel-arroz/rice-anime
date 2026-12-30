import { describe, expect, test } from "vitest";
import {
  alAbrir,
  type Detalle,
  type DetalleAction,
  isVigente,
  type Modo,
  reduceDetalle,
} from "./modo-del-detalle.ts";
import { press as pressSuelto } from "./sueltos.ts";

const after = (...actions: DetalleAction[]): Detalle => actions.reduce(reduceDetalle, alAbrir);

const change: DetalleAction = { type: "change", choice: { option: "from", from: 9 } };
const mark: DetalleAction = {
  type: "mark",
  mark: (marcados) => pressSuelto(marcados, 3, { numbers: [1, 2, 3], canPick: () => true }),
};
const askingThree: DetalleAction = { type: "asking", numbers: [3] };
const asked = (canFollow: boolean): DetalleAction => ({ type: "asked", numbers: [3], canFollow });
const leave = (name: Modo["name"]): DetalleAction => ({ type: "leave", name });

describe("solo una cosa a la vez", () => {
  test("empezar a elegir algo sustituye a lo que hubiera", () => {
    expect(after({ type: "sueltos" }, change).modo.name).toBe("inicio");
    expect(after(change, { type: "sueltos" }).modo.name).toBe("sueltos");
  });

  test("decir que sí a la pregunta pasa a elegir desde cuándo", () => {
    const { modo } = after({ type: "sueltos" }, askingThree, asked(true), { type: "follow" });
    expect(modo).toMatchObject({ name: "inicio", kind: "follow" });
  });

  test("la pregunta no interrumpe lo que esté eligiendo", () => {
    expect(after(asked(true)).modo).toEqual({ name: "pregunta", numbers: [3] });
    expect(after({ type: "follow" }, asked(true)).modo.name).toBe("inicio");
    expect(after({ type: "sueltos" }, asked(true)).modo.name).toBe("sueltos");
  });

  test("terminar con un modo no cierra el que vino después", () => {
    expect(after(change, { type: "sueltos" }, leave("inicio")).modo.name).toBe("sueltos");
    expect(after(asked(true), { type: "follow" }, leave("pregunta")).modo.name).toBe("inicio");
  });
});

describe("elegir sueltos", () => {
  test("empieza siempre sin ninguno marcado", () => {
    const { modo } = after({ type: "sueltos" }, mark, leave("sueltos"), { type: "sueltos" });
    expect(modo).toEqual(after({ type: "sueltos" }).modo);
  });

  test("si no se pudieron pedir, siguen elegidos", () => {
    const elegidos = after({ type: "sueltos" }, mark);
    const failed = [askingThree, { type: "asking", numbers: null } as const];
    expect(failed.reduce(reduceDetalle, elegidos)).toEqual(elegidos);
  });

  test("ya pedidos, pregunta si también quiere seguirlo solo si viene al caso", () => {
    expect(after({ type: "sueltos" }, askingThree, asked(true)).modo.name).toBe("pregunta");
    expect(after({ type: "sueltos" }, askingThree, asked(false)).modo.name).toBe("ver");
  });
});

describe("a dónde vuelve el foco", () => {
  test("al botón que abrió lo último, y no al de antes", () => {
    expect(after(change, leave("inicio")).vuelveDe).toBe("change");
    const both = after(change, leave("inicio"), { type: "sueltos" }, leave("sueltos"));
    expect(both.vuelveDe).toBe("sueltos");
  });

  test("a ninguno mientras elige, ni si se cerró solo", () => {
    expect(after(change, leave("inicio"), { type: "sueltos" }).vuelveDe).toBeNull();
    expect(after(change, { type: "expire" })).toEqual(alAbrir);
  });
});

describe("la casilla abierta", () => {
  const press = (number: number, isOpen = false): DetalleAction => ({
    type: "press",
    number,
    isOpen,
  });
  const proposed = (...actions: DetalleAction[]) => {
    const { modo } = after(...actions, { type: "follow" });
    return modo.name === "inicio" ? modo.choice : null;
  };

  test("se propone para empezar solo si la pulsó, y no es un especial", () => {
    expect(proposed(press(5))).toEqual({ option: "from", from: 5 });
    expect(proposed({ type: "keep", number: 5 })).toEqual({ option: "from", from: null });
    expect(proposed(press(6.5))).toEqual({ option: "from", from: null });
  });

  test("pulsarla otra vez la cierra y no propone nada; pulsar otra la abre", () => {
    expect(after(press(5), press(5, true)).casilla).toBe("closed");
    expect(proposed(press(5), press(5, true))).toEqual({ option: "from", from: null });
    expect(after(press(5), press(5, true), press(4)).casilla).toEqual({
      number: 4,
      isPressed: true,
    });
  });

  test("hacer algo en la que pulsó no le quita que la pulsó", () => {
    const keep: DetalleAction = { type: "keep", number: 5 };
    expect(after(press(5), keep).casilla).toEqual({
      number: 5,
      isPressed: true,
    });
    expect(after(press(4), keep).casilla).toEqual({
      number: 5,
      isPressed: false,
    });
  });
});

test("elegir para seguirlo y la pregunta piden que no lo siga, y cambiar el inicio, que sí", () => {
  const vigentes = (isFollowed: boolean | null) =>
    [after({ type: "follow" }), after(change), after(asked(true)), after({ type: "sueltos" })].map(
      ({ modo }) => isVigente(modo, isFollowed),
    );
  expect(vigentes(false)).toEqual([true, false, true, true]);
  expect(vigentes(true)).toEqual([false, true, false, true]);
  // Mientras no se sabe, no se cierra nada.
  expect(vigentes(null)).toEqual([true, true, true, true]);
});
