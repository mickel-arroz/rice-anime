import {
  type AnimeEnCola,
  type DescargaReason,
  type FichaRef,
  fichaKey,
  isSpecial,
  type Sitio,
  type SitioId,
} from "@rice-anime/shared";
import type { CarpetaProblem } from "./ajustes.ts";

/** Lo que ya bajó de un video, y que no habrá que repetir. */
export interface SavedVideo {
  receivedBytes: number;
  totalBytes: number;
}

/** De qué Episodio se habla, y de qué Ficha es. */
export interface EpisodioRef extends FichaRef {
  number: number;
}
/** Un Episodio en un solo texto. Queda en los datos guardados: no se cambia. */
export const keyOf = (episodio: EpisodioRef) => `${fichaKey(episodio)}/${episodio.number}`;
export const isSameEpisodio = (a: EpisodioRef, b: EpisodioRef) => keyOf(a) === keyOf(b);

export type FalloReason = Exclude<DescargaReason, "already-on-disk">;

/** Lo que se encontró en un Sitio al buscar en él un Episodio. */
export interface SitioMirado {
  sitio: SitioId;
  /**
   * `servidores`: lo tiene. `missing`: no lo tiene, ni quizá el Anime. `verification`: sus reproductores la
   * piden aunque ya se pasó. Lo demás es que no se pudo leer.
   */
  found: "servidores" | "missing" | "dubbed-only" | "unresponsive" | "changed" | "verification";
  /** Cuántos Servidores de video tiene para él. */
  servidores: number;
}

/** Por qué no se pudo bajar un Episodio, con lo que hace falta para explicarlo. */
export interface Fallo {
  reason: FalloReason;
  /** Los Sitios que se llegaron a mirar, en el orden en que se usan. */
  sitios: SitioMirado[];
  /** La carpeta en la que no se pudo escribir, o el nombre del archivo que estorba. */
  path: string | null;
  saved: SavedVideo | null;
}

/** Lo que tiene parada a la cola. No es culpa de ningún Episodio, y sigue sola cuando se arregla. */
export type WaitCause =
  /**
   * `path` es la Carpeta raíz. `rule`, lo que no se cumple: el mínimo libre para empezar, o que quepa
   * el video. `missingBytes`, lo que falta liberar, si se sabe.
   */
  | { name: "no-space"; path: string; rule: "minimum"; missingBytes: number }
  | { name: "no-space"; path: string; rule: "video"; missingBytes: number | null }
  /** No está la Carpeta raíz, o no se puede usar. `path` es `null` si no hay ninguna elegida. */
  | { name: "no-folder"; path: string | null; problem: CarpetaProblem }
  /** Esta PC no tiene internet. */
  | { name: "no-internet" };

/**
 * Lo que un Episodio necesita del Usuario. Mientras tanto está apartado: sigue en la cola, y los demás no
 * lo esperan.
 */
export type ApartadoCause =
  /** Pasar la Verificación anti-bots de ese Sitio. Con una vez basta para todos los que la esperan. */
  | { name: "verification"; sitio: SitioId }
  /** Elegir cuál es la Ficha de su Anime en ese Sitio, donde hay varias parecidas. */
  | { name: "choose"; sitio: SitioId };

/**
 * Por qué está aparte un Episodio. `sin-sitio`: todos los Sitios que tienen su Anime están caídos o apagados. Ahí el
 * Usuario no tiene que hacer nada, y sigue solo.
 */
export type ApartadoReason = ApartadoCause | { name: "sin-sitio" };

/** Las medidas de un video, en píxeles. */
export interface Resolution {
  width: number;
  height: number;
}

/** De dónde baja un video. */
export interface Origen {
  sitio: SitioId;
  /** El nombre de su Servidor de video, si se sabe. */
  videoServer: string | null;
}

/** Los Servidores de video que se prueban a la vez para sacar el Enlace directo. */
export interface Probando {
  sitio: SitioId;
  servidores: string[];
  /**
   * Qué dio el Sitio principal, si ya se pasó a otro: nada, o un video con menos calidad, con el que
   * se compara. `null` si todavía se está con él, o si no tiene ese Anime.
   */
  principal: "nothing" | "lower" | null;
}

/** En qué va la Descarga en curso. */
export type DescargaStage =
  /** Busca el Enlace directo. `probando` es `null` mientras lee la página del Episodio. */
  | { name: "resolving"; probando: Probando | null }
  | {
      name: "downloading";
      origen: Origen;
      receivedBytes: number;
      /** `null` si el Servidor de video no lo dice. */
      totalBytes: number | null;
      /** `null` hasta que se pueda medir. */
      bytesPerSecond: number | null;
      /** Desde dónde siguió, si no empezó de cero. `sinceClose`: se quedó ahí al cerrar la app. */
      resumed: { fromBytes: number; sinceClose: boolean } | null;
    }
  /**
   * Falló, y se vuelve a intentar sola a esa hora. `retry` es cuál de los `retries` con lo
   * mismo será, desde el 1: con otro Servidor se cuentan otra vez.
   */
  | { name: "retrying"; fallo: Fallo; retry: number; retries: number; at: string }
  | { name: "waiting"; cause: WaitCause; saved: SavedVideo | null }
  | { name: "verifying" };

