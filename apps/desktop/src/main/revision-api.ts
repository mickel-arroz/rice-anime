import {
  type AnimeUpload,
  type RevisionEnd,
  revisionAnimePath,
  revisionEndPath,
  revisionLock,
  revisionLockPath,
  revisionPath,
  revisionStatus,
  revisionUltimosAgregadosPath,
  type UltimoAgregado,
} from "@rice-anime/shared";
import { ApiError, json, readJson } from "./api-client.ts";
import { uploadAnime } from "./catalogo.ts";
import type { Session } from "./session.ts";

/** La Revisión global, que lleva la API. Todo falla si la API no responde. */
export function createRevisionApi(request: Session["request"]) {
  return {
    getStatus: async () => readJson(await request(revisionPath), revisionStatus),
    /** Intenta tomar el candado. Si se concede, trae los Animes que hay que revisar. */
    takeLock: async () =>
      readJson(await request(revisionLockPath, { method: "POST" }), revisionLock),
    /** Sube lo leído de un Anime, y con eso renueva el candado. */
    saveAnime: (slug: string, leido: AnimeUpload) =>
      uploadAnime(request, revisionAnimePath(slug), leido),
    /** Reemplaza los Últimos agregados por los que se leyeron. También renueva el candado. */
    saveUltimosAgregados: async (ultimos: UltimoAgregado[]) => {
      const response = await request(revisionUltimosAgregadosPath, json("PUT", ultimos));
      if (!response.ok) throw new ApiError(response.status);
    },
    /** Termina la Revisión y suelta el candado. */
    end: async (result: RevisionEnd["result"]) => {
      const body: RevisionEnd = { result };
      return readJson(await request(revisionEndPath, json("POST", body)), revisionStatus);
    },
  };
}

/** ¿Falló porque este Dispositivo ya no tiene el candado? Expiró, y puede que lo tenga otro. */
export const isLockLost = (error: unknown) => error instanceof ApiError && error.status === 409;
