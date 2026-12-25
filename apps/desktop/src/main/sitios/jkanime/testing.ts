import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "../adapter.ts";

export const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", name), "utf8");

export const verificationPage: Page = { status: 403, html: fixture("verificacion.html") };

/** Los Episodios de un Anime, uno por número, con ids que no se repiten. */
export const episodiosUpTo = (last: number) =>
  Array.from({ length: last }, (_, index) => ({ id: 5000 + index, number: index + 1 }));

/** Una respuesta de Episodios como las de los fixtures, para listas que no están en ellos. */
export function episodioPageJson(episodios: { id: number; number: number }[], page: number) {
  const perPage = 16;
  return JSON.stringify({
    current_page: page,
    last_page: Math.max(1, Math.ceil(episodios.length / perPage)),
    per_page: perPage,
    total: episodios.length,
    data: episodios.slice((page - 1) * perPage, page * perPage),
  });
}
