import type { RequestListener } from "node:http";
import { sampleMp4 } from "../src/main/descargas/testing.ts";

/** Algo que empieza como un video, pero que no se puede medir. */
function unmeasurable() {
  const video = Buffer.alloc(3 * 1024 ** 2, 1);
  video.write("\0\0\0\x18ftypisom", 0, "latin1");
  return video;
}

/** Un video a 1080p, y de más de cinco minutos: uno más corto puede no ser el Episodio. */
export const goodVideo = (dir: string) => sampleMp4(dir, "1920x1080", { seconds: 360, rate: 0.25 });

/** Un Servidor de video falso, con varios reproductores. */
export function fakeServidor(video = unmeasurable()) {
  const size = video.length;
  const servidor = {
    size,
    /** Desde dónde sigue la app la que se cortó a la mitad: un mega antes, para comprobarlo. */
    resumeAt: size / 2 - 1024 ** 2,
    /** Las descargas del video, sin las del reproductor. */
    downloads: 0,
    /** Desde qué byte pidió la app cada una. */
    starts: [] as number[],
    /** Entrega la primera mitad de lo que se le pide, y retiene la otra hasta que se cumpla. */
    held: Promise.resolve(),
    /** Clics en la página que pide demostrar que hay una persona. */
    personClicks: 0,
    listener: (async (request, response) => {
      const { url } = request;
      const html = (body: string) =>
        response.setHeader("content-type", "text/html; charset=utf-8").end(body);
      if (url === "/directo") return html('<video src="/video.mp4" autoplay muted></video>');
      // Como MP4Upload, que responde un 200 aunque ya no lo tenga.
      if (url === "/borrado") return html("<title>Video removed</title>Removed from mp4upload.");
      if (url === "/eliminado") return html("El video fue eliminado.<video></video>");
      // Solo hace caso a un clic de verdad, como VOE.
      if (url === "/con-clic") {
        return html(`<body style="margin:0;height:100vh"><script>
          document.addEventListener("click", ({ isTrusted }) => {
            if (isTrusted) document.body.innerHTML = '<video src="/video.mp4" autoplay muted></video>';
          });
        </script>`);
      }
      if (url === "/persona") {
        return html(`<body style="margin:0;height:100vh" onclick="fetch('/pulsado')">
          Haz clic en el botón de reproducción para verificar que eres humano`);
      }
      if (url === "/pulsado") servidor.personClicks++;
      if (url !== "/video.mp4") return response.writeHead(404).end();
      const { range } = request.headers;
      response.setHeader("content-type", "video/mp4").setHeader("accept-ranges", "bytes");
      const from = range === `bytes=${servidor.resumeAt}-` ? servidor.resumeAt : 0;
      // El reproductor y ffprobe, que mide el video, también lo piden por rangos, pero desde otros.
      if (range && from === 0) {
        return response.setHeader("content-length", size).end(video);
      }
      servidor.downloads++;
      servidor.starts.push(from);
      if (range) {
        response.statusCode = 206;
        response.setHeader("content-range", `bytes ${from}-${size - 1}/${size}`);
      }
      const rest = video.subarray(from);
      response.setHeader("content-length", rest.length);
      // Como los que solo atienden a su propio reproductor.
      if (!request.headers.referer?.startsWith("http://127.0.0.1:")) return response.destroy();
      response.write(rest.subarray(0, rest.length / 2));
      await servidor.held;
      response.end(rest.subarray(rest.length / 2));
    }) satisfies RequestListener,
  };
  return servidor;
}
