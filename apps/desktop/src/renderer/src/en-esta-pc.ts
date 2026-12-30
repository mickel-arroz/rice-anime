import {
  descargasVisiblesMs,
  type FichaRef,
  fichaKey,
  isSpecial,
  type Seguimiento,
} from "@rice-anime/shared";
import {
  animeKeyIn,
  type Cancelada,
  type DescargasDeEstaPc,
  type EpisodioApartado,
  type Exitosa,
  type Fallida,
  isSameAnimeIn,
  type Terminada,
} from "../../shared/descargas.ts";
import { sinSitioName } from "../../shared/sin-sitio.ts";
import type { CasillaState } from "./casillas.ts";
import type { Inicio } from "./episodio-inicio.ts";
import { descargasFailure } from "./messages.ts";

/** Qué hay de un Episodio en esta PC. */
export type EnEstaPc = { number: number } & (
  | { state: "downloading" | "paused" | "missing" | "changed" | "cancelled" }
  /** Espera a que haya un Sitio disponible con su Anime. */
  | { state: "no-sitio" }
  /** Con `readyAt`, acaba de publicarse y no empieza hasta entonces. */
  | { state: "queued"; readyAt: string | null }
  /** Con `last`, su archivo está bien y lo que no se pudo fue volver a descargarlo. */
  | { state: "downloaded"; exitosa: Exitosa; last: Fallida | Cancelada | null }
  | { state: "failed"; last: Fallida }
  /** Espera algo del Usuario. */
  | { state: "apart"; apartado: EpisodioApartado }
);
export type EnEstaPcState = EnEstaPc["state"];

/** Hay algo bajando, en cola o aparte. */
export const hasPendientes = ({
  current,
  cola,
  apartados,
  sinSitio,
}: Pick<DescargasDeEstaPc, "current" | "cola" | "apartados" | "sinSitio">) =>
  current !== null || (cola?.length ?? 0) > 0 || apartados.length + sinSitio.length > 0;

/** Qué pasa con lo que está en la cola, sin contar la que baja ni los que están aparte. */
export function colaStatus({
  cola,
  pausados,
}: Pick<DescargasDeEstaPc, "cola" | "pausados">): "going" | "paused" | "empty" {
  const count = cola?.flatMap(({ episodios }) => episodios).length ?? 0;
  if (count === 0) return "empty";
  return count > pausados.length ? "going" : "paused";
}

/**
 * Todo lo que hay de un Anime en esta PC, por número y desde cualquiera de sus Fichas: manda lo que está
 * por bajar; después, el archivo que sigue bien, y si no, lo último que pasó.
 */
export function enEstaPc(ficha: FichaRef, fuentes: DescargasDeEstaPc) {
  const { current, cola, pausados, apartados, sinSitio, terminadas } = fuentes;
  const isOfAnime = isSameAnimeIn(fuentes, ficha);
  const found = new Map<number, EnEstaPc>();
  const add = (one: EnEstaPc) => {
    if (!found.has(one.number)) found.set(one.number, one);
  };
  if (current && isOfAnime(current)) add({ number: current.number, state: "downloading" });
  const enPausa = new Set(pausados.filter(isOfAnime).map(({ number }) => number));
  for (const anime of cola ?? []) {
    if (!isOfAnime(anime)) continue;
    for (const { number, readyAt } of anime.episodios) {
      add(enPausa.has(number) ? { number, state: "paused" } : { number, state: "queued", readyAt });
    }
  }
  for (const one of apartados) {
    if (isOfAnime(one)) add({ number: one.number, state: "apart", apartado: one });
  }
  for (const one of sinSitio) if (isOfAnime(one)) add({ number: one.number, state: "no-sitio" });
  for (const one of terminadas) if (isOfAnime(one)) add(terminadaEnEstaPc(one));
  return found;
}

/** Todo lo que hay en esta PC de muchos Animes: cada uno mira solo lo suyo, porque en total pueden ser miles. */
export function enEstaPcByAnime({ terminadas, ...pendientes }: DescargasDeEstaPc) {
  const animeKey = animeKeyIn(pendientes);
  const byAnime = Map.groupBy(terminadas, animeKey);
  return (ficha: FichaRef) =>
    enEstaPc(ficha, { ...pendientes, terminadas: byAnime.get(animeKey(ficha)) ?? [] });
}

/** Cómo está la casilla de un Episodio, también si en esta PC no hay nada de él. */
export const casillaStateOf = (enPc: ReadonlyMap<number, EnEstaPc>, number: number): CasillaState =>
  enPc.get(number)?.state ?? (isSpecial(number) ? "special" : "off");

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

