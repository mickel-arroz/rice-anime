import {
  type DescargaReport,
  descargaReport,
  descargaReportsResult,
  descargasTerminadasPath,
  maxDescargasPerReport,
} from "@rice-anime/shared";
import { keyOf } from "../../shared/descargas.ts";
import { json, readJson } from "../api-client.ts";
import type { Session } from "../session.ts";
import type { Registrada } from "./registro.ts";

interface EnvioOptions extends Pick<Session, "request"> {
  /** Las que la API todavía no sabe, de la más antigua a la más reciente. */
  getUnsent(): Registrada[];
  /** La API ya las registró. Pudieron cambiar mientras tanto: se reconocen por `registradaKey`. */
  markSent(some: Registrada[]): void;
}

/** Le cuenta a la API las Descargas que terminaron en esta PC. */
export function createEnvio({ request, getUnsent, markSent }: EnvioOptions) {
  let sending: Promise<void> | null = null;
  let isDisposed = false;

  /** Las que la API registró: no conoce los Episodios que no están en el Catálogo. */
  async function send(some: Registrada[]): Promise<Registrada[]> {
    try {
      const response = await request(descargasTerminadasPath, json("POST", some.map(reportOf)));
      const { unknown } = await readJson(response, descargaReportsResult);
      const rejected = new Set(unknown);
      const sent = some.filter((_, index) => !rejected.has(index));
      if (sent.length < some.length) {
        const left = some.filter((_, index) => rejected.has(index)).map(keyOf);
        console.error(`La API no conoce ${left.join(", ")}`);
      }
      return sent;
    } catch (error) {
      console.error(`No se pudo registrar ${some.map(keyOf).join(", ")}:`, error);
      return [];
    }
  }

  async function sendAll() {
    // Lo que la API rechaza no detiene a lo demás.
    const tried = new Set<string>();
    const next = () =>
      getUnsent()
        .filter((one) => !tried.has(registradaKey(one)))
        .slice(0, maxDescargasPerReport);
    for (let some = next(); some.length > 0 && !isDisposed; some = next()) {
      for (const one of some) tried.add(registradaKey(one));
      const sendable = some.filter(isSendable);
      if (sendable.length === 0) continue;
      const sent = await send(sendable);
      if (sent.length > 0 && !isDisposed) markSent(sent);
    }
  }

  return {
    /** Envía las que faltan. Si ya lo está haciendo, espera a que termine. */
    flush() {
      sending ??= sendAll().finally(() => {
        sending = null;
      });
      return sending;
    },

    dispose() {
      isDisposed = true;
    },
  };
}

/** De qué Descarga se trata, aunque cambie algo de ella. Otra del mismo Episodio empieza a otra hora. */
export const registradaKey = (one: Registrada) => `${keyOf(one)}/${one.startedAt}`;

/** Una que no cumple el contrato haría que la API rechazara la petición entera. */
function isSendable(one: Registrada) {
  const { success, error } = descargaReport.safeParse(reportOf(one));
  if (!success) console.error(`No se puede contar a la API ${keyOf(one)}:`, error);
  return success;
}

/** Lo que se le cuenta a la API. */
function reportOf(one: Registrada): DescargaReport {
  const { sitio, slug, number, attempts, startedAt, status: result } = one;
  const comun = { sitio, slug, number, attempts, startedAt, result };
  switch (one.status) {
    case "completed": {
      const { videoServer, sizeBytes, alreadyOnDisk, isRecovered } = one;
      if (isRecovered) return { ...comun, reason: "already-on-disk", videoServer: null, sizeBytes };
      return { ...comun, reason: alreadyOnDisk ? "already-on-disk" : null, videoServer, sizeBytes };
    }
    case "failed":
      return {
        ...comun,
        reason: one.fallo.reason,
        videoServer: one.videoServer,
        sizeBytes: null,
      };
    case "cancelled":
      return { ...comun, reason: null, videoServer: null, sizeBytes: null };
  }
}
