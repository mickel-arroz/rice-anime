import type { FichaRef, SitioId } from "@rice-anime/shared";
import { and, eq, isNotNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Db } from "./db/db.ts";
import { type FichaColumns, isOfFicha } from "./db/de-ficha.ts";
import { emparejamiento, fichaAnterior, emparejamientoManual as manual } from "./db/schema.ts";

/*
 * Las Fichas de un Anime forman un grupo, con una por Sitio como máximo. Se guarda completo: cada una tiene una fila
 * con cada una de las demás, y así leerlo, que es lo que más se hace, es un solo paso (`anime.ts`). Por eso una Ficha
 * de un Sitio que no está activo no hace falta para que otras dos sigan unidas.
 *
 * Aquí está cómo quedan los grupos de un Usuario que decidió algo a mano: lo suyo manda y, en lo que no dijo, vale lo
 * automático mientras quepa.
 */

/** Dos Fichas que se emparejaron solas. */
export type Enlace = [FichaRef, FichaRef];

/** Lo que un Usuario ve de una Ficha en otro Sitio: una fila de `emparejamiento_manual`. */
export interface Decision extends FichaRef {
  otroSitio: SitioId;
  /** `null` si ahí no hay ninguna. */
  otroSlug: string | null;
  /** Lo dijo él. Si no, es la fila de vuelta o, sin Ficha, que hay dudas: su Anime y el de la otra chocan. */
  chosen: boolean;
}

/** No lo dijo nadie: ahí hay una que no cabe con las suyas. */
export const isDuda = ({ otroSlug, chosen }: Decision) => otroSlug === null && !chosen;

const keyOf = ({ sitio, slug }: FichaRef) => `${sitio}/${slug}`;
const isLinkedBy = (enlaces: Set<string>, a: FichaRef, b: FichaRef) =>
  enlaces.has(`${keyOf(a)} ${keyOf(b)}`);

/** Un Anime mientras se arma. */
interface Grupo {
  fichas: Map<SitioId, FichaRef>;
  /** Dónde no tiene ninguna, y si lo dijo el Usuario. */
  sin: Map<SitioId, boolean>;
}

const canJoin = (a: Grupo, b: Grupo) =>
  [...b.fichas.keys()].every((sitio) => !a.fichas.has(sitio) && !a.sin.has(sitio)) &&
  [...a.fichas.keys()].every((sitio) => !b.sin.has(sitio));

/**
 * Cómo quedan los Animes de un Usuario con lo que decidió y lo que se emparejó solo, y las filas que hay que guardar
 * para que se vean así desde cualquiera de sus Fichas. Los `enlaces` van por orden: si no caben todos, mandan los
 * primeros, y los demás quedan como dudosos. `nuevas` es lo que acaba de decidir, que manda sobre lo de antes.
 */
export function armarGrupos(guardadas: Decision[], enlaces: Enlace[], nuevas: Decision[] = []) {
  const byLugar = (some: Decision[]) =>
    new Map(some.map((one) => [`${keyOf(one)} ${one.otroSitio}`, one]));
  const filas = byLugar([...guardadas, ...nuevas]);
  const filaDe = (ref: FichaRef, sitio: SitioId) => filas.get(`${keyOf(ref)} ${sitio}`);
  const grupos = new Map<string, Grupo>();
  const grupoOf = (ref: FichaRef) => {
    let grupo = grupos.get(keyOf(ref));
    if (!grupo) {
      grupo = { fichas: new Map([[ref.sitio, ref]]), sin: new Map() };
      grupos.set(keyOf(ref), grupo);
    }
    return grupo;
  };
  const join = (a: Grupo, b: Grupo) => {
    if (a === b) return;
    for (const [sitio, ref] of b.fichas) {
      a.fichas.set(sitio, ref);
      grupos.set(keyOf(ref), a);
    }
    for (const [sitio, chosen] of b.sin) a.sin.set(sitio, chosen || a.sin.get(sitio) === true);
  };

  for (const { sitio, slug, otroSitio, otroSlug, chosen } of filas.values()) {
    const grupo = grupoOf({ sitio, slug });
    if (otroSlug !== null) join(grupo, grupoOf({ sitio: otroSitio, slug: otroSlug }));
    else grupo.sin.set(otroSitio, chosen || grupo.sin.get(otroSitio) === true);
  }
  for (const [one, other] of enlaces) {
    const [suyo, otro] = [grupoOf(one), grupoOf(other)];
    // Alguna de las dos ya tiene dicho con cuál va ahí.
    if (suyo === otro || filaDe(one, other.sitio) || filaDe(other, one.sitio)) continue;
    if (canJoin(suyo, otro)) join(suyo, otro);
    else {
      if (!suyo.fichas.has(other.sitio) && !suyo.sin.has(other.sitio))
        suyo.sin.set(other.sitio, false);
      if (!otro.fichas.has(one.sitio) && !otro.sin.has(one.sitio)) otro.sin.set(one.sitio, false);
    }
  }

  const automaticos = new Set(
    enlaces.flatMap(([a, b]) => [`${keyOf(a)} ${keyOf(b)}`, `${keyOf(b)} ${keyOf(a)}`]),
  );
  const todos = [...new Set(grupos.values())];
  const antes = byLugar(guardadas);
  const guardar = todos
    .flatMap((grupo) => filasOf(grupo, automaticos, filaDe))
    .filter((fila) => {
      const before = antes.get(`${keyOf(fila)} ${fila.otroSitio}`);
      return before?.otroSlug !== fila.otroSlug || before.chosen !== fila.chosen;
    });
  return { grupos: todos.map(({ fichas }) => [...fichas.values()]), guardar };
}

