import { expect, test } from "vitest";
import {
  type DescargaStage,
  type DescargasState,
  noDescargas,
  type WaitCause,
} from "../../shared/descargas.ts";
import { enCursoInfo, withProgress } from "./descarga-en-curso.ts";

const MB = 1024 ** 2;
const now = new Date("2026-12-24T20:00:00.000Z");
const infoOf = (stage: DescargaStage, needsVerification = false) =>
  enCursoInfo({ stage }, { needsVerification, now, system: "Windows", sitio: "jkanime" });

test("dice qué Servidor de video prueba", () => {
  const servidor = { position: 2, total: 5 };
  expect(infoOf({ name: "resolving", servidor })).toMatchObject({
    stage: "Buscando el enlace del video",
    text: "Servidor de video 2 de 5. Cada uno puede tardar hasta 60 segundos.",
    short: "Buscando el enlace, Servidor de video 2 de 5",
    percent: null,
  });
});

test("dice cuánto lleva, a qué velocidad y cuánto falta", () => {
  const stage: DescargaStage = {
    name: "downloading",
    resumed: null,
    receivedBytes: 143 * MB,
    totalBytes: 310 * MB,
    bytesPerSecond: 4.8 * MB,
  };
  expect(infoOf(stage)).toMatchObject({
    stage: "46 %, a 4,8 MB/s",
    text: "143 MB de 310 MB. Quedan unos 35 s.",
    short: "Bajando, 46 %, a 4,8 MB/s",
    announcement: "Bajando",
    percent: 46,
  });
  const resumed = { fromBytes: 143 * MB, sinceClose: true };
  expect(infoOf({ ...stage, receivedBytes: 200 * MB, bytesPerSecond: null, resumed }).text).toBe(
    "200 MB de 310 MB. Siguió desde el 46 %, donde se quedó al cerrar la app.",
  );
  expect(infoOf({ ...stage, bytesPerSecond: 1 * MB }).text).toBe(
    "143 MB de 310 MB. Quedan unos 3 min.",
  );
  expect(infoOf({ ...stage, bytesPerSecond: null })).toMatchObject({
    stage: "46 %",
    text: "143 MB de 310 MB.",
  });
});

test("sin el tamaño, dice por qué no se sabe cuánto falta", () => {
  const stage: DescargaStage = {
    name: "downloading",
    resumed: null,
    receivedBytes: 142 * MB,
    totalBytes: null,
    bytesPerSecond: 4.8 * MB,
  };
  expect(infoOf(stage)).toMatchObject({
    stage: "142 MB, a 4,8 MB/s",
    text: "Este Servidor de video no dice cuánto pesa el archivo, así que no sabemos cuánto falta.",
    short: "Bajando, 142 MB, a 4,8 MB/s",
    percent: null,
  });
});

test("solo espera la verificación mientras lee la página del Episodio", () => {
  expect(infoOf({ name: "resolving", servidor: null }, true)).toMatchObject({
    warning: "jkanime pide una verificación",
    stage: "La Descarga espera a que la pases",
    short: "Espera la verificación de jkanime",
  });
  // La pide otra lectura: esta ya no la necesita.
  const servidor = { position: 1, total: 5 };
  expect(infoOf({ name: "resolving", servidor }, true).warning).toBeNull();
  expect(infoOf({ name: "verifying" }, true)).toMatchObject({ warning: null, percent: 100 });
});

test("entre intentos dice por qué, cuál reintento es y desde dónde seguirá", () => {
  const saved = { receivedBytes: 143 * MB, totalBytes: 310 * MB };
  const stage: DescargaStage = {
    name: "retrying",
    fallo: { reason: "network", servidores: 5, path: null, saved },
    retry: 2,
    retries: 3,
    at: "2026-12-24T20:00:40.000Z",
  };
  expect(infoOf(stage)).toMatchObject({
    warning: "Se cortó la conexión",
    stage: "Reintento 2 de 3 en 40 s",
    text: "Seguirá desde el 46 %. No tienes que hacer nada.",
    short: "Se cortó la conexión. Reintento 2 de 3 en 40 s",
    // Sin los segundos: los lectores de pantalla los dirían todos.
    announcement: "Se cortó la conexión. Reintento 2 de 3",
    percent: 46,
    action: "cancel",
    isColaStopped: false,
  });
  expect(infoOf({ ...stage, at: "2026-12-24T20:02:00.000Z" }).stage).toBe(
    "Reintento 2 de 3 en 2 min",
  );
  expect(infoOf({ ...stage, fallo: { ...stage.fallo, saved: null } }).text).toBe(
    "No tienes que hacer nada.",
  );
});

test("parada, dice qué hace falta para que siga", () => {
  const waiting = (cause: WaitCause) => infoOf({ name: "waiting", cause, saved: null });
  const path = "D:\\Anime";
  const missingBytes = 3.8 * 1024 * MB;
  expect(waiting({ name: "no-space", path, rule: "minimum", missingBytes })).toMatchObject({
    warning: "Queda poco espacio en D:",
    stage: "Faltan 3,8 GB para llegar a 10 GB libres",
    text: "Con menos no empezamos otra Descarga, para no llenarte el disco. Libera espacio y la cola sigue sola.",
    short: "Queda poco espacio en D:",
    action: "recheck",
    isColaStopped: true,
    percent: 0,
  });
  // Hay más de 10 GB libres, y el video pesa todavía más.
  expect(waiting({ name: "no-space", path, rule: "video", missingBytes: 26 * MB })).toMatchObject({
    warning: "No queda espacio en D:",
    stage: "Faltan 26 MB para este Episodio",
    text: "Libera espacio y la cola sigue sola. La app nunca borra archivos.",
    action: "recheck",
    isColaStopped: true,
  });
  const unknown = { name: "no-space", path: "/anime", rule: "video", missingBytes: null } as const;
  expect(waiting(unknown)).toMatchObject({
    warning: "No queda espacio en el disco",
    stage: "No cabe este Episodio",
  });
  expect(waiting({ name: "no-folder", path, problem: "missing" })).toMatchObject({
    warning: "No encontramos la Carpeta raíz",
    stage: "D:\\Anime no está",
    text: "Si es un disco externo, conéctalo y la cola sigue sola.",
    action: "change-folder",
    // Sin el disco no se sabe cuánto llevaba: un 0 % diría que se perdió.
    percent: null,
  });
  expect(waiting({ name: "no-internet" })).toMatchObject({
    warning: "No hay conexión a internet",
    stage: "La cola sigue sola cuando vuelva",
    text: "No tienes que hacer nada.",
    action: "recheck",
    isColaStopped: true,
    // Una lista HLS en pausa lleva algo, y no se sabe qué parte es.
    percent: null,
  });
});

test("el avance es de la que está en curso: el de otra que ya terminó no cuenta", () => {
  const karin = { sitio: "jkanime", slug: "karin" } as const;
  const episodio = { ...karin, title: "Karin", startEpisodio: 1 };
  const downloading: DescargaStage = {
    ...{ name: "downloading", receivedBytes: 1, totalBytes: 2 },
    ...{ bytesPerSecond: null, resumed: null },
  };
  const state: DescargasState = {
    ...noDescargas,
    current: { ...episodio, number: 2, stage: { name: "resolving", servidor: null } },
  };
  const progress = { ...episodio, number: 2, stage: downloading };
  expect(withProgress(state, progress)).toEqual({ ...state, current: progress });
  expect(withProgress(state, { ...progress, number: 1 })).toBe(state);
  expect(withProgress(noDescargas, progress)).toBe(noDescargas);
});
