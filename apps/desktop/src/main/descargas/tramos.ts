/** Un trozo de un archivo: desde un byte hasta otro, que ya no es suyo. */
export interface Tramo {
  start: number;
  end: number;
}

export const bytesOf = (tramos: readonly Tramo[]) =>
  tramos.reduce((sum, { start, end }) => sum + end - start, 0);

/** Si pueden ser los de un archivo de ese tamaño: en orden, con algo cada uno, y sin tocarse. */
export const areValid = (tramos: readonly Tramo[], totalBytes: number) =>
  tramos.every(
    ({ start, end }, index) =>
      start > (tramos[index - 1]?.end ?? -1) && start < end && end <= totalBytes,
  );

export type Tramos = ReturnType<typeof createTramos>;

/** Qué hay ya de un archivo que se baja por varios sitios a la vez, y qué está bajando cada uno. */
export function createTramos(totalBytes: number, saved: readonly Tramo[] = []) {
  let written: readonly Tramo[] = saved;
  /** Lo que le falta a cada uno: su comienzo avanza con lo que escribe. */
  const taken = new Set<Tramo>();

  /** El primer hueco del que no se encarga nadie, desde ese byte. */
  function findFree(from: number): Tramo | null {
    let start = from;
    for (const busy of [...written, ...taken].sort((a, b) => a.start - b.start)) {
      if (busy.start > start) return { start, end: busy.start };
      start = Math.max(start, busy.end);
    }
    return start < totalBytes ? { start, end: totalBytes } : null;
  }

  return {
    totalBytes,

    /** Se encarga del primer hueco desde ese byte, o de su comienzo. `null` si no queda ninguno. */
    take(maxBytes: number, from = 0): Tramo | null {
      const free = findFree(from);
      if (!free) return null;
      const tramo = { start: free.start, end: Math.min(free.end, free.start + maxBytes) };
      taken.add(tramo);
      return tramo;
    },

    /** Alarga uno que ya se tomó con lo que va justo detrás. `false` si de eso ya se encarga otro. */
    extend(tramo: Tramo, maxBytes: number) {
      const free = findFree(tramo.end);
      if (free?.start !== tramo.end) return false;
      tramo.end = Math.min(free.end, tramo.end + maxBytes);
      return true;
    },

    /** Ya está en el archivo ese comienzo del tramo. */
    wrote(tramo: Tramo, bytes: number) {
      const { start } = tramo;
      const end = start + bytes;
      const before = written.find((one) => one.end === start);
      const after = written.find((one) => one.start === end);
      const joined = { start: before?.start ?? start, end: after?.end ?? end };
      written = [...written.filter((one) => one !== before && one !== after), joined].sort(
        (a, b) => a.start - b.start,
      );
      tramo.start = end;
    },

    /** Ya no se encarga nadie de lo que le falte. */
    release: (tramo: Tramo) => void taken.delete(tramo),

    /** Lo que hay escrito. No cambia con lo que se escriba después. */
    getWritten: () => written,
    receivedBytes: () => bytesOf(written),
    isWhole: () => bytesOf(written) === totalBytes,
  };
}
