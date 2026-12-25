import {
  type EmparejamientoRequest,
  type EmparejamientoResult,
  emparejamientoPath,
  emparejamiento as emparejamientoSchema,
  type FichaPorEmparejar,
  type FichaRef,
  fichaPath,
  isSameTitle,
  nameKey,
  type SitioId,
  searchPageSize,
} from "@rice-anime/shared";
import type { SitioReading } from "../shared/sitios.ts";
import { json, readJson } from "./api-client.ts";
import { uploadFicha } from "./catalogo.ts";
import type { Session } from "./session.ts";
import type { ReadOptions } from "./sitios/browser.ts";
import type { Sitios } from "./sitios/sitios.ts";

export type LectorDeFichas = Pick<Sitios, "readAnime" | "readBusqueda">;

/**
 * Visita el Sitio cuando toca, con las opciones de cada quien. `null` es que no se pudo leer esa página, o no
 * se entendió, y las demás sí; falla si no se puede leer el Sitio.
 */
export type Visitar = <T>(
  read: (options: ReadOptions) => Promise<SitioReading<T>>,
) => Promise<{ value: T } | null>;

interface EmparejarOptions extends Pick<Session, "request"> {
  reader: LectorDeFichas;
  visit: Visitar;
}

/**
 * Busca en otro Sitio el Anime de una Ficha: primero con el mismo slug y después por su título. Si lo
 * encuentra, la API decide si está claro que es el mismo, y lo empareja. `null` es que falló una
 * página suya, y no se sabe nada.
 */
export async function emparejar(
  ficha: FichaPorEmparejar,
  sitio: SitioId,
  { request, reader, visit }: EmparejarOptions,
): Promise<{ result: EmparejamientoResult; ficha: FichaRef | null } | null> {
  const found = await search();
  if (!found) return null;
  const response = await request(emparejamientoPath(ficha, sitio), json("PUT", found));
  const { result } = await readJson(response, emparejamientoSchema);
  const isPaired = result === "paired" && found.found === "one";
  return { result, ficha: isPaired ? { sitio, slug: found.slug } : null };

  /** Lee una Ficha y, si existe, la deja en el Catálogo: la API la compara con la otra. */
  async function propose(slug: string): Promise<EmparejamientoRequest | "missing" | null> {
    const candidata = { sitio, slug };
    const read = await visit((options) => reader.readAnime(candidata, { known: null, ...options }));
    if (!read) return null;
    if (!read.value) return "missing";
    await uploadFicha(request, fichaPath(candidata), read.value.ficha);
    return { found: "one", slug };
  }

  async function search(): Promise<EmparejamientoRequest | null> {
    const { slug, title } = ficha;
    const same = await propose(slug);
    if (same !== "missing") return same;

    if (!nameKey(title)) return { found: "unclear" };
    const results = await visit((options) => reader.readBusqueda(sitio, title, options));
    if (!results) return null;
    const [candidate, ...others] = results.value.filter((one) => isSameTitle(one.title, title));
    // Con la página llena puede haber más en la siguiente, que no se lee.
    const isFull = results.value.length >= searchPageSize;
    if (!candidate) return { found: isFull ? "unclear" : "none" };
    if (others.length > 0 || isFull) return { found: "unclear" };
    const proposed = await propose(candidate.slug);
    return proposed === "missing" ? { found: "unclear" } : proposed;
  }
}