/** Las filas con las que se ve un grupo. */
function filasOf(
  { fichas, sin }: Grupo,
  automaticos: Set<string>,
  filaDe: (ref: FichaRef, sitio: SitioId) => Decision | undefined,
): Decision[] {
  const suyas = [...fichas.values()];
  const isChosen = (ref: FichaRef) =>
    suyas.some((one) => {
      const fila = filaDe(one, ref.sitio);
      return fila?.otroSlug === ref.slug && fila.chosen;
    });
  return suyas.flatMap((one) => [
    ...suyas
      .filter(
        (other) =>
          other !== one &&
          // Las que se emparejaron solas ya se ven, salvo que alguna tenga algo dicho: entonces hacen falta las dos.
          (!isLinkedBy(automaticos, one, other) ||
            filaDe(one, other.sitio) ||
            filaDe(other, one.sitio)),
      )
      .map((other) => ({
        ...{ ...one, otroSitio: other.sitio, otroSlug: other.slug, chosen: isChosen(other) },
      })),
    ...[...sin].map(([otroSitio, chosen]) => ({ ...one, otroSitio, otroSlug: null, chosen })),
  ]);
}

export interface DecisionDe extends Decision {
  userId: string;
}

/**
 * Lo que hace falta para `armarGrupos`: todo lo que se puede alcanzar desde esas Fichas, una junto a otra, para cada
 * Usuario. `desde` es una consulta con el Usuario, el Sitio y el slug. Van por su clave: no recorre ninguna tabla.
 */
export const selectVecinas = (db: Db, desde: SQL) => {
  const de = { sitio: sql.raw("de.sitio"), slug: sql.raw("de.slug") };
  const isDe = (table: FichaColumns) => isOfFicha(table, de);
  return db.all<{ decisiones: string; enlaces: string }>(sql`
    with recursive de(user_id, sitio, slug) as (
      ${desde}
      union
      select de.user_id, ${manual.otroSitio}, ${manual.otroSlug} from de cross join ${manual}
        where ${manual.userId} = de.user_id and ${isDe(manual)} and ${isNotNull(manual.otroSlug)}
      union
      select de.user_id, ${emparejamiento.otroSitio}, ${emparejamiento.otroSlug} from de cross join ${emparejamiento}
        where ${isDe(emparejamiento)} and ${isNotNull(emparejamiento.otroSlug)}
    )
    select (
      select json_group_array(json_object('userId', ${manual.userId}, 'sitio', ${manual.sitio}, 'slug', ${manual.slug},
        'otroSitio', ${manual.otroSitio}, 'otroSlug', ${manual.otroSlug}, 'chosen', ${manual.chosen}))
      from de cross join ${manual} where ${manual.userId} = de.user_id and ${isDe(manual)}
    ) as decisiones, (
      select json_group_array(json_object('userId', de.user_id, 'par', json_array(
        json_object('sitio', de.sitio, 'slug', de.slug),
        json_object('sitio', ${emparejamiento.otroSitio}, 'slug', ${emparejamiento.otroSlug}))))
      from de cross join ${emparejamiento}
      where ${isDe(emparejamiento)} and ${isNotNull(emparejamiento.otroSlug)}
    ) as enlaces`);
};

