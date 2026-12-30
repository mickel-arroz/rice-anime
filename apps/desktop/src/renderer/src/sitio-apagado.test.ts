import { animeav1, type FichaRef, jkanime, type Sitio } from "@rice-anime/shared";
import { tercerSitio } from "@rice-anime/shared/testing";
import { expect, test, vi } from "vitest";
import {
  type DescargaEnCurso,
  type Fallo,
  fichasIn,
  type SitioMirado,
} from "../../shared/descargas.ts";
import { enCursoInfo } from "./descarga-en-curso.ts";
import { falloInfo } from "./fallos.ts";
import { origenText } from "./origen.ts";

/* Lo guardado puede ser de un Sitio que después se apagó: ningún texto lo nombra. */

vi.mock(import("@rice-anime/shared/sitios"), async (original) =>
  (await import("@rice-anime/shared/testing")).conTercerSitio(original),
);

const todos: readonly Sitio[] = [animeav1, tercerSitio, jkanime];
const sin = (apagado: Sitio) => todos.filter((one) => one !== apagado);
const reasons: Fallo["reason"][] = [
  ...["no-link", "dubbed-only", "network", "unknown"],
  ...["sitio-unresponsive", "sitio-changed", "sitio-verification"],
] as Fallo["reason"][];
const founds: SitioMirado["found"][] = [
  ...["servidores", "missing", "dubbed-only", "unresponsive", "changed", "verification"],
] as SitioMirado["found"][];

test.each(todos.map((sitio) => [sitio.name, sitio] as const))(
  "con %s apagado, ningún fallo guardado lo nombra",
  (name, apagado) => {
    const activos = sin(apagado);
    for (const reason of reasons) {
      for (const found of founds) {
        const sitios = todos.map(({ id }) => ({ sitio: id, found, servidores: 2 }));
        for (const mirados of [sitios, sitios.filter(({ sitio }) => sitio === apagado.id)]) {
          const fallo: Fallo = { reason, sitios: mirados, path: null, saved: null };
          const { title, text } = falloInfo({ attempts: 4, fallo }, { system: "Windows", activos });
          expect(`${title}. ${text}`).not.toContain(name);
          expect(text).not.toBe("");
        }
      }
    }
  },
);

test("de lo que ya bajó de uno apagado se dice con qué Servidor, y no de dónde", () => {
  const origen = { sitio: "animeav1", videoServer: "MP4Upload" } as const;
  expect(origenText(origen, todos)).toBe(", de AnimeAV1 con MP4Upload");
  expect(origenText(origen, sin(animeav1))).toBe(", con MP4Upload");
  expect(origenText({ ...origen, videoServer: null }, todos)).toBe(", de AnimeAV1");
  expect(origenText({ ...origen, videoServer: null }, sin(animeav1))).toBe("");
});

test("la que termina de bajar de uno apagado tampoco lo nombra", () => {
  const stageOf = (videoServer: string | null): DescargaEnCurso["stage"] => ({
    ...{ name: "downloading", origen: { sitio: "animeav1", videoServer } },
    ...{ receivedBytes: 1, totalBytes: 2, bytesPerSecond: null, resumed: null },
  });
  const textOf = (videoServer: string | null, activos: readonly Sitio[]) =>
    enCursoInfo({ stage: stageOf(videoServer) }, { system: "Windows", now: new Date(), activos })
      .text;
  expect(textOf("MP4Upload", todos)).toMatch(/De AnimeAV1, con MP4Upload\.$/);
  expect(textOf("MP4Upload", sin(animeav1))).toMatch(/\. Con MP4Upload\.$/);
  expect(textOf(null, sin(animeav1))).not.toContain("AnimeAV1");
});

test("tampoco lo nombra mientras se le busca el enlace, ni al reintentar", () => {
  const context = { system: "Windows", now: new Date(), activos: sin(animeav1) };
  const probando = { sitio: "animeav1", servidores: ["Voe"], principal: null } as const;
  const sitios = [{ sitio: "animeav1", found: "unresponsive", servidores: 0 }] as const;
  const stages: DescargaEnCurso["stage"][] = [
    { name: "resolving", probando: { ...probando, servidores: ["Voe"] } },
    {
      ...{ name: "retrying", retry: 1, retries: 3, at: new Date().toISOString() },
      fallo: { reason: "sitio-unresponsive", sitios: [...sitios], path: null, saved: null },
    },
  ];
  for (const stage of stages) {
    const { warning = "", text, short } = enCursoInfo({ stage }, context);
    expect(`${warning} ${text} ${short}`).not.toContain("AnimeAV1");
  }
});

test("los enlaces de un Episodio no llevan a uno apagado", () => {
  const [av1, flv, jk] = todos.map(({ id }): FichaRef => ({ sitio: id, slug: "karin" })) as [
    FichaRef,
    FichaRef,
    FichaRef,
  ];
  expect(fichasIn([[av1, flv, jk]], jk, todos)).toEqual([av1, flv, jk]);
  expect(fichasIn([[flv, jk, av1]], av1, sin(animeav1))).toEqual([flv, jk]);
  expect(fichasIn([], av1, sin(animeav1))).toEqual([]);
});
