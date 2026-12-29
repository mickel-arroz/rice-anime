import { z } from "zod";
import { type Orden, ordenes } from "../shared/seguimientos.ts";
import { type OrdenDeVistos, ordenesDeVistos } from "../shared/vistos.ts";
import { createJsonFile } from "./json-file.ts";

interface Ordenes {
  seguimientos: Orden;
  vistos: OrdenDeVistos;
}

const initial: Ordenes = { seguimientos: "recent", vistos: "marked" };
const schemas = { seguimientos: z.enum(ordenes), vistos: z.enum(ordenesDeVistos) };
/** Si uno falta o no vale, el otro se conserva. */
const saved = z.object({
  seguimientos: schemas.seguimientos.catch(initial.seguimientos),
  vistos: schemas.vistos.catch(initial.vistos),
});

/** Cómo se ordenan "Estoy viendo" y "Vistos", para todos los Usuarios de esta PC. */
export function createAjusteDeOrden(file: string) {
  const ordenesFile = createJsonFile<Ordenes>(file, saved, initial);
  const ajusteOf = <Lista extends keyof Ordenes>(
    lista: Lista,
    schema: z.ZodType<Ordenes[Lista]>,
  ) => ({
    get: () => ordenesFile.get()[lista],
    set(orden: Ordenes[Lista]) {
      // Llega por IPC: el tipo no garantiza el valor.
      const next = { ...ordenesFile.get(), [lista]: schema.parse(orden) };
      try {
        ordenesFile.set(next);
      } catch (error) {
        // Vale hasta que se cierre la app.
        console.error("No se pudo recordar el orden:", error);
      }
    },
  });
  return {
    seguimientos: ajusteOf("seguimientos", schemas.seguimientos),
    vistos: ajusteOf("vistos", schemas.vistos),
  };
}
