import { isSpecial } from "@rice-anime/shared";
import type {
  DescargaExitosa,
  DescargaFallida,
  DescargasState,
  Terminadas,
} from "../../shared/descargas.ts";
import { descargasFailure } from "./messages.ts";

/** Qué hay de un Episodio en esta PC. */
export type EnEstaPcState =
  "downloading" | "queued" | "downloaded" | "missing" | "changed" | "failed" | "cancelled";

export interface EnEstaPc {
  number: number;
  state: EnEstaPcState;
  /** La exitosa, si ya bajó. */
  descarga?: DescargaExitosa;
  /** La fallida, si falló. */
  fallida?: DescargaFallida;
}

export type Fuentes = Pick<DescargasState, "current" | "cola"> & Terminadas;

/** Todo lo que hay de un Anime en esta PC, por número: manda lo pendiente, y después lo último. */
export function enEstaPc(slug: string, fuentes: Fuentes): Map<number, EnEstaPc> {
  const { current, cola, exitosas, fallidas, canceladas } = fuentes;
  const found = new Map<number, EnEstaPc>();
  const add = (one: EnEstaPc) => {
    if (!found.has(one.number)) found.set(one.number, one);
  };
  if (current?.slug === slug) add({ number: current.number, state: "downloading" });
  for (const anime of cola ?? []) {
    if (anime.slug !== slug) continue;
    for (const number of anime.episodios) add({ number, state: "queued" });
  }
  const terminadas = [
    ...exitosas.map((descarga) => ({
      descarga,
      state: descarga.problem ?? ("downloaded" as const),
      ...keyOf(descarga),
    })),
    ...fallidas.map((fallida) => ({ fallida, state: "failed" as const, ...keyOf(fallida) })),
    ...canceladas.map((cancelada) => ({ state: "cancelled" as const, ...keyOf(cancelada) })),
  ];
  // Fechas ISO: por texto quedan en orden.
  const latest = terminadas
    .filter((one) => one.slug === slug)
    .toSorted((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  for (const { slug: _slug, finishedAt: _finishedAt, ...one } of latest) add(one);
  return found;
}

const keyOf = ({
  slug,
  number,
  finishedAt,
}: Record<"slug" | "finishedAt", string> & { number: number }) => ({
  slug,
  number,
  finishedAt,
});

/** Cómo se cuentan, en singular y en plural, y en qué orden. */
const counted: Partial<Record<EnEstaPcState, [one: string, many: string]>> = {
  downloading: ["bajando", "bajando"],
  queued: ["en cola", "en cola"],
  failed: ["falló", "fallaron"],
  missing: ["no está", "no están"],
  changed: ["cambió", "cambiaron"],
  cancelled: ["cancelada", "canceladas"],
};

export const countText = (state: EnEstaPcState, count: number) =>
  `${count} ${counted[state]?.[count === 1 ? 0 : 1]}`;

const countOf = (all: EnEstaPc[], wanted: EnEstaPcState) =>
  all.filter(({ state }) => state === wanted).length;

/** Lo que no está simplemente descargado: "1 bajando, 2 fallaron". Vacío si no hay nada así. */
export const pendingText = (all: EnEstaPc[]) =>
  (Object.keys(counted) as EnEstaPcState[])
    .map((state) => [state, countOf(all, state)] as const)
    .filter(([, count]) => count > 0)
    .map(([state, count]) => countText(state, count))
    .join(", ");

/** Lo principal, para el Detalle: "3 descargados, 3 en cola, 1 falló". */
export function tallyText(all: EnEstaPc[]) {
  const downloaded = countOf(all, "downloaded");
  const parts = [
    downloaded > 0 && `${downloaded} ${downloaded === 1 ? "descargado" : "descargados"}`,
    ...(["queued", "failed"] as const).map((state) => {
      const count = countOf(all, state);
      return count > 0 && countText(state, count);
    }),
  ];
  return parts.filter(Boolean).join(", ");
}

/** El que pide atención, para abrirse en él: el primero del primer estado que haya. */
export function firstOf(all: EnEstaPc[], states: EnEstaPcState[]) {
  for (const wanted of states) {
    const found = all.find(({ state }) => state === wanted);
    if (found) return found;
  }
  return undefined;
}

interface SinDescargaContext {
  /** El Episodio de inicio, si el Usuario sigue el Anime. */
  start: number | undefined;
  isDownloading: boolean;
  /** Se sabe qué le toca a esta PC. */
  isColaKnown: boolean;
}

/** Por qué un Episodio no está en esta PC ni va a bajar. */
export function sinDescargaInfo(number: number, context: SinDescargaContext) {
  if (isSpecial(number)) {
    return { title: "Episodio especial", text: "Los especiales no se descargan solos." };
  }
  const { start, isDownloading, isColaKnown } = context;
  const text = () => {
    if (start === undefined) return "No sigues este Anime.";
    if (number < start) return `Es anterior al ${start}, tu Episodio de inicio.`;
    if (!isDownloading) return "Esta PC no descarga episodios.";
    if (!isColaKnown) return descargasFailure;
    return "Salió antes de que esta PC empezara a descargar.";
  };
  return { title: "Sin descargar", text: text() };
}