/** Lo de cada Usuario, por separado: de lo que solo alcanza otro no se leyó qué decidió él. */
export function readVecinas([row]: { decisiones: string; enlaces: string }[]) {
  type Fila = Omit<Decision, "chosen"> & { userId: string; chosen: number };
  const filas = Map.groupBy(JSON.parse(row?.decisiones ?? "[]") as Fila[], ({ userId }) => userId);
  const pares = Map.groupBy(
    JSON.parse(row?.enlaces ?? "[]") as { userId: string; par: Enlace }[],
    ({ userId }) => userId,
  );
  return [...new Set([...filas.keys(), ...pares.keys()])].map((userId) => ({
    userId,
    decisiones: (filas.get(userId) ?? []).map(
      ({ userId: _, ...one }): Decision => ({ ...one, chosen: one.chosen === 1 }),
    ),
    enlaces: (pares.get(userId) ?? []).map(({ par }) => par),
  }));
}

/** Una Ficha de un Anime de un Usuario: las del mismo comparten el número. */
export interface FichaDeGrupo extends FichaRef {
  userId: string;
  grupo: number;
}

/** Las de los Animes con más de una. El número es único entre los de ese Usuario. */
export const fichasDeGrupos = (userId: string, grupos: FichaRef[][]): FichaDeGrupo[] =>
  grupos.flatMap((fichas, grupo) =>
    fichas.length > 1 ? fichas.map(({ sitio, slug }) => ({ userId, grupo, sitio, slug })) : [],
  );

const fieldOf = (row: string, name: string) => sql.raw(`${row}.value ->> '${name}'`);
const refOf = (row: string): FichaColumns => ({
  sitio: sql`(${fieldOf(row, "sitio")})`,
  slug: sql`(${fieldOf(row, "slug")})`,
});

const suya = alias(fichaAnterior, "suya");
/**
 * Guarda cómo quedan los grupos de esos Usuarios. Lo que se sabe de las Fichas que cada uno quitó vale desde todas las
 * de su Anime. Con `when`, solo si se cumple en la misma transacción, y sin cambiar nada de lo ya dicho.
 */
export function guardarGrupos(db: Db, guardar: DecisionDe[], fichas: FichaDeGrupo[], when?: SQL) {
  const filas = sql`json_each(${JSON.stringify(guardar)}) as fila`;
  const deGrupo = JSON.stringify(fichas);
  const insertFilas = db.insert(manual).select(
    // En el orden de las columnas de la tabla.
    sql`select ${fieldOf("fila", "userId")}, ${fieldOf("fila", "sitio")}, ${fieldOf("fila", "slug")},
      ${fieldOf("fila", "otroSitio")}, ${fieldOf("fila", "otroSlug")}, ${fieldOf("fila", "chosen")}
      from ${filas} where ${when ?? sql`true`}`,
  );
  return [
    when
      ? insertFilas.onConflictDoNothing()
      : insertFilas.onConflictDoUpdate({
          target: [manual.userId, manual.sitio, manual.slug, manual.otroSitio],
          set: { otroSlug: sql`excluded.otro_slug`, chosen: sql`excluded.chosen` },
        }),
    db
      .insert(fichaAnterior)
      .select(
        sql`select ${suya.userId}, ${refOf("una").sitio}, ${refOf("una").slug},
          ${suya.otroSitio}, ${suya.otroSlug}, max(${suya.removedAt})
          from json_each(${deGrupo}) as una
          join json_each(${deGrupo}) as otra on ${fieldOf("otra", "grupo")} = ${fieldOf("una", "grupo")}
            and ${fieldOf("otra", "userId")} = ${fieldOf("una", "userId")} and otra.key <> una.key
          cross join ${fichaAnterior} as ${suya} on ${and(
            eq(suya.userId, sql`(${fieldOf("otra", "userId")})`),
            isOfFicha(suya, refOf("otra")),
          )}
          where ${when ?? sql`true`}
          group by 1, 2, 3, 4, 5`,
      )
      .onConflictDoUpdate({
        target: [
          ...[fichaAnterior.userId, fichaAnterior.sitio, fichaAnterior.slug],
          ...[fichaAnterior.otroSitio, fichaAnterior.otroSlug],
        ],
        // Si varias la habían quitado, cuenta la última vez.
        set: { removedAt: sql`max(${fichaAnterior.removedAt}, excluded.removed_at)` },
      }),
  ] as const;
}
