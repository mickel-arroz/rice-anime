import { expect, test } from "vitest";
import { episodiosText, numbersSentence, numbersText } from "./numeros.ts";

const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);

test("dice qué Episodios son, y junta los seguidos", () => {
  expect(numbersText([25])).toBe("el 25");
  expect(numbersText([25, 26])).toBe("el 25 y 26");
  expect(numbersText(upTo(24))).toBe("del 1 al 24");
  expect(numbersText([7, 8, 10, 11])).toBe("el 7, 8, 10 y 11");
  expect(numbersText([...upTo(3), 5, 7.5, 9, 10, 11])).toBe("del 1 al 3, 5, 7.5 y del 9 al 11");
});

test("al empezar una frase, con mayúscula", () => {
  expect(numbersSentence([7, 8, 10, 11])).toBe("El 7, 8, 10 y 11");
  expect(numbersSentence(upTo(3))).toBe("Del 1 al 3");
});

test("cuenta los Episodios, en singular y en plural", () => {
  expect([0, 1, 12].map(episodiosText)).toEqual(["0 Episodios", "1 Episodio", "12 Episodios"]);
});
