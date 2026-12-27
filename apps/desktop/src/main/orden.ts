import { z } from "zod";
import { type Orden, ordenes } from "../shared/seguimientos.ts";
import { createJsonFile } from "./json-file.ts";

const ordenSchema = z.enum(ordenes);

/** Cómo se ordena "Estoy viendo", para todos los Usuarios de esta PC. */
export function createAjusteDeOrden(file: string) {
  const saved = createJsonFile<{ seguimientos: Orden }>(
    file,
    z.object({ seguimientos: ordenSchema }),
    { seguimientos: "recent" },
  );
  return {
    get: () => saved.get().seguimientos,
    set(orden: Orden) {
      // Llega por IPC: el tipo no garantiza el valor.
      const seguimientos = ordenSchema.parse(orden);
      try {
        saved.set({ seguimientos });
      } catch (error) {
        // Vale hasta que se cierre la app.
        console.error("No se pudo recordar el orden de Estoy viendo:", error);
      }
    },
  };
}
