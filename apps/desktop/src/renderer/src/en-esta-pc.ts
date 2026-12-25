import { type FichaRef, fichaKey, isSpecial, type Seguimiento } from "@rice-anime/shared";
import {
  type Cancelada,
  type DescargasState,
  type EpisodioApartado,
  type Exitosa,
  type Fallida,
  principalIn,
  type Terminada,
} from "../../shared/descargas.ts";
import { descargasFailure } from "./messages.ts";

/** Qué hay de un Episodio en esta PC. */
export type EnEstaPc = { number: number } & (
  | { state: "downloading" | "missing" | "changed" | "cancelled" }
  /** Con `readyAt`, acaba de publicarse y no empieza hasta entonces. */
  | { state: "queued"; readyAt: string | null }
  /** Con `last`, su archivo está bien y lo que no se pudo fue volver a descargarlo. */
  | { state: "downloaded"; exitosa: Exitosa; last: Fallida | Cancelada | null }
  | { state: "failed"; last: Fallida }
  /** Espera algo del Usuario. */
  | { state: "apart"; apartado: EpisodioApartado }
);
export type EnEstaPcState = EnEstaPc["state"];

export type Fuentes = Pick<
  DescargasState,
  "current" | "cola" | "apartados" | "terminadas" | "emparejados"
>;

/** Con qué se compara si dos cosas son del mismo Anime, aunque sean de Fichas distintas. */
function animeKeyIn({ emparejados }: Pick<Fuentes, "emparejados">) {
  const principalOf = principalIn(emparejados);
  return (ficha: FichaRef) => fichaKey(principalOf(ficha));
}

/** Si algo es del mismo Anime que esa Ficha. */
export function isSameAnimeIn(fuentes: Pick<Fuentes, "emparejados">, ficha: FichaRef) {
  const animeKey = animeKeyIn(fuentes);
  const wanted = animeKey(ficha);
  return (one: FichaRef) => animeKey(one) === wanted;
}

/** Hay algo bajando, en cola o que espera al Usuario. */
export const hasPendientes = ({
  current,
  cola,
  apartados,
}: Pick<Fuentes, "current" | "cola" | "apartados">) =>
  current !== null || (cola?.length ?? 0) > 0 || apartados.length > 0;

/**
 * Todo lo que hay de un Anime en esta PC, por número y desde cualquiera de sus Fichas: manda lo que está
 * por bajar; después, el archivo que sigue bien, y si no, lo último que pasó.
 */
export function enEstaPc(ficha: FichaRef, fuentes: Fuentes) {
  const { current, cola, apartados, terminadas } = fuentes;
  const isOfAnime = isSameAnimeIn(fuentes, ficha);
  const found = new Map<number, EnEstaPc>();
  const add = (one: EnEstaPc) => {
    if (!found.has(one.number)) found.set(one.number, one);
  };
  if (current && isOfAnime(current)) add({ number: current.number, state: "downloading" });
  for (const anime of cola ?? []) {
    if (!isOfAnime(anime)) continue;
    for (const { number, readyAt } of anime.episodios) add({ number, state: "queued", readyAt });
  }
  for (const one of apartados) {
    if (isOfAnime(one)) add({ number: one.number, state: "apart", apartado: one });
  }
  for (const one of terminadas) if (isOfAnime(one)) add(terminadaEnEstaPc(one));
  return found;
}

/**
 * Los que le faltan de un Anime a esta PC, en su orden: los no especiales desde el Episodio de inicio, sin
 * Descarga exitosa aquí y que no estén ya en cola ni esperen al Usuario. Ninguno si no lo sigue, o si no se
 * sabe qué está en cola.
 */
export function faltanEnEstaPc(
  ficha: FichaRef,
  numbers: number[],
  start: number | undefined,
  fuentes: Fuentes,
): number[] {
  const { current, cola, apartados, terminadas } = fuentes;
  if (start === undefined || !cola) return [];
  const isOfAnime = isSameAnimeIn(fuentes, ficha);
  const out = new Set(
    cola.filter(isOfAnime).flatMap(({ episodios }) => episodios.map(({ number }) => number)),
  );
  if (current && isOfAnime(current)) out.add(current.number);
  for (const one of apartados) if (isOfAnime(one)) out.add(one.number);
  for (const one of terminadas) if (one.exitosa && isOfAnime(one)) out.add(one.number);
  return numbers.filter((number) => number >= start && !isSpecial(number) && !out.has(number));
}

/** Todo lo que hay en esta PC de muchos Animes: cada uno mira solo lo suyo, porque en total pueden ser miles. */
export function enEstaPcByAnime({ terminadas, ...pendientes }: Fuentes) {
  const animeKey = animeKeyIn(pendientes);
  const byAnime = Map.groupBy(terminadas, animeKey);
  return (ficha: FichaRef) =>
    enEstaPc(ficha, { ...pendientes, terminadas: byAnime.get(animeKey(ficha)) ?? [] });
}

