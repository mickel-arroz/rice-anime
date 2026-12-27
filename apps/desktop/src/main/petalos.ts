import { z } from "zod";
import {
  type AjusteDePetalos,
  type MedidaDePetalos,
  petalosOriginales,
  rangosDePetalos,
} from "../shared/petalos.ts";
import { createJsonFile } from "./json-file.ts";

const medida = (name: MedidaDePetalos) =>
  z.number().min(rangosDePetalos[name].min).max(rangosDePetalos[name].max);

const petalosSchema = z.object({
  isEnabled: z.boolean(),
  size: medida("size"),
  count: medida("count"),
  speed: medida("speed"),
  transparency: medida("transparency"),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable(),
});

/** Cómo son los pétalos del fondo, para todos los Usuarios de esta PC. */
export function createAjusteDePetalos(file: string) {
  const saved = createJsonFile<AjusteDePetalos>(file, petalosSchema, petalosOriginales);
  return {
    get: saved.get,
    set(petalos: AjusteDePetalos) {
      // Llega por IPC: el tipo no garantiza el valor.
      const next = petalosSchema.parse(petalos);
      try {
        saved.set(next);
      } catch (error) {
        // Vale hasta que se cierre la app.
        console.error("No se pudo recordar cómo son los pétalos:", error);
      }
    },
  };
}
