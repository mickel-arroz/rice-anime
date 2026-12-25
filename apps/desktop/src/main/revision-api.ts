import {
  type AnimeAtrasado,
  animesAtrasados,
  animesNuevosPorLeer,
  type FichaPorRevisar,
  type FichaRef,
  type FichaUpload,
  fichaPath,
  type InicioUpload,
  type RevisionEnd,
  revisionAnimesNuevosPath,
  revisionAtrasadosPath,
  revisionEndPath,
  revisionFichaPath,
  revisionLock,
  revisionLockPath,
  revisionManualLockPath,
  revisionPath,
  revisionStatus,
  revisionUltimosAgregadosPath,
  type UltimoAgregado,
  ultimosAgregadosPath,
} from "@rice-anime/shared";
import { ApiError, json, readJson } from "./api-client.ts";
import { uploadFicha } from "./catalogo.ts";
import type { Session } from "./session.ts";

export type RevisionApi = ReturnType<typeof createRevisionApi>;

/** La Revisión global, que lleva la API. Todo falla si la API no responde. */
export function createRevisionApi(request: Session["request"]) {
  return {
    getStatus: async () => readJson(await request(revisionPath), revisionStatus),
    /**
     * Intenta tomar el candado. Si se concede, trae las Fichas que hay que revisar. Con `isManual` la
     * pide el Usuario, y no hace falta que toque.
     */
    takeLock: async (isManual: boolean) => {
      const path = isManual ? revisionManualLockPath : revisionLockPath;
      return readJson(await request(path, { method: "POST" }), revisionLock);
    },
    /** Los que el Sitio principal lleva atrasados, después de subir lo leído en él. */
    getAtrasados: async (): Promise<AnimeAtrasado[]> =>
      readJson(await request(revisionAtrasadosPath), animesAtrasados),
    /** Sube lo leído de una Ficha, y con eso renueva el candado. */
    saveFicha: (ficha: FichaRef, leido: FichaUpload) =>
      uploadFicha(request, revisionFichaPath(ficha), leido),
    /** Lo mismo cuando la Revisión ya terminó: va al Catálogo, como cualquier lectura. */
    saveLateFicha: (ficha: FichaRef, leido: FichaUpload) =>
      uploadFicha(request, fichaPath(ficha), leido),
    /**
     * Sube lo leído en el inicio: reemplaza los Últimos agregados y suma los Animes nuevos. También renueva
     * el candado.
     */
    saveInicio: async (inicio: InicioUpload) => {
      const response = await request(revisionUltimosAgregadosPath, json("PUT", inicio));
      if (!response.ok) throw new ApiError(response.status);
    },
    /** De los Animes nuevos que se subieron, los que falta leer. */
    getNuevosPorLeer: async (): Promise<FichaPorRevisar[]> =>
      readJson(await request(revisionAnimesNuevosPath), animesNuevosPorLeer),
    /** Pone la lista del Sitio principal en lugar de la del de respaldo. No hace nada si ya la cambió otro. */
    saveLateUltimosAgregados: async (ultimos: UltimoAgregado[]) => {
      const response = await request(ultimosAgregadosPath, json("PUT", ultimos));
      if (!response.ok && response.status !== 409) throw new ApiError(response.status);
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
