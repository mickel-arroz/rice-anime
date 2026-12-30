import { test } from "vitest";
import { open120, prepareClock120, repetir } from "./testing-1.2.0.ts";

prepareClock120();

test("la 1.2.0 recibe lo mismo que antes en todas sus peticiones", async () => {
  await repetir((await open120()).api);
});
