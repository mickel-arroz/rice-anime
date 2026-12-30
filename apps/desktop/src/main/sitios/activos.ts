import { isDeepStrictEqual } from "node:util";
import {
  readSitiosActivos,
  type Sitio,
  type SitioActivo,
  type SitioId,
  sitioOf,
  sitiosActivos,
} from "@rice-anime/shared";
import { createJsonFile } from "../json-file.ts";

/** Los Sitios que se usan ahora, por prioridad. */
export type GetActivos = () => readonly Sitio[];

export interface ConActivos {
  /** Puede cambiar con la app abierta: se vuelve a preguntar cada vez. Sin decirlo, los que trae la app. */
  getActivos?: GetActivos | undefined;
}

export const getActivosDeLaApp: GetActivos = () => sitiosActivos;

/** Si es libre ahora. De uno apagado, lo que dice la app. */
export const isLibreEn = (activos: readonly Sitio[], id: SitioId) =>
  (activos.find((sitio) => sitio.id === id) ?? sitioOf(id)).isLibre;

interface ActivosOptions {
  /** Donde se recuerda la última lista. */
  file: string;
  /** Los que trae esta versión: los de la primera vez. */
  deLaApp?: readonly Sitio[] | undefined;
  /** Cambió la lista. */
  onChange(): void;
}

/** Lo que dice la API de cada uno, que es lo que se guarda. */
const dichos = (activos: readonly Sitio[]): SitioActivo[] =>
  activos.map(({ id, isLibre }) => ({ id, isLibre }));
const isSame = (a: readonly Sitio[], b: readonly Sitio[]) =>
  isDeepStrictEqual(dichos(a), dichos(b));

/** Los Sitios activos que dice la API. Recuerda la última lista para cuando no haya conexión. */
export function createActivos({ file, deLaApp = sitiosActivos, onChange }: ActivosOptions) {
  const saved = createJsonFile<unknown>(file, { parse: (data) => data }, null);
  let remembered = readSitiosActivos(saved.get());
  let current: readonly Sitio[] = remembered.length > 0 ? remembered : deLaApp;

  return {
    get: () => current,

    /**
     * La lista que mandó la API, sin comprobar. Si no manda ninguna, o esta versión no conoce a nadie de ella, sigue
     * la que había: sin ningún Sitio la app no serviría para nada.
     */
    learn(data: unknown) {
      const next = readSitiosActivos(data);
      if (next.length === 0) return;
      if (!isSame(next, remembered)) {
        try {
          saved.set(dichos(next));
          // Solo si se guardó: si no, se intenta otra vez en la siguiente comprobación.
          remembered = next;
        } catch (error) {
          console.error("No se pudo guardar qué Sitios están activos:", error);
        }
      }
      // Se repite en cada comprobación de la sesión.
      if (isSame(next, current)) return;
      current = next;
      onChange();
    },
  };
}
