import {
  type FichaRef,
  maxDefective,
  type Sitio,
  type SitioId,
  sitioOf,
  sitioReasons,
} from "@rice-anime/shared";
import type {
  EpisodioApartado,
  EpisodioRef,
  FalloReason,
  Probando,
  SitioMirado,
} from "../../shared/descargas.ts";
import { isComoCaido, type SitioReading } from "../../shared/sitios.ts";
import { type Servidor, type ServidoresLeidos, servidorKey } from "../sitios/adapter.ts";
import {
  type Apertura,
  type EnlaceDirecto,
  type ResolveEnlaces,
  type ServidorDeSitio,
  VerificationNeededError,
} from "./enlaces.ts";
import { TransientEnlaceError } from "./servidor-http.ts";

/** Lo que hace falta de un Sitio para bajar sus Episodios. */
export interface SitioDeDescargas {
  readServidores(
    episodio: EpisodioRef,
    signal: AbortSignal,
  ): Promise<SitioReading<ServidoresLeidos>>;
  /**
   * Espera a que el Usuario pase la Verificación anti-bots que pide esa página del Sitio, o todo él si es
   * `null`. Solo falla si se detiene `signal`.
   */
  passVerification(url: string | null, signal: AbortSignal): Promise<void>;
  /** Se sabe que falla todo él, y no una sola página: no vale la pena insistir. */
  isDown(): boolean;
  /** Una página suya no respondió: visita otra para saber si falla todo él. */
  confirmDown(): Promise<boolean>;
  resolve: ResolveEnlaces;
}

/** Qué Ficha tiene el Anime de un Episodio en un Sitio. */
export type FichaEnSitio =
  | { status: "found"; ficha: FichaRef }
  /** Ese Anime no está ahí. */
  | { status: "missing" }
  /** Hay varias parecidas: la elige el Usuario. */
  | { status: "unclear" }
  /** Para buscarla hace falta pasar la Verificación anti-bots. */
  | { status: "verification" }
  /** No se entendió la página en la que se busca. */
  | { status: "changed" };

/** La busca si hace falta. Falla con `TransientEnlaceError` si puede ser solo por ahora. */
export type FindFicha = (
  episodio: EpisodioRef,
  sitio: SitioId,
  signal: AbortSignal,
) => Promise<FichaEnSitio>;

/** La página de un Episodio no respondió. Puede ser solo ella, y solo por ahora. */
export class SitioUnresponsiveError extends TransientEnlaceError {
  override name = "SitioUnresponsiveError";
}

/** Lo que una Descarga recuerda de sus Servidores, de un intento a otro. */
export interface MemoriaDeServidores {
  /** Ya se pasó la verificación que pedían los reproductores de un Sitio. */
  hasVerified: boolean;
  /** Los que dieron un video con un trozo de menos, una vez por cada una. A la segunda se descartan. */
  defective: ServidorDeSitio[];
}

interface EnSitiosOptions {
  sitios: Record<SitioId, SitioDeDescargas>;
  /** Los que se usan en este intento, por prioridad. */
  activos: readonly Sitio[];
  findFicha: FindFicha;
}