/** Un Episodio que esta PC baja o ya bajó. */
export interface EpisodioDescarga extends EpisodioRef {
  title: string;
  /** El Episodio de inicio de su Seguimiento cuando empezó, si lo seguía. */
  startEpisodio: number | null;
}

export interface DescargaEnCurso extends EpisodioDescarga {
  stage: DescargaStage;
}

/** Un Episodio de la cola que espera algo del Usuario, mientras los demás siguen. */
export interface EpisodioApartado extends EpisodioDescarga {
  cause: ApartadoCause;
  /** Por qué no bajó del Sitio principal: no tiene ese Anime, le falta el Episodio, o no se pudo. */
  enPrincipal: "no-anime" | "no-episodio" | "failed";
}

/** Un Anime del que el Usuario tiene que decir cuál es su Ficha en un Sitio. */
export interface FichaPorElegir extends FichaRef {
  title: string;
  en: SitioId;
}

/** Qué le pasó a un archivo después de bajar bien: ya no está, o no pesa lo mismo. */
export type ArchivoProblem = "missing" | "changed";

/** Una Descarga que bajó bien. */
export interface Exitosa {
  /** Dónde está o, si falta, dónde quedó. `null` si no se sabe. */
  path: string | null;
  problem: ArchivoProblem | null;
  /** Ya estaba en el disco, así que no se bajó. */
  alreadyOnDisk: boolean;
  /** De dónde bajó. */
  origen: Origen;
  finishedAt: string;
  /**
   * La Ficha de la que salió, si el Usuario la quitó del Anime y todavía no ha dicho si vuelve a
   * descargarlo o lo deja así.
   */
  quitada: FichaRef | null;
}

/** Una que falló en todos sus intentos. */
export interface Fallida {
  status: "failed";
  fallo: Fallo;
  attempts: number;
  finishedAt: string;
}

/** Una que canceló el Usuario. */
export interface Cancelada {
  status: "cancelled";
  finishedAt: string;
}

/** Cómo terminaron las Descargas de un Episodio. Siempre hay al menos una de las dos. */
export interface Terminada extends EpisodioDescarga {
  /** La última que salió bien. */
  exitosa: Exitosa | null;
  /** Lo que se intentó después, o lo único que hubo, si no salió bien. */
  last: Fallida | Cancelada | null;
}

/** Cuándo terminó la última Descarga exitosa de una Ficha en esta PC. */
export interface Ultima extends FichaRef {
  finishedAt: string;
}

/** Las Descargas de esta PC. */
export interface DescargasState {
  /**
   * Lo que le toca, en orden, sin la que está en curso ni los que están aparte. `null` si no se sabe todavía. Si
   * esta PC no descarga sola, es solo lo que se le pidió a mano.
   */
  cola: AnimeEnCola[] | null;
  /** El Usuario puso toda la Cola en pausa: también lo que llegue después. */
  isTodoEnPausa: boolean;
  /** Los de `cola` que no bajan hasta que el Usuario los reanude. */
  pausados: EpisodioRef[];
  /** Los que esperan algo del Usuario, en el orden de la cola. */
  apartados: EpisodioApartado[];
  /** Los que esperan a que haya un Sitio disponible con su Anime, en el orden de la cola. Siguen solos. */
  sinSitio: EpisodioDescarga[];
  /** Todo lo que se pidió a mano y no ha terminado, también si está en curso o espera algo del Usuario. */
  pedidos: EpisodioRef[];
  /**
   * Las Fichas de cada Anime que tiene más de una. Lo de aquí puede ser de cualquiera de ellas: el mismo
   * número es el mismo Episodio.
   */
  emparejados: FichaRef[][];
  /** Cuándo fue la última Sincronización que salió bien, según el reloj de esta PC. */
  syncedAt: string | null;
  /** La última Sincronización falló: puede haber Episodios nuevos que aquí no se ven. */
  failed: boolean;
  current: DescargaEnCurso | null;
  /** Las que siguen así, porque no volvieron a la cola, de la más reciente a la más antigua. */
  terminadas: Terminada[];
  /** Cuentan también las de los Episodios que ahora se vuelven a descargar, que no están en `terminadas`. */
  ultimas: Ultima[];
}

