import { expect, test } from "vitest";
import { readMaster, readMedia } from "./lista-hls.ts";

const base = "https://cdn.example/v/lista.m3u8?t=1";

test("de una lista maestra, primero la variante de más resolución y, a igual resolución, la de más bitrate", () => {
  const master = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="baja",NAME="Japonés",DEFAULT=YES,URI="a/baja.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="alta",NAME="Comentarios, del director",DEFAULT=NO,URI="a/otra.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="alta",NAME="Japonés",DEFAULT=YES,URI="a/alta.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="alta",NAME="Español",DEFAULT=YES,URI="s/es.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=9000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",AUDIO="baja"
720.m3u8
#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=9900000,BANDWIDTH=3000000,RESOLUTION=1920x1080,AUDIO="baja"
1080-baja.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="alta"

https://otro.example/1080.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=99000000
sin-medidas.m3u8
#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=1,RESOLUTION=3840x2160,URI="i.m3u8"
`;
  expect(readMaster(master, base)).toEqual([
    {
      url: "https://otro.example/1080.m3u8",
      resolution: { width: 1920, height: 1080 },
      audioUrl: "https://cdn.example/v/a/alta.m3u8",
    },
    {
      url: "https://cdn.example/v/1080-baja.m3u8",
      resolution: { width: 1920, height: 1080 },
      audioUrl: "https://cdn.example/v/a/baja.m3u8",
    },
    {
      url: "https://cdn.example/v/720.m3u8",
      resolution: { width: 1280, height: 720 },
      audioUrl: "https://cdn.example/v/a/baja.m3u8",
    },
    { url: "https://cdn.example/v/sin-medidas.m3u8", resolution: null, audioUrl: null },
  ]);
});

test("un grupo de audio sin lista propia va dentro del video", () => {
  const master = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japonés",DEFAULT=YES
#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=640x360,AUDIO="a"
v.m3u8`;
  expect(readMaster(master, base)).toMatchObject([{ audioUrl: null }]);
});

test("una lista de segmentos se reescribe para pedírselos todos a otro", () => {
  const media = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-TARGETDURATION:6",
    "#EXT-X-MEDIA-SEQUENCE:3",
    '#EXT-X-MAP:URI="init.mp4",BYTERANGE="100@0"',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://claves.example/k?a=1,2",IV=0x01',
    "#EXTINF:6.5,Un título",
    "#EXT-X-BYTERANGE:50@100",
    "todo.mp4",
    "#EXTINF:3,",
    "#EXT-X-BYTERANGE:25",
    "todo.mp4",
    "#EXT-X-DISCONTINUITY",
    "#EXT-X-KEY:METHOD=NONE",
    "#EXTINF:0.5,",
    "/fin.mp4",
  ].join("\r\n");
  const list = readMedia(media, base);

  expect(readMaster(media, base)).toBeNull();
  expect(list.durationSeconds).toBe(10);
  expect(list.parts).toEqual([
    { url: "https://cdn.example/v/init.mp4", range: { start: 0, length: 100 }, kind: "other" },
    { url: "https://claves.example/k?a=1,2", range: null, kind: "other" },
    { url: "https://cdn.example/v/todo.mp4", range: { start: 100, length: 50 }, kind: "encrypted" },
    { url: "https://cdn.example/v/todo.mp4", range: { start: 150, length: 25 }, kind: "encrypted" },
    { url: "https://cdn.example/fin.mp4", range: null, kind: "segment" },
  ]);
  expect(list.rewrite((index) => `/p/${index}`).split("\n")).toEqual([
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-TARGETDURATION:6",
    "#EXT-X-MEDIA-SEQUENCE:3",
    '#EXT-X-MAP:URI="/p/0"',
    '#EXT-X-KEY:METHOD=AES-128,URI="/p/1",IV=0x01',
    "#EXTINF:6.5,",
    "/p/2",
    "#EXTINF:3,",
    "/p/3",
    "#EXT-X-DISCONTINUITY",
    "#EXT-X-KEY:METHOD=NONE",
    "#EXTINF:0.5,",
    "/p/4",
    // Sin él, sería una emisión en directo.
    "#EXT-X-ENDLIST",
  ]);
});

test.each([
  ["no es una lista", "<html></html>"],
  ["no tiene segmentos", "#EXTM3U\n#EXT-X-ENDLIST"],
  ["nombra un archivo de esta PC", "#EXTM3U\n#EXTINF:1,\nfile:///C:/secreto.ts"],
  [
    "su clave esconde otra dirección en el IV",
    '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k",IV="0x01,URI=http://otro.example/k"\n#EXTINF:1,\n1.ts',
  ],
  [
    "una etiqueta trae algo que no es su número",
    '#EXTM3U\n#EXT-X-TARGETDURATION:6,URI="http://otro.example/"\n#EXTINF:1,\n1.ts',
  ],
  ["es de internet y nombra esta PC", "#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1:8080/1.ts"],
  ["es de internet y nombra la red de casa", "#EXTM3U\n#EXTINF:1,\nhttp://192.168.1.1/1.ts"],
  ["es de internet y nombra esta PC en IPv6", "#EXTM3U\n#EXTINF:1,\nhttp://[::1]/1.ts"],
  ["trae un rango imposible", "#EXTM3U\n#EXT-X-BYTERANGE:99999999999999999999@0\n#EXTINF:1,\n1.ts"],
  [
    "tiene una protección que no se puede quitar",
    '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="k"\n#EXTINF:1,\n1.ts',
  ],
])("no sirve si %s", (_case, text) => {
  expect(() => readMedia(text, base)).toThrow();
});
