import { type FichaRef, type FichaUpload, sitiosActivos } from "@rice-anime/shared";
import type { SessionState } from "../shared/ipc.ts";
import type { SignedInSession } from "./session.ts";
import type { GetActivos } from "./sitios/activos.ts";
import type { AnimeLeido } from "./sitios/adapter.ts";

const linkedAt = "2026-12-23T10:00:00.000Z";

/** Los Sitios que trae la app, para los tests en los que no cambian. */
export const getActivosDeLaApp: GetActivos = () => sitiosActivos;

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
