import { type Sitio, type SitioId, sitioOf } from "./constants/sitios.ts";

/** Si ese Sitio está en la lista. */
export const isActivo = (activos: readonly Pick<Sitio, "id">[], id: SitioId) =>
  activos.some((sitio) => sitio.id === id);

/** Ese Sitio, tal como lo dice la lista de activos. Si está apagado, como lo conoce la app. */
export const sitioEn = (activos: readonly Sitio[], id: SitioId) =>
  activos.find((sitio) => sitio.id === id) ?? sitioOf(id);
