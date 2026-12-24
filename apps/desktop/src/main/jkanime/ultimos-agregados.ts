import type { UltimoAgregado } from "@rice-anime/shared";
import type { JkanimeReading } from "../../shared/jkanime.ts";
import type { JkanimeBrowser, ReadOptions } from "./browser.ts";
import { readUltimosAgregados } from "./reader.ts";

interface UltimosAgregadosReaderOptions {
  browser: Pick<JkanimeBrowser, "read">;
  siteUrl: string;
}

export type UltimosAgregadosReader = ReturnType<typeof createUltimosAgregadosReader>;

/** Lee los Últimos agregados en la página de inicio de jkanime. */
export function createUltimosAgregadosReader({ browser, siteUrl }: UltimosAgregadosReaderOptions) {
  return {
    read: (options: ReadOptions): Promise<JkanimeReading<UltimoAgregado[]>> =>
      browser.read(siteUrl, ({ html }) => readUltimosAgregados(html), options),
  };
}
