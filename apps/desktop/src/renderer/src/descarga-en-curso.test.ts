import { expect, test } from "vitest";
import type { DescargaStage } from "../../shared/descargas.ts";
import { enCursoInfo } from "./descarga-en-curso.ts";

const MB = 1024 ** 2;
const infoOf = (stage: DescargaStage, needsVerification = false) =>
  enCursoInfo({ stage }, needsVerification);

test("dice qué Servidor de video prueba", () => {
  const servidor = { position: 2, total: 5 };
  expect(infoOf({ name: "resolving", servidor })).toMatchObject({
    stage: "Buscando el enlace del video",
    text: "Servidor de video 2 de 5. Cada uno puede tardar hasta 25 segundos.",
    short: "Buscando el enlace, Servidor de video 2 de 5",
    percent: null,
  });
});

test("dice cuánto lleva, a qué velocidad y cuánto falta", () => {
  const stage: DescargaStage = {
    name: "downloading",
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
