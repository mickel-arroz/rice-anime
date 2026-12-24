import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type Answer = (request: IncomingMessage, response: ServerResponse) => unknown;

/**
 * Un servidor en esta computadora entre un programa externo y los Servidores de video: el programa solo
 * habla con él, y es la app la que sale a la red y comprueba lo que llega.
 */
export interface Relevo {
  /** Da la dirección donde contesta. */
  serve(answer: Answer): string;
  close(): void;
}

export async function openRelevo(): Promise<Relevo> {
  // Otro programa de esta PC no puede adivinar las direcciones.
  const answers = new Map<string, Answer>();
  const server = createServer(async (request, response) => {
    try {
      const answer = answers.get(request.url ?? "");
      if (answer) await answer(request, response);
      else response.writeHead(404).end();
    } catch {
      // Quien contesta ya guardó por qué. Cortar deja claro que no llegó entero.
      response.destroy();
    }
  });
  // ffmpeg deja a medio leer un segmento de una pista mientras espera la otra. Si se cierra su conexión
  // por no usarse, a los dos minutos Windows tira lo que faltaba, y ffmpeg no se queja.
  server.keepAliveTimeout = 0;
  const listening = Promise.withResolvers<void>();
  server.once("error", listening.reject).listen(0, "127.0.0.1", listening.resolve);
  await listening.promise;
  const { port } = server.address() as AddressInfo;
  return {
    serve(answer) {
      const path = `/${randomUUID()}`;
      answers.set(path, answer);
      return `http://127.0.0.1:${port}${path}`;
    },
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
