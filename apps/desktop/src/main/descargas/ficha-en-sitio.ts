import {
  type EmparejamientoResult,
  type FichaDeAnime,
  type FichaRef,
  type FichasDeAnime,
  fichaKey,
  isSameFicha,
  revisionPauseMs,
  type SitioId,
} from "@rice-anime/shared";
import { emparejar, type LectorDeFichas, type Visitar } from "../emparejar.ts";
import type { Session } from "../session.ts";
import { type ConActivos, getActivosDeLaApp } from "../sitios/activos.ts";
import { sleep } from "../sleep.ts";
import { VerificationNeededError } from "./enlaces.ts";
import { type FindFicha, SitioUnresponsiveError } from "./episodio-en-sitios.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

interface FindFichaOptions extends Pick<Session, "request">, ConActivos {
  reader: LectorDeFichas;
  /** Las que ya se sabe que son del mismo Anime. */
  fichasOf(ficha: FichaRef): FichaRef[];
  /** Pregunta a la API qué hay del Anime en cada Sitio, y se lo queda. `null` si no se pudo. */
  getFichas(ficha: FichaRef): Promise<FichasDeAnime | null>;
  /** Se buscó en un Sitio, y la API ya sabe cómo quedó. */
  onSearched(result: EmparejamientoResult): void;
}

/**
 * Dice qué Ficha tiene el Anime de un Episodio en un Sitio. En los de respaldo la busca la primera vez que
 * hace falta para bajar algo, y nunca antes. En el principal no la busca si ya tiene una en otro que se usa: es
 * otro paso, que no depende de las Descargas.
 */
export function createFindFicha(options: FindFichaOptions): FindFicha {
  const { request, reader, fichasOf, getFichas, onSearched } = options;
  const { getActivos = getActivosDeLaApp } = options;

  /** Lee el Sitio, con pausas entre una página y otra. */
  function createVisit(signal: AbortSignal): Visitar {
    let isFirst = true;
    return async (read) => {
      if (!isFirst) await sleep(revisionPauseMs, signal);
      isFirst = false;
      signal.throwIfAborted();
      // Si pide la verificación, de decírselo al Usuario se ocupa quien aparta el Episodio.
      const reading = await read({ signal, whenAsked: "skip" });
      signal.throwIfAborted();
      if (reading.status === "read") return { value: reading.value };
      if (reading.status === "changed") return null;
      if (reading.status === "verification") throw new VerificationNeededError(null);
      throw new SitioUnresponsiveError("El Sitio no responde");
    };
  }

  /**
   * Falla con `TransientEnlaceError` si la API no responde. Si no dice nada de ese Sitio es que se apagó, y la app
   * todavía no se enteró: ahí no hay nada que buscar.
   */
  async function getEn(ficha: FichaRef, sitio: SitioId) {
    const { sitios: found, apagadas = [] } = (await getFichas(ficha)) ?? {};
    if (!found) throw new TransientEnlaceError("La API no dijo qué Fichas tiene");
    const deSitio: FichaDeAnime = found.find((one) => one.sitio === sitio) ?? {
      ...{ sitio, estado: "missing", ficha: null },
    };
    const own = found.find((one) => one.ficha && isSameFicha({ ...one, ...one.ficha }, ficha));
    const apagada = apagadas.find((one) => isSameFicha(one, ficha));
    return { deSitio, title: own?.ficha?.title ?? apagada?.title ?? null };
  }

  return async ({ sitio: suyo, slug }, sitio, signal) => {
    const ficha = { sitio: suyo, slug };
    const suyas = fichasOf(ficha);
    const known = suyas.find((one) => one.sitio === sitio);
    if (known) return { status: "found", ficha: known };
    const [principal, ...respaldos] = getActivos();
    const isInRespaldo = respaldos.some(({ id }) => suyas.some((one) => one.sitio === id));
    if (sitio === principal?.id && isInRespaldo) return { status: "missing" };

    const { deSitio, title } = await getEn(ficha, sitio);
    signal.throwIfAborted();
    const { estado, isOutdated = false } = deSitio;
    if (deSitio.ficha) return { status: "found", ficha: { sitio, slug: deSitio.ficha.slug } };
    if (estado === "none" || title === null) return { status: "missing" };
    if (!isOutdated && estado === "missing") return { status: "missing" };
    if (!isOutdated && estado === "unclear") return { status: "unclear" };

    try {
      const visit = createVisit(signal);
      const found = await emparejar({ ...ficha, title }, sitio, { request, reader, visit });
      if (!found) return { status: "changed" };
      onSearched(found.result);
      if (found.result !== "paired") return { status: found.result };
      // Las del Anime son otras: hay que saberlo antes de crear su carpeta.
      const { ficha: paired } = (await getEn(ficha, sitio)).deSitio;
      return paired
        ? { status: "found", ficha: { sitio, slug: paired.slug } }
        : { status: "unclear" };
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof VerificationNeededError) return { status: "verification" };
      if (error instanceof TransientEnlaceError) throw error;
      throw new TransientEnlaceError(`No se pudo emparejar ${fichaKey(ficha)}`, { cause: error });
    }
  };
}
