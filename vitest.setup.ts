import { vi } from "vitest";

/** El margen de `vi.waitFor`: por defecto es de 1 s, y no se puede cambiar en la configuración. */
const timeout = 20_000;

const { waitFor } = vi;
vi.waitFor = (callback, options) =>
  waitFor(callback, typeof options === "number" ? options : { timeout, ...options });
