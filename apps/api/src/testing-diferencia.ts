/**
 * La primera diferencia entre dos respuestas, o `null` si son iguales. Con `toEqual`, Vitest puede tardar horas en
 * dibujar las de una lista larga.
 */
export function primeraDiferencia(ahora: unknown, antes: unknown, donde = "$"): string | null {
  if (Object.is(ahora, antes)) return null;
  const areObjects = [ahora, antes].every((one) => typeof one === "object" && one !== null);
  if (!areObjects || Array.isArray(ahora) !== Array.isArray(antes))
    return `${donde}: ${corto(ahora)} en vez de ${corto(antes)}`;
  const [a, b] = [ahora as Record<string, unknown>, antes as Record<string, unknown>];
  for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
    const diferencia = primeraDiferencia(a[key], b[key], `${donde}.${key}`);
    if (diferencia) return diferencia;
  }
  return null;
}

const corto = (value: unknown) => String(JSON.stringify(value)).slice(0, 300);
