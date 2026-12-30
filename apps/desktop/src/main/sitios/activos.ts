import { type Sitio, sitiosActivos } from "@rice-anime/shared";

/** Los Sitios que se usan ahora, por prioridad. */
export type GetActivos = () => readonly Sitio[];

export interface ConActivos {
  /** Puede cambiar con la app abierta: se vuelve a preguntar cada vez. Sin decirlo, los que trae la app. */
  getActivos?: GetActivos | undefined;
}

export const getActivosDeLaApp: GetActivos = () => sitiosActivos;
