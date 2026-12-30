import { vi } from "vitest";
import {
  animeav1,
  jkanime,
  type Sitio,
  sitiosActivos,
} from "./packages/shared/src/constants/sitios.ts";

/** El margen de `vi.waitFor`: por defecto es de 1 s, y no se puede cambiar en la configuración. */
const timeout = 20_000;

const { waitFor } = vi;
vi.waitFor = (callback, options) =>
  waitFor(callback, typeof options === "number" ? options : { timeout, ...options });

// Las pruebas tienen su propia lista de activos: apagar un Sitio, o añadir otro, no hace fallar a las que no la dan.
(sitiosActivos as Sitio[]).splice(0, sitiosActivos.length, animeav1, jkanime);
