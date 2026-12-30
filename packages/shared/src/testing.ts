import type { Sitio, SitioId } from "./constants/sitios.ts";

/*
 * Solo para las pruebas: nada de la app ni de la API lo importa.
 */

type Constantes = typeof import("./constants/sitios.ts");

/**
 * Un tercer Sitio, libre, que la app todavía no conoce. El `as` solo está aquí: al añadir el de verdad, esto pasa a
 * ser él y las pruebas que lo usan no cambian.
 */
export const tercerSitio: Sitio = {
  id: "animeflv" as SitioId,
  name: "AnimeFLV",
  url: "https://animeflv.test/",
  imagesUrl: "https://cdn.animeflv.test/",
  isLibre: true,
  hasCoversInRelacionados: true,
};

/**
 * Hace que también se conozca el tercer Sitio, en todo el archivo de pruebas que lo pida así:
 *
 * ```ts
 * vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
 *   (await import("@rice-anime/shared/testing")).conTercerSitio(original),
 * );
 * ```
 *
 * No lo activa: para eso se da otra lista de activos.
 */
export async function conTercerSitio(original: () => Promise<Constantes>): Promise<Constantes> {
  const constantes = await original();
  if (constantes.sitiosConocidos.some(({ id }) => id === tercerSitio.id)) return constantes;
  const conocidos = [
    ...constantes.sitiosConocidos,
    tercerSitio,
  ] as readonly Sitio[] as Constantes["sitiosConocidos"];
  return {
    ...constantes,
    sitios: conocidos,
    sitiosConocidos: conocidos,
    sitioOf: (id) => (id === tercerSitio.id ? tercerSitio : constantes.sitioOf(id)),
    porSitio: (of) => ({ ...constantes.porSitio(of), [tercerSitio.id]: of(tercerSitio.id) }),
    fichaPaths: { ...constantes.fichaPaths, [tercerSitio.id]: (slug: string) => `anime/${slug}` },
    episodioPaths: {
      ...constantes.episodioPaths,
      [tercerSitio.id]: (slug: string, number: number) => `ver/${slug}-${number}`,
    },
  };
}