/** La Ficha principal del Anime de una: la misma desde cualquiera de las suyas. */
export function principalIn(emparejados: FichaRef[][]) {
  const principales = new Map(
    emparejados.flatMap((fichas) => fichas.map((one) => [fichaKey(one), fichas[0]] as const)),
  );
  return ({ sitio, slug }: FichaRef): FichaRef =>
    principales.get(fichaKey({ sitio, slug })) ?? { sitio, slug };
}

/** Lo que dice en qué está cada Episodio en esta PC. */
export type DescargasDeEstaPc = Pick<
  DescargasState,
  "current" | "cola" | "pausados" | "apartados" | "sinSitio" | "terminadas" | "emparejados"
>;

/** Con qué se compara si dos cosas son del mismo Anime, aunque sean de Fichas distintas. */
export function animeKeyIn({ emparejados }: Pick<DescargasDeEstaPc, "emparejados">) {
  const principalOf = principalIn(emparejados);
  return (ficha: FichaRef) => fichaKey(principalOf(ficha));
}

/** Si algo es del mismo Anime que esa Ficha. */
export function isSameAnimeIn(fuentes: Pick<DescargasDeEstaPc, "emparejados">, ficha: FichaRef) {
  const animeKey = animeKeyIn(fuentes);
  const wanted = animeKey(ficha);
  return (one: FichaRef) => animeKey(one) === wanted;
}

/** Si un Episodio de un Anime está en la cola de esta PC, también si está en curso o aparte. */
export function isEnColaOf(ficha: FichaRef, fuentes: DescargasDeEstaPc) {
  const { current, cola, apartados, sinSitio } = fuentes;
  const isOfAnime = isSameAnimeIn(fuentes, ficha);
  const pendientes = new Set(
    (cola ?? [])
      .filter(isOfAnime)
      .flatMap(({ episodios }) => episodios.map(({ number }) => number)),
  );
  if (current && isOfAnime(current)) pendientes.add(current.number);
  for (const one of [...apartados, ...sinSitio]) if (isOfAnime(one)) pendientes.add(one.number);
  return (number: number) => pendientes.has(number);
}

/**
 * De esos Episodios de un Anime, los no especiales desde el Episodio de inicio que esta PC no tiene, en su orden.
 * `faltan`: sin Descarga exitosa aquí, y que no están en la cola; ninguno si no se sabe qué está en ella.
 * `enCola`: los que ya están, también si bajan o esperan al Usuario. Ninguno de los dos si no lo sigue.
 */
export function pendientesEnEstaPc(
  ficha: FichaRef,
  numbers: number[],
  start: number | undefined,
  fuentes: DescargasDeEstaPc,
): { faltan: number[]; enCola: number[] } {
  if (start === undefined) return { faltan: [], enCola: [] };
  const isOfAnime = isSameAnimeIn(fuentes, ficha);
  const isEnCola = isEnColaOf(ficha, fuentes);
  const bajados = new Set(
    fuentes.terminadas.filter((one) => one.exitosa && isOfAnime(one)).map(({ number }) => number),
  );
  const desdeInicio = numbers.filter((number) => number >= start && !isSpecial(number));
  return {
    faltan: fuentes.cola
      ? desdeInicio.filter((number) => !isEnCola(number) && !bajados.has(number))
      : [],
    enCola: desdeInicio.filter(isEnCola),
  };
}

/**
 * Las Fichas del Anime de una en los Sitios que se usan, con la principal primero. Solo ella, si no tiene más, y
 * ninguna si las suyas son de Sitios apagados.
 */
export const fichasIn = (
  emparejados: FichaRef[][],
  { sitio, slug }: FichaRef,
  activos: readonly Sitio[],
): FichaRef[] => {
  const isThis = (one: FichaRef) => one.sitio === sitio && one.slug === slug;
  const fichas = emparejados.find((fichas) => fichas.some(isThis)) ?? [{ sitio, slug }];
  return fichas.filter((one) => activos.some(({ id }) => id === one.sitio));
};

export const noDescargas: DescargasState = {
  cola: null,
  isTodoEnPausa: false,
  pausados: [],
  apartados: [],
  sinSitio: [],
  pedidos: [],
  emparejados: [],
  syncedAt: null,
  failed: false,
  current: null,
  terminadas: [],
  ultimas: [],
};

/**
 * La última Descarga exitosa de cada Ficha, esté o no todavía su archivo. No cuenta lo que ya estaba en el
 * disco.
 */
export function ultimasDe(terminadas: Terminada[]): Ultima[] {
  const byFicha = new Map<string, Ultima>();
  for (const { sitio, slug, exitosa } of terminadas) {
    if (!exitosa || exitosa.alreadyOnDisk) continue;
    const { finishedAt } = exitosa;
    const key = fichaKey({ sitio, slug });
    const known = byFicha.get(key);
    if (known && Date.parse(known.finishedAt) >= Date.parse(finishedAt)) continue;
    byFicha.set(key, { sitio, slug, finishedAt });
  }
  return [...byFicha.values()];
}
