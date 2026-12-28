/** Los pétalos del fondo en esta PC. Queda guardado en el disco: no se cambian sus nombres. */
export interface AjusteDePetalos {
  isEnabled: boolean;
  /** En tanto por ciento de los originales. */
  size: number;
  /** En tanto por ciento de los originales. */
  count: number;
  /** A la que se mueven, en tanto por ciento de la original. */
  speed: number;
  /** En tanto por ciento: 0 es opaco. */
  transparency: number;
  /** Como "#e3a5b9". `null` es el original, que cambia con el tema. */
  color: string | null;
}

export const petalosOriginales: AjusteDePetalos = {
  ...{ isEnabled: true, size: 100, count: 100, speed: 100, transparency: 50, color: null },
};

/** Entre cuánto y cuánto se puede elegir, y de cuánto en cuánto. */
export const rangosDePetalos = {
  size: { min: 50, max: 250, step: 10 },
  count: { min: 20, max: 300, step: 10 },
  speed: { min: 20, max: 300, step: 10 },
  transparency: { min: 0, max: 90, step: 5 },
} as const;
export type MedidaDePetalos = keyof typeof rangosDePetalos;