/** Lo que hay de un Episodio en cada Sitio, y lo que se vio al mirarlo en un intento. */
export function createEpisodioEnSitios(
  { sitios, activos, findFicha }: EnSitiosOptions,
  episodio: EpisodioRef,
  memoria: MemoriaDeServidores,
  signal: AbortSignal,
) {
  const { number } = episodio;
  const mirados = new Map<SitioId, Omit<SitioMirado, "sitio">>();
  /** Los que tienen su Anime, tengan o no el Episodio. */
  const conAnime = new Set<SitioId>();
  const [principal] = activos;
  /** Uno libre no debería pedirla: si lo hace cuenta como caído, y no se le ofrece al Usuario pasarla. */
  const isCaidoIfAsks = (id: SitioId) =>
    isComoCaido(activos.find((sitio) => sitio.id === id) ?? sitioOf(id), "verification");

  const isLibre = (id: SitioId) => activos.some((sitio) => sitio.id === id && sitio.isLibre);
  /** Una página de ese Sitio no respondió: si falla todo él. Uno con verificación no se visita solo para saberlo. */
  const isAllDown = async (id: SitioId) =>
    sitios[id].isDown() || (isLibre(id) && (await sitios[id].confirmDown()));

  /** Mira qué hay del Episodio en un Sitio. */
  async function open(sitio: SitioId): Promise<Apertura> {
    const close = (found: SitioMirado["found"]): Apertura => {
      mirados.set(sitio, { found, servidores: 0 });
      return { status: "closed" };
    };
    const block = (name: "verification" | "choose"): Apertura =>
      name === "verification" && isCaidoIfAsks(sitio)
        ? close("unresponsive")
        : { status: "blocked", espera: { cause: { name, sitio }, url: null } };

    const encontrada = await findFicha(episodio, sitio, signal).catch(async (error: unknown) => {
      if (!(error instanceof SitioUnresponsiveError)) throw error;
      // Sin decir que fue este, se culparía al de la Ficha del Episodio.
      close("unresponsive");
      if (await isAllDown(sitio)) return null;
      throw error;
    });
    signal.throwIfAborted();
    if (!encontrada) return { status: "closed" };
    if (encontrada.status === "unclear") return block("choose");
    if (encontrada.status === "verification") return block("verification");
    if (encontrada.status !== "found") return close(encontrada.status);
    const { ficha } = encontrada;
    conAnime.add(sitio);
    const reading = await sitios[sitio].readServidores({ ...ficha, number }, signal);
    signal.throwIfAborted();
    switch (reading.status) {
      case "read": {
        const { value } = reading;
        if (value === "dubbed-only") return close(value);
        if (value.length === 0) return close("missing");
        mirados.set(sitio, { found: "servidores", servidores: value.length });
        const servidores = value.filter((one) => !isDiscarded(memoria, one));
        return {
          status: "open",
          servidores: servidores.map((one) => ({ ...one, sitio, slug: ficha.slug })),
        };
      }
      case "verification":
        return block("verification");
      case "changed":
        return close("changed");
      default: {
        const closed = close("unresponsive");
        if (await isAllDown(sitio)) return closed;
        throw new SitioUnresponsiveError("La página del Episodio no responde");
      }
    }
  }

  /**
   * Si un reproductor la vuelve a pedir cuando ya se pasó, se sigue sin él, para no pedirla sin fin. También si
   * es de un Sitio libre.
   */
  const skipIfAsks = (sitio: SitioId) => async (enlace: Promise<EnlaceDirecto | null>) => {
    try {
      return await enlace;
    } catch (error) {
      const isCaido = isCaidoIfAsks(sitio);
      const isSkipped = isCaido || memoria.hasVerified;
      if (!(error instanceof VerificationNeededError) || !isSkipped) throw error;
      const found = isCaido ? "unresponsive" : "verification";
      mirados.set(sitio, { servidores: 0, ...mirados.get(sitio), found });
      return null;
    }
  };

  return {
    open,

    /** Los que se le piden de una vez son del mismo Sitio. */
    resolve(group: ServidorDeSitio[], stopped: AbortSignal) {
      const [first] = group;
      if (!first) return [];
      const { sitio, slug } = first;
      const enlaces = sitios[sitio].resolve({ sitio, slug, number }, group, stopped);
      return enlaces.map(skipIfAsks(sitio));
    },

    /** Los Sitios que se miraron, en el orden en que se usan. */
    getMirados: (): SitioMirado[] =>
      activos.flatMap(({ id }) => {
        const mirado = mirados.get(id);
        return mirado ? [{ sitio: id, ...mirado }] : [];
      }),

    /**
     * Qué dio el Sitio principal, si ya se pasó a otro: nada, o un video con menos calidad. `null` si todavía se
     * está con él, o si no tiene ese Anime.
     */
    whatPrincipalGave(sitio: SitioId, conMenos: SitioId[]): Probando["principal"] {
      if (!principal || sitio === principal.id || !conAnime.has(principal.id)) return null;
      return conMenos.includes(principal.id) ? "lower" : "nothing";
    },

    /** Por qué no bajó del Sitio principal. */
    whyNotInPrincipal(): EpisodioApartado["enPrincipal"] {
      if (!principal || mirados.get(principal.id)?.found !== "missing") return "failed";
      return conAnime.has(principal.id) ? "no-episodio" : "no-anime";
    },

    /** Se miraron todos los Sitios: su Anime no está, o están caídos ellos. */
    async isSinSitio() {
      const porConfirmar: SitioId[] = [];
      for (const { id } of activos) {
        const found = mirados.get(id)?.found;
        const isMissing = found === "missing" && !conAnime.has(id);
        if (isMissing || (found === "changed" && sitios[id].isDown())) continue;
        if (found !== "unresponsive") return false;
        porConfirmar.push(id);
      }
      for (const id of porConfirmar) if (!(await sitios[id].confirmDown())) return false;
      return true;
    },

    /** Por qué no hay ningún enlace, según lo que se vio en cada Sitio. */
    reasonOfNothing(): FalloReason {
      const seen = [...mirados.values()].map(({ found }) => found);
      // Lo que puede cambiar solo va antes que lo que no.
      if (seen.includes("verification")) return sitioReasons.verification;
      if (seen.includes("unresponsive")) return sitioReasons.unresponsive;
      if (seen.includes("changed")) return sitioReasons.changed;
      if (seen.includes("servidores")) return "no-link";
      return seen.includes("dubbed-only") ? "dubbed-only" : "no-link";
    },
  };
}

export const isSameServidor = (a: Servidor, b: Servidor) =>
  servidorKey(a.name) === servidorKey(b.name) && a.playerUrl === b.playerUrl;

/** Dio demasiadas veces un video con un trozo de menos, en el Sitio que sea. */
export const isDiscarded = ({ defective }: MemoriaDeServidores, servidor: Servidor) =>
  defective.filter((one) => isSameServidor(one, servidor)).length >= maxDefective;
