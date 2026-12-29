import { appendFile, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { registroLocalEveryMs, registroLocalMaxBytes } from "@rice-anime/shared";
import type { ProcessMetric } from "electron";
import { z } from "zod";
import { ApiError } from "./api-client.ts";

interface RegistroLocalOptions {
  /** La carpeta de datos de la app. */
  folder: string;
  version: string;
  /** Los núcleos de esta PC. */
  cores: number;
  /** Los procesos de la app, con la CPU que gastaron desde la última vez que se preguntó. */
  getMetrics(): ProcessMetric[];
  hasInternet(): Promise<boolean>;
  maxBytes?: number;
}

type ClaseDeCorte = "sin internet" | "tiempo agotado" | "error de la API";

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

/**
 * Lo que gasta la app y sus cortes de conexión, para averiguar después qué pasó. Se queda en esta PC. Solo
 * lleva lo que se arma aquí campo a campo: nunca el texto de un error, que puede traer rutas o direcciones.
 */
export function createRegistroLocal({
  folder,
  version,
  cores,
  getMetrics,
  hasInternet,
  maxBytes = registroLocalMaxBytes,
}: RegistroLocalOptions) {
  const file = join(folder, "registro-local.jsonl");
  /** Lo de antes. Al llenarse el otro, lo reemplaza: así se borra lo más viejo sin reescribir nada. */
  const olderFile = join(folder, "registro-local.anterior.jsonl");
  const closing = Promise.withResolvers<undefined>();
  /** Lo último por escribir. Va de uno en uno, para que quede en orden. */
  let writing = Promise.resolve();
  let isFailing = false;
  let hasCorte = false;
  let timer: NodeJS.Timeout | undefined;

  async function write(line: string) {
    const size = await stat(file).then(
      (stats) => stats.size,
      (error: unknown) => {
        if (isMissing(error)) return 0;
        throw error;
      },
    );
    if (size > 0 && size + Buffer.byteLength(line) > maxBytes / 2) await rename(file, olderFile);
    await appendFile(file, line);
  }

  /** Anota algo con la hora de ahora, aunque se escriba después. Si no se puede, se pierde. */
  function note(getData: () => object | Promise<object>) {
    const hora = new Date().toISOString();
    writing = writing.then(async () => {
      try {
        await write(`${JSON.stringify({ hora, version, ...(await getData()) })}\n`);
        isFailing = false;
      } catch (error) {
        if (!isFailing) console.error("No se pudo escribir el registro local:", error);
        isFailing = true;
      }
    });
  }

  function noteProcesos() {
    const procesos = getMetrics().map(({ type, cpu, memory }) => ({
      tipo: type,
      // Electron la reparte entre todos los núcleos.
      cpu: Math.round(cpu.percentCPUUsage * cores * 10) / 10,
      memoria: Math.round(memory.workingSetSize / 1024),
    }));
    note(() => ({ procesos }));
  }

  /** `undefined` si el fallo no es de la conexión, o si la app se cierra antes de saberlo. */
  async function claseOf(error: unknown): Promise<ClaseDeCorte | undefined> {
    // Sin preguntar si hay internet: con la PC ahogada, esa pregunta también se agota y diría que no.
    if (error instanceof DOMException && error.name === "TimeoutError") return "tiempo agotado";
    if (error instanceof ApiError || error instanceof z.ZodError || error instanceof SyntaxError) {
      return "error de la API";
    }
    // Así falla `fetch` cuando no llega.
    if (!(error instanceof TypeError)) return undefined;
    const isOnline = await Promise.race([hasInternet(), closing.promise]);
    if (isOnline === undefined) return undefined;
    return isOnline ? "error de la API" : "sin internet";
  }

  function endCorte() {
    if (!hasCorte) return;
    hasCorte = false;
    note(() => ({ corte: "termina" }));
  }

  return {
    /** Anota desde ahora, cada minuto. */
    start() {
      // La primera vez, Electron dice que no se gastó nada.
      getMetrics();
      timer = setInterval(noteProcesos, registroLocalEveryMs);
    },

    cortes: {
      /** La app perdió la conexión con la API, por ese error. */
      began(error: unknown) {
        hasCorte = true;
        note(async () => ({ corte: "empieza", clase: await claseOf(error) }));
      },
      ended: endCorte,
    },

    /** Se cierra la app: termina el corte que haya, y espera a lo que falte por escribir. */
    async stop() {
      clearInterval(timer);
      endCorte();
      closing.resolve(undefined);
      await writing;
    },
  };
}
