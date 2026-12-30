import {
  type FichaRef,
  type FichaUpload,
  porSitio,
  type SitioId,
  sitiosActivos,
} from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import type { Caida, NoDisponible, SitiosState } from "../shared/sitios.ts";
import type { SignedInSession } from "./session.ts";
import type { GetActivos } from "./sitios/activos.ts";
import type { AnimeLeido } from "./sitios/adapter.ts";

const linkedAt = "2026-12-23T10:00:00.000Z";

/** Los Sitios que trae la app, para los tests en los que no cambian. */
export const getActivosDeLaApp: GetActivos = () => sitiosActivos;

/** Cómo están los Sitios, según por qué no se puede usar cada uno. */
export const sitiosCon = (
  whyOf: (id: SitioId) => NoDisponible | null | undefined,
  porComprobarOf: (id: SitioId) => Caida["cause"] | undefined = () => undefined,
): SitiosState =>
  porSitio((id) => {
    const why = whyOf(id) ?? null;
    const isBlocked = why === "verification";
    return {
      ...{ isBlocked, needsVerification: isBlocked },
      caida: why === null || isBlocked ? null : { cause: why, retryAt: linkedAt },
      porComprobar: porComprobarOf(id),
    } as SitiosState[SitioId];
  });

/** La Ficha de jkanime con ese slug. */
export const enJkanime = (slug: string): FichaRef => ({ sitio: "jkanime", slug });

/** Lo que se lee en su Sitio de un Anime sin géneros ni relacionados. */
export const animeLeido = (ficha: FichaUpload): AnimeLeido => ({
  ficha,
  generos: [],
  relacionados: { startDate: null, animes: [] },
});

/** Una sesión iniciada, para los tests. */
export const signedIn = ({
  id = "ana",
  offline = false,
  downloadsSince = null as string | null,
} = {}): SignedInSession => ({
  status: "signed-in",
  usuario: { id, name: id, email: `${id}@example.com`, photoUrl: null },
  dispositivo: {
    id: "d",
    name: "PC",
    os: "Linux",
    linkedAt,
    lastSeenAt: linkedAt,
    downloadsSince,
  },
  offline,
});

export const signedOut: SessionState = {
  status: "signed-out",
  revocationFailed: false,
  loginError: null,
  unlinked: false,
};
