import { fichaKey, type Visto } from "@rice-anime/shared";

const { compare } = new Intl.Collator("es");

/** Del último marcado al primero. Los que se marcaron a la vez, siempre en el mismo orden. */
export const ultimosMarcados = (vistos: Visto[]): Visto[] =>
  vistos.toSorted(
    (a, b) => Date.parse(b.markedAt) - Date.parse(a.markedAt) || compare(fichaKey(a), fichaKey(b)),
  );
