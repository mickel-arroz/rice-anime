import { expect, test } from "vitest";
import { createInternetCheck } from "./internet.ts";

const urls = ["https://uno.example/", "https://dos.example/"];

/** Comprueba internet con lo que responda cada dirección: un estado, o nada si no llega. */
function check(answers: (number | "never" | null)[], isConnected = true) {
  const asked: string[] = [];
  const hasInternet = createInternetCheck({
    urls,
    isConnected: () => isConnected,
    timeoutMs: 50,
    fetch: async (url, init) => {
      asked.push(String(url));
      const answer = answers[urls.indexOf(String(url))];
      if (answer === "never") {
        return new Promise((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () => reject(new Error("tarde"))),
        );
      }
      if (!answer) throw new TypeError("fetch failed");
      return new Response(null, { status: answer });
    },
  });
  return { result: hasInternet(), asked };
}

test("hay internet si contesta alguna, aunque la otra esté caída o no conteste", async () => {
  expect(await check([204, null]).result).toBe(true);
  expect(await check([null, 200]).result).toBe(true);
  expect(await check(["never", 200]).result).toBe(true);
});

test("no hay si no contesta ninguna, o si lo que contesta es la página de entrada de una red", async () => {
  expect(await check([null, null]).result).toBe(false);
  expect(await check(["never", "never"]).result).toBe(false);
  expect(await check([302, 511]).result).toBe(false);
});

test("sin ninguna red no pregunta nada", async () => {
  const { result, asked } = check([204, 200], false);
  expect(await result).toBe(false);
  expect(asked).toEqual([]);
});
