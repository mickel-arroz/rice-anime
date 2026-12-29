import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { focusLater, home, quitFromTray, test } from "./fixtures.ts";

test("anota en la carpeta de datos cuándo se pierde la conexión y cuándo termina", async ({
  openApp,
  startApi,
}, testInfo) => {
  let isBroken = false;
  const apiUrl = await startApi((request, response) => {
    if (isBroken) response.statusCode = 500;
    response.setHeader("content-type", "application/json");
    const now = new Date().toISOString();
    response.end(
      JSON.stringify(
        request.url === "/dispositivo"
          ? {
              id: request.headers["x-dispositivo-id"],
              name: "PC-DE-ANA",
              os: "Windows 11",
              linkedAt: now,
              lastSeenAt: now,
              downloadsSince: null,
            }
          : { id: "u1", name: "Ana Pérez", email: "ana@example.com", photoUrl: null },
      ),
    );
  });
  const app = await openApp(apiUrl, { sessionToken: "token-de-prueba" });
  const window = await app.firstWindow();
  await expect(home(window)).toBeVisible();

  isBroken = true;
  await focusLater(app);
  await expect(window.getByText("Sin conexión", { exact: true })).toBeVisible();
  // Con el corte abierto: al salir también se anota su final.
  await quitFromTray(app);

  const text = readFileSync(testInfo.outputPath("user-data", "registro-local.jsonl"), "utf8");
  const cortes = text
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line))
    .filter(({ corte }) => corte);
  expect(cortes).toEqual([
    {
      hora: expect.any(String),
      version: expect.any(String),
      corte: "empieza",
      clase: "error de la API",
    },
    { hora: expect.any(String), version: expect.any(String), corte: "termina" },
  ]);
  expect(text).not.toMatch(/ana|token|127\.0\.0\.1/i);
});
