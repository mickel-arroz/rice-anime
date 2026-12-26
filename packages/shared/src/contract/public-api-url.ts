import { z } from "zod";

/**
 * URL pública de la API en producción, sin barra final. Las dos piezas la comprueban antes de
 * usarla: la API al desplegar y el escritorio al compilar.
 */
export const publicApiUrl = z
  .string()
  .regex(
    /^https:\/\/[a-z\d-]+(\.[a-z\d-]+)+$/,
    "tiene que empezar por https:// y no llevar nada tras el dominio, ni una barra",
  );
