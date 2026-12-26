import { type DescargaReason, fichaKey, jkanime, sitioReasons } from "@rice-anime/shared";
import { z } from "zod";

/*
 * Lo que F5 dejó guardado en la computadora. Solo había un Sitio, así que no dice de cuál es cada cosa:
 * todo es de jkanime. Se lee como lo de ahora, y queda así la próxima vez que se guarde. Sin esto, un
 * archivo de F5 no tendría la forma esperada y se tomaría por dañado: se perdería lo que recuerda.
 */

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Una lista de cosas que son de una Ficha. */
export const conFichaDeF5 = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess(
    (list) =>
      Array.isArray(list)
        ? list.map((one) => (isObject(one) ? { sitio: jkanime.id, ...one } : one))
        : list,
    schema,
  );

/** Los motivos de fallo nombraban a jkanime. */
const reasons = new Map<unknown, DescargaReason>([
  ["jkanime-unresponsive", sitioReasons.unresponsive],
  ["jkanime-changed", sitioReasons.changed],
  ["jkanime-verification", sitioReasons.verification],
]);
export const conMotivoDeF5 = <Schema extends z.ZodType>(schema: Schema) =>
  z.preprocess((reason) => reasons.get(reason) ?? reason, schema);

/** Cambia las claves de F5, que empezaban por el slug. */
const conClaves = <Schema extends z.ZodType>(schema: Schema, isDeF5: (key: string) => boolean) =>
  z.preprocess(
    (record) =>
      isObject(record)
        ? Object.fromEntries(
            Object.entries(record).map(([key, value]) => [
              isDeF5(key) ? fichaKey({ sitio: jkanime.id, slug: key }) : key,
              value,
            ]),
          )
        : record,
    schema,
  );

/** Lo de cada Ficha. La clave era el slug. */
export const conCarpetasDeF5 = <Schema extends z.ZodType>(schema: Schema) =>
  conClaves(schema, (key) => !key.includes("/"));

/** Lo de cada Episodio. La clave era el slug y el número. Ahora también puede ser la ruta de un archivo. */
export const conEpisodiosDeF5 = <Schema extends z.ZodType>(schema: Schema) =>
  conClaves(schema, (key) => /^[^/]+\/[\d.]+$/.test(key));
