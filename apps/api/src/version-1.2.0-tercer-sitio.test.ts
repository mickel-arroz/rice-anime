import { animeav1, jkanime } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import { open120, prepareClock120, repetir } from "./testing-1.2.0.ts";
import { ejecutar } from "./testing-migracion.ts";

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

prepareClock120();

test("con otro Sitio activo entre los dos, la 1.2.0 sigue recibiendo lo mismo", async () => {
  const { api } = await open120({ activos: [animeav1, tercerSitio, jkanime] });
  await ejecutar(api.db, "tercer-sitio-1.2.0.sql");
  await repetir(api);
});

test("a la app que lo conoce sí le llega, y con sus Episodios", async () => {
  const activos = [animeav1, tercerSitio, jkanime];
  const { api, open } = await open120({ activos, conoce: "animeav1,animeflv,jkanime" });
  await ejecutar(api.db, "tercer-sitio-1.2.0.sql");
  const { get } = await open("ana@example.com", "0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001");

  const seguidos = (await get("/seguimientos")) as { slug: string; recentEpisodios: number[] }[];
  expect(seguidos.map(({ slug }) => slug)).toContain("trigun");
  expect(seguidos.find(({ slug }) => slug === "dororo")?.recentEpisodios).toEqual([1, 2, 3, 4]);
});