function terminadaEnEstaPc({ number, exitosa, last }: Terminada): EnEstaPc {
  if (exitosa?.problem === null) return { number, state: "downloaded", exitosa, last };
  if (last?.status === "failed") return { number, state: "failed", last };
  return { number, state: last?.status ?? exitosa?.problem ?? "missing" };
}

/**
 * Sin las fallidas que ya no se vuelven a intentar solas: las de un Anime que ya no sigue, salvo las que
 * pidió sin seguirlo. `seguimientos` es `null` si no se saben.
 */
export function fallidasAtendidas(
  terminadas: Terminada[],
  seguimientos: Pick<Seguimiento, "fichas">[] | null,
): Terminada[] {
  if (!seguimientos) return terminadas;
  const followed = new Set(seguimientos.flatMap(({ fichas }) => fichas.map(fichaKey)));
  return terminadas.flatMap((one) => {
    if (!isFallida(one) || one.startEpisodio === null || followed.has(fichaKey(one))) return one;
    // Su archivo, si lo hay, sigue en el disco.
    return one.exitosa ? { ...one, last: null } : [];
  });
}

export type TerminadaFallida = Terminada & { last: Fallida };
export const isFallida = (one: Terminada): one is TerminadaFallida => one.last?.status === "failed";

/** El último Episodio que bajó y sigue en su sitio. */
export function lastDownloaded(terminadas: Terminada[]): Terminada | undefined {
  const at = ({ exitosa }: Terminada) => exitosa?.finishedAt ?? "";
  // Son fechas ISO: por texto quedan en orden.
  return terminadas
    .filter(({ exitosa }) => exitosa?.problem === null)
    .toSorted((a, b) => at(b).localeCompare(at(a)))[0];
}

/** Lo que se cuenta y se elige solo mira en qué está cada uno. */
type InState = Pick<EnEstaPc, "number" | "state">;

/** Cómo se cuentan, en singular y en plural, y en qué orden. */
const counted: Partial<Record<EnEstaPcState, [one: string, many: string]>> = {
  downloading: ["bajando", "bajando"],
  queued: ["en cola", "en cola"],
  apart: ["te espera", "te esperan"],
  failed: ["falló", "fallaron"],
  missing: ["no está", "no están"],
  changed: ["cambió", "cambiaron"],
  cancelled: ["cancelada", "canceladas"],
};

export const countText = (state: EnEstaPcState, count: number) =>
  `${count} ${counted[state]?.[count === 1 ? 0 : 1]}`;

export const countOf = (all: InState[], wanted: EnEstaPcState) =>
  all.filter(({ state }) => state === wanted).length;

/** Lo que no está simplemente descargado: "1 bajando, 2 fallaron". Vacío si no hay nada así. */
export const attentionText = (all: InState[]) =>
  (Object.keys(counted) as EnEstaPcState[])
    .map((state) => [state, countOf(all, state)] as const)
    .filter(([, count]) => count > 0)
    .map(([state, count]) => countText(state, count))
    .join(", ");

/** Lo principal, para el Detalle: "3 descargados, 3 en cola, 2 te esperan, 1 falló". */
export function tallyText(all: InState[]) {
  const downloaded = countOf(all, "downloaded");
  const parts = [
    downloaded > 0 && `${downloaded} ${downloaded === 1 ? "descargado" : "descargados"}`,
    ...(["queued", "apart", "failed"] as const).map((state) => {
      const count = countOf(all, state);
      return count > 0 && countText(state, count);
    }),
  ];
  return parts.filter(Boolean).join(", ");
}

/** El que pide atención, para abrirse en él: el primero del primer estado que haya. */
export function firstOf<One extends InState>(all: One[], states: EnEstaPcState[]) {
  for (const wanted of states) {
    const found = all.find(({ state }) => state === wanted);
    if (found) return found;
  }
  return undefined;
}

interface SinDescargaContext {
  /** El Episodio de inicio, si el Usuario sigue el Anime. */
  start: number | undefined;
  /** Ese Episodio de inicio no existe, ni se espera. */
  isSoloNuevos: boolean;
  isDownloading: boolean;
  /** Se sabe qué le toca a esta PC. */
  isColaKnown: boolean;
}

/** Por qué un Episodio no está en esta PC ni va a bajar. */
export function sinDescargaInfo(number: number, context: SinDescargaContext) {
  if (isSpecial(number)) {
    return { title: "Episodio especial", text: "Los especiales no se descargan solos." };
  }
  const { start, isSoloNuevos, isDownloading, isColaKnown } = context;
  const text = () => {
    if (start === undefined) return "No sigues este Anime.";
    if (isSoloNuevos) return "Sigues solo los nuevos: lo ya publicado no se descarga.";
    if (number < start) return `Es anterior al ${start}, tu Episodio de inicio.`;
    if (!isDownloading) return "Esta PC no descarga sola.";
    if (!isColaKnown) return descargasFailure;
    return "Salió antes de que esta PC empezara a descargar.";
  };
  return { title: "Sin descargar", text: text() };
}
