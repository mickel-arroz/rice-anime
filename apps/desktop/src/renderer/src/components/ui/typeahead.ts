/**
 * La opción a la que lleva escribir `typed`: la primera que empieza así, desde la actual y dando la vuelta.
 * Repetir una letra pasa por las que empiezan por ella. -1 si no hay ninguna.
 */
export function findTyped(labels: string[], current: number, typed: string) {
  const plainLabels = labels.map(plain);
  const wanted = plain(typed);
  const seek = (start: string, from: number) => {
    const positions = labels.map((_, step) => (from + step) % labels.length);
    return positions.find((position) => plainLabels[position]?.startsWith(start)) ?? -1;
  };
  const [first = ""] = wanted;
  // La primera letra busca otra; las siguientes concretan la que ya se encontró.
  const found = wanted === first ? -1 : seek(wanted, Math.max(current, 0));
  const isRepeated = [...wanted].every((letter) => letter === first);
  return found === -1 && isRepeated ? seek(first, current + 1) : found;
}

/** Sin mayúsculas ni tildes. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
