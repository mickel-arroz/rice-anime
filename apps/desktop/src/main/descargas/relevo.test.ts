import { once } from "node:events";
import { Agent, get, type IncomingMessage } from "node:http";
import { expect, test } from "vitest";
import { openRelevo } from "./relevo.ts";

// ffmpeg deja a medias la respuesta de una pista mientras espera la otra. Si el relevo cierra esa
// conexión, Windows tira lo que falta por leer, y ffmpeg sigue con el segmento cortado sin quejarse.
test("no cierra una conexión por llevar un rato sin usarse", { timeout: 20_000 }, async () => {
  const relevo = await openRelevo();
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  try {
    const url = relevo.serve((_request, response) => response.end("hola"));
    const ask = async () => {
      const request = get(url, { agent });
      const [response] = (await once(request, "response")) as [IncomingMessage];
      response.resume();
      await once(response, "end");
      return request;
    };
    const { socket } = await ask();
    // Node las cierra a los 5 o 6 s.
    await new Promise((done) => setTimeout(done, 8000));
    expect(socket?.destroyed).toBe(false);
    expect((await ask()).reusedSocket).toBe(true);
  } finally {
    agent.destroy();
    relevo.close();
  }
});
