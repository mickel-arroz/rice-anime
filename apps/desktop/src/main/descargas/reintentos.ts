import { maxDescargaRetries, type SitioId } from "@rice-anime/shared";
import { type Servidor, servidorKey } from "../sitios/adapter.ts";

/** Lo que falló quizá solo por ahora: un Servidor de video, la página de un Sitio, o la Descarga entera. */
export type Fuente = (Servidor & { sitio: SitioId }) | SitioId | "descarga";

const keyOf = (fuente: Fuente) =>
  typeof fuente === "string"
    ? fuente
    : // Sin el Sitio: si dos enlazan lo mismo, es el mismo Servidor.
      `${servidorKey(fuente.name)}/${fuente.playerUrl}`;

export type Reintentos = ReturnType<typeof createReintentos>;

/**
 * Los reintentos automáticos que lleva una Descarga. Cada fuente tiene los suyos: que se acaben los de un
 * Servidor no deja sin ellos al siguiente.
 */
export function createReintentos() {
  const used = new Map<string, number>();
  let total = 0;
  const usedBy = (fuente: Fuente) => used.get(keyOf(fuente)) ?? 0;
  /** ¿Le queda alguno, de los `max` de cada una? */
  const isLeft = (fuente: Fuente, max: number) =>
    total < maxDescargaRetries && usedBy(fuente) < max;

  return {
    isLeft,

    /**
     * Gasta uno de cada una de las que fallaron, que se vuelven a probar a la vez. Devuelve cuál es, desde el
     * 1, o `null` si ya no les queda ninguno.
     */
    use(fuentes: Fuente[], max: number): number | null {
      const left = fuentes.filter((fuente) => isLeft(fuente, max));
      if (left.length === 0) return null;
      total++;
      for (const fuente of left) used.set(keyOf(fuente), usedBy(fuente) + 1);
      return Math.max(...left.map(usedBy));
    },
  };
}
