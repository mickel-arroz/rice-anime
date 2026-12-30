import { animeav1, type FichaRef, jkanime, type SitioId } from "@rice-anime/shared";
import { expect, test } from "vitest";
import type { Fallida, Fallo, SitioMirado } from "../../shared/descargas.ts";
import { falloInfo, nextTryText } from "./fallos.ts";

const sin = (sitio: SitioId, found: SitioMirado["found"]) => ({ sitio, found, servidores: 0 });
const conServidores = (sitio: SitioId, servidores: number) => ({
  ...{ sitio, servidores },
  found: "servidores" as const,
});
const infoOf = (fallo: Partial<Fallo> & Pick<Fallo, "reason">) =>
  falloInfo(
    { attempts: 4, fallo: { sitios: [], path: null, saved: null, ...fallo } },
    { system: "Windows", activos: [animeav1, jkanime] },
  );

test.each<[Partial<Fallo> & Pick<Fallo, "reason">, string, string]>([
  [
    { reason: "no-link", sitios: [conServidores("animeav1", 2), conServidores("jkanime", 5)] },
    "Ningún Servidor de video dio un enlace",
    "Probamos 2 en AnimeAV1 y 5 en jkanime.",
  ],
  [
    { reason: "no-link", sitios: [sin("animeav1", "missing"), conServidores("jkanime", 5)] },
    "Ningún Servidor de video dio un enlace",
    "Probamos los 5 que tiene jkanime para este Episodio. AnimeAV1 no lo tiene.",
  ],
  [
    { reason: "no-link", sitios: [conServidores("jkanime", 1)] },
    "Ningún Servidor de video dio un enlace",
    "Probamos el único que tiene jkanime para este Episodio.",
  ],
  [
    { reason: "no-link", sitios: [sin("animeav1", "missing"), sin("jkanime", "missing")] },
    "Ningún Servidor de video dio un enlace",
    "AnimeAV1 y jkanime todavía no tienen ninguno para este Episodio.",
  ],
  [
    { reason: "dubbed-only", sitios: [sin("animeav1", "dubbed-only"), sin("jkanime", "missing")] },
    "Solo está doblado",
    "AnimeAV1 lo tiene doblado y jkanime no lo tiene. La app solo baja la versión subtitulada.",
  ],
  [
    {
      reason: "dubbed-only",
      sitios: [sin("animeav1", "dubbed-only"), sin("jkanime", "dubbed-only")],
    },
    "Solo está doblado",
    "AnimeAV1 y jkanime lo tienen doblado. La app solo baja la versión subtitulada.",
  ],
  // De una versión anterior de la app, sin lo que dio cada Sitio.
  [{ reason: "dubbed-only" }, "Solo está doblado", "La app solo baja la versión subtitulada."],
  [
    { reason: "sitio-unresponsive", sitios: [sin("jkanime", "unresponsive")] },
    "jkanime no respondió",
    "El Sitio puede estar caído.",
  ],
  [
    {
      reason: "sitio-unresponsive",
      sitios: [sin("animeav1", "missing"), sin("jkanime", "unresponsive")],
    },
    "jkanime no respondió",
    "AnimeAV1 no tiene este Episodio, y jkanime puede estar caído.",
  ],
  [
    {
      reason: "sitio-unresponsive",
      sitios: [sin("animeav1", "unresponsive"), conServidores("jkanime", 3)],
    },
    "AnimeAV1 no respondió",
    "jkanime no dio un enlace, y AnimeAV1 puede estar caído.",
  ],
  [
    { reason: "network", saved: { receivedBytes: 71, totalBytes: 100 } },
    "Falló la conexión con el Servidor de video",
    "Pasó en los 4 intentos. La próxima vez sigue desde el 71 %.",
  ],
  [{ reason: "network" }, "Falló la conexión con el Servidor de video", "Pasó en los 4 intentos."],
  [
    { reason: "network", sitios: [sin("animeav1", "dubbed-only"), conServidores("jkanime", 5)] },
    "Falló la conexión con el Servidor de video",
    "AnimeAV1 solo tiene este Episodio doblado. Pasó en los 4 intentos.",
  ],
  [
    { reason: "sitio-verification", sitios: [sin("jkanime", "verification")] },
    "jkanime pidió otra vez la verificación",
    "Sin ella no pudimos abrir sus reproductores, y los demás Servidores de video no dieron un enlace.",
  ],
  [
    { reason: "foreign-file", path: "05.mkv" },
    "Ya hay un archivo que no creó la app",
    "Es 05.mkv y no lo vamos a sobrescribir. Muévelo o cámbiale el nombre, y reintenta.",
  ],
])("dice el motivo de %o y deja reintentar", (fallo, title, text) => {
  expect(infoOf(fallo)).toEqual({ title, text, action: "retry" });
});

test("no ofrece reintentar lo que reintentar no arregla", () => {
  expect(infoOf({ reason: "path-too-long" })).toEqual({
    title: "La ruta es demasiado larga para Windows",
    text: "Pasa de 260 caracteres. Elige una Carpeta raíz más corta.",
    action: "change-folder",
  });
  expect(infoOf({ reason: "sitio-changed" }).action).toBeNull();
});

test("no promete reintentar solo lo que espera a que el Usuario haga algo", () => {
  const now = new Date("2026-12-24T20:00:00.000Z");
  const next = { nextAt: "2026-12-24T21:50:00.000Z" };
  const fallida = (reason: Fallo["reason"], slug = "karin"): FichaRef & { last: Fallida } => ({
    sitio: "jkanime",
    slug,
    last: {
      ...{ status: "failed", attempts: 4, finishedAt: "2026-12-24T19:00:00.000Z" },
      fallo: { reason, sitios: [], path: null, saved: null },
    },
  });
  const [network, foreign] = [fallida("network"), fallida("foreign-file")];
  const notFollowed = fallida("network", "toriko");
  const textOf = (
    fallidas: (typeof network)[],
    revision: { nextAt: string | null } | null = next,
  ) => nextTryText(fallidas, ({ slug }) => slug === "karin", revision, now);
  const again = "Se intentan otra vez después de la próxima Revisión";

  expect(textOf([network])).toBe(`${again}, en 1 h 50 min.`);
  expect(textOf([network], { nextAt: null })).toBe(`${again}, que ya toca.`);
  expect(textOf([network], null)).toBe(`${again}.`);
  expect(textOf([foreign])).toBe(
    "Se intentan otra vez cuando muevas el archivo y pulses su botón.",
  );
  expect(textOf([foreign, network])).toBe(
    `${again}, en 1 h 50 min, salvo las de un archivo que no creó la app: esas esperan a que lo muevas.`,
  );
  expect(textOf([notFollowed])).toBe("Se intentan otra vez cuando pulses su botón.");
  expect(textOf([notFollowed, foreign])).toBe("Se intentan otra vez cuando pulses su botón.");
  expect(textOf([notFollowed, network])).toBe(
    `${again}, en 1 h 50 min, salvo las de Animes que no sigues: esas esperan a que pulses su botón.`,
  );
  expect(textOf([notFollowed, foreign, network])).toBe(
    `${again}, en 1 h 50 min, salvo las de un archivo que no creó la app o de Animes que no sigues: esas esperan a que pulses su botón.`,
  );
});