/** Las que terminaron hace poco: las que salen en Descargas. Un Episodio cuenta desde lo último que pasó con él. */
export function recientes(terminadas: Terminada[], now: Date): Terminada[] {
  const since = now.getTime() - descargasVisiblesMs;
  return terminadas.filter(({ exitosa, last }) => {
    const at = (last ?? exitosa)?.finishedAt;
    return at !== undefined && Date.parse(at) >= since;
  });
}

export type TerminadaFallida = Terminada & { last: Fallida };
export const isFallida = (one: Terminada): one is TerminadaFallida => one.last?.status === "failed";

/** El último Episodio que bajó y sigue en su sitio. No uno que ya estaba en el disco. */
export function lastDownloaded(terminadas: Terminada[]): Terminada | undefined {
  const at = ({ exitosa }: Terminada) => exitosa?.finishedAt ?? "";
  // Son fechas ISO: por texto quedan en orden.
  return terminadas
    .filter(({ exitosa }) => exitosa?.problem === null && !exitosa.alreadyOnDisk)
    .toSorted((a, b) => at(b).localeCompare(at(a)))[0];
}

/** Lo que se cuenta y se elige solo mira en qué está cada uno. */
type InState = Pick<EnEstaPc, "number" | "state">;

/** Cómo se cuentan, en singular y en plural, y en qué orden. */
const counted: Partial<Record<EnEstaPcState, [one: string, many: string]>> = {
  downloading: ["bajando", "bajando"],
  queued: ["en cola", "en cola"],
  paused: ["en pausa", "en pausa"],
  apart: ["te espera", "te esperan"],
  "no-sitio": ["sin sitio", "sin sitio"],
  failed: ["falló", "fallaron"],
  missing: ["no está", "no están"],
  changed: ["cambió", "cambiaron"],
  cancelled: ["cancelada", "canceladas"],
};

export const stateCountText = (state: EnEstaPcState, count: number) =>
  `${count} ${counted[state]?.[count === 1 ? 0 : 1]}`;

export const countOf = (all: InState[], wanted: EnEstaPcState) =>
  all.filter(({ state }) => state === wanted).length;

const enCola: ReadonlySet<CasillaState> = new Set([
  "downloading",
  "queued",
  "paused",
  "apart",
  "no-sitio",
]);
/** Está en la cola, también si baja, está en pausa o aparte. */
export const isEnCola = (state: CasillaState) => enCola.has(state);
export const enColaCount = (all: InState[]) => all.filter(({ state }) => isEnCola(state)).length;

/** Lo que no está simplemente descargado: "1 bajando, 2 fallaron". Vacío si no hay nada así. */
export const attentionText = (all: InState[]) =>
  (Object.keys(counted) as EnEstaPcState[])
    .map((state) => [state, countOf(all, state)] as const)
    .filter(([, count]) => count > 0)
    .map(([state, count]) => stateCountText(state, count))
    .join(", ");

/** Lo principal, para el Detalle: "3 descargados, 3 en cola, 2 te esperan, 1 falló". */
export function tallyText(all: InState[]) {
  const downloaded = countOf(all, "downloaded");
  const parts = [
    downloaded > 0 && `${downloaded} ${downloaded === 1 ? "descargado" : "descargados"}`,
    ...(["queued", "paused", "apart", "no-sitio", "failed"] as const).map((state) => {
      const count = countOf(all, state);
      return count > 0 && stateCountText(state, count);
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

/** En el que se abre el Detalle, si alguno pide atención. Un video que se borró o se movió es algo normal. */
export const pideAtencion = <One extends InState>(all: One[]) =>
  firstOf(all, ["apart", "failed", "downloading", "changed"]);

/** De uno que solo tenía un Sitio que se apagó. */
export const noDisponibleInfo = {
  title: sinSitioName,
  text: "Ningún sitio puede darlo ahora. Podrás pedirlo cuando alguno lo tenga.",
};

interface SinDescargaContext {
  /** Si el Usuario sigue el Anime. */
  inicio: Inicio | undefined;
  isDownloading: boolean;
  /** Se sabe qué le toca a esta PC. */
  isColaKnown: boolean;
}

/** Por qué un Episodio no está en esta PC ni va a bajar. */
export function sinDescargaInfo(number: number, context: SinDescargaContext) {
  if (isSpecial(number)) {
    return { title: "Episodio especial", text: "Los especiales no se descargan solos." };
  }
  const { inicio, isDownloading, isColaKnown } = context;
  const text = () => {
    if (!inicio) return "No sigues este Anime.";
    if (inicio.isSoloNuevos) return "Sigues solo los nuevos: lo ya publicado no se descarga.";
    if (number < inicio.number) return `Es anterior al ${inicio.number}, tu Episodio de inicio.`;
    if (!isDownloading) return "Esta PC no descarga sola.";
    if (!isColaKnown) return descargasFailure;
    return "Salió antes de que esta PC empezara a descargar.";
  };
  return { title: "Sin descargar", text: text() };
}
