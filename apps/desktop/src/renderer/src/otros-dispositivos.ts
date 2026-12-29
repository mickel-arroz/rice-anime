import type { AnimeEnDispositivo, FichaRef } from "@rice-anime/shared";
import { useEffect, useMemo, useState } from "react";
import type { DispositivosState } from "../../shared/dispositivos.ts";
import { momentInline } from "./dates.ts";

type EpisodioAlli = AnimeEnDispositivo["episodios"][number];

/** Lo que se le preguntó a la API: todavía no contesta, no se pudo saber, o la respuesta. */
type Respuesta<T> = { status: "loading" } | { status: "unknown" } | { status: "known"; value: T };

/** Lo que se sabe de un Anime en otro Dispositivo del Usuario. */
export interface OtroDispositivo {
  id: string;
  name: string;
  /** Lo que pasó allí con cada Episodio, por número. */
  episodios: Respuesta<ReadonlyMap<number, EpisodioAlli>>;
}

/** Los demás Dispositivos, en el orden de su pantalla, con lo suyo de ese Anime. */
export function useOtrosDispositivos(
  { sitio, slug }: FichaRef,
  { dispositivos, syncedAt }: DispositivosState,
): OtroDispositivo[] {
  const [answer, setAnswer] = useState<Respuesta<AnimeEnDispositivo[]>>({ status: "loading" });
  const hasOtros = dispositivos?.some(({ current }) => !current) ?? false;

  // Cada Sincronización vuelve a cargar los Dispositivos, y con ellos lo que bajaron.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `syncedAt` dice cuándo hubo otra.
  useEffect(() => {
    if (!hasOtros) return;
    let isCurrent = true;
    window.riceAnime
      .getAnimeEnDispositivos({ sitio, slug })
      .catch(() => null)
      .then((value) => {
        if (isCurrent) setAnswer(value ? { status: "known", value } : { status: "unknown" });
      });
    return () => {
      isCurrent = false;
    };
  }, [sitio, slug, hasOtros, syncedAt]);

  // Los mismos mientras no cambie nada: cada casilla los compara para no volver a pintarse.
  return useMemo(
    () =>
      (dispositivos ?? [])
        .filter(({ current }) => !current)
        .map(({ id, name }) => ({ id, name, episodios: episodiosOf(id, answer) })),
    [dispositivos, answer],
  );
}

function episodiosOf(
  id: string,
  answer: Respuesta<AnimeEnDispositivo[]>,
): OtroDispositivo["episodios"] {
  if (answer.status !== "known") return answer;
  const found = answer.value.find(({ dispositivoId }) => dispositivoId === id);
  return { status: "known", value: new Map(found?.episodios.map((one) => [one.number, one])) };
}

/** Qué pasó con un Episodio en otro Dispositivo, o `undefined` si nada o no se sabe. */
const alliOf = ({ episodios }: OtroDispositivo, number: number) =>
  episodios.status === "known" ? episodios.value.get(number) : undefined;

/** Allí hay una Descarga exitosa de ese Episodio. */
export const isDownloadedIn = (otro: OtroDispositivo, number: number) =>
  alliOf(otro, number)?.result === "completed";

const resultNames: Record<EpisodioAlli["result"], string> = {
  completed: "Descargado",
  failed: "Descarga fallida",
  cancelled: "Descarga cancelada",
};

/** Qué pasó allí con un Episodio, y cuándo: "Descargado, hoy, 18:20". */
export function alliText(otro: OtroDispositivo, number: number, now: Date) {
  if (otro.episodios.status === "unknown")
    return { text: "No pudimos comprobarlo", isFailed: false };
  const alli = alliOf(otro, number);
  if (!alli) return { text: "No lo tiene", isFailed: false };
  return {
    text: `${resultNames[alli.result]}, ${momentInline(new Date(alli.finishedAt), now)}`,
    isFailed: alli.result === "failed",
  };
}
