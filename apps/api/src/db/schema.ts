import type {
  DescargaReason,
  DescargaResult,
  EmparejamientoResult,
  EstadoDeAnime,
  SitioId,
  TipoDeAnime,
} from "@rice-anime/shared";
import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/*
 * Tablas que requiere Better Auth. Sus nombres y columnas los fija la librería: `user` es el
 * Usuario del glosario. Base generada con `pnpm dlx auth generate`.
 */

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(now)
    .$onUpdate(() => new Date())
    .notNull(),
};

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).default(false).notNull(),
  image: text("image"),
  ...timestamps,
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /**
     * El Dispositivo que la abrió, desde que se registra con ella; antes, `null`. También lo es en las
     * que ya existían al añadir esta columna, hasta que su Dispositivo se registra otra vez.
     */
    dispositivoId: text("dispositivo_id"),
    ...timestamps,
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

/** Código de un solo uso con el que la app termina el login. Se borra al canjearlo. */
export const desktopLoginCode = sqliteTable("desktop_login_code", {
  /** Solo se guarda el hash: leer la base no permite canjear un código. */
  codeHash: text("code_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  codeChallenge: text("code_challenge").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * Dispositivo del glosario: una instalación de la app vinculada a un Usuario. El `id` lo genera la
 * instalación. Si otro Usuario entra en la misma, tiene su propio Dispositivo, casi siempre con ese `id`:
 * por eso la clave son los dos, y toda consulta filtra también por Usuario.
 */
export const dispositivo = sqliteTable(
  "dispositivo",
  {
    id: text("id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    os: text("os").notNull(),
    linkedAt: integer("linked_at", { mode: "timestamp_ms" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
    /** Cuándo se activó "Esta PC descarga episodios"; `null` si no descarga. */
    downloadsSince: integer("downloads_since", { mode: "timestamp_ms" }),
    /**
     * Cuándo se desvinculó. La fila se queda, con su historial de Descargas, y así su `id` no se puede
     * volver a usar.
     */
    unlinkedAt: integer("unlinked_at", { mode: "timestamp_ms" }),
  },
  (table) => [primaryKey({ columns: [table.userId, table.id] })],
);

/**
 * Los tokens de las sesiones revocadas al desvincular su Dispositivo. Ya no dan acceso: solo sirven
 * para decirle a quien traiga uno por qué, que puede ser meses después.
 */
export const unlinkedSession = sqliteTable("unlinked_session", {
  token: text("token").primaryKey(),
});

/*
 * El Catálogo: lo que se leyó de los Sitios, guardado una sola vez para todos los Usuarios (ADR 0007). Un
 * Anime no tiene tabla: es el conjunto de sus Fichas (ADR 0009). Lo demás, también lo de cada Usuario,
 * dice siempre de qué Ficha es.
 */

/** Lo que dice de qué Ficha es una fila. El mismo slug en dos Sitios son dos Fichas. */
const fichaColumns = () => ({
  sitio: text("sitio").$type<SitioId>().notNull(),
  slug: text("slug").notNull(),
});

export const ficha = sqliteTable(
  "ficha",
  {
    ...fichaColumns(),
    title: text("title").notNull(),
    imageUrl: text("image_url"),
    description: text("description"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** Cuántos Episodios tenía la lista de su Sitio al leerla completa; `null` si nunca se leyó así. */
    listedCount: integer("listed_count"),
    /** El último de esa lista. */
    listedLast: real("listed_last"),
    /** Cuándo la leyó completa una Revisión. */
    revisedAt: integer("revised_at", { mode: "timestamp_ms" }),
    /** El siguiente Episodio que debería publicar su Sitio, y cuándo; `null` si no se espera ninguno. */
    expectedNumber: real("expected_number"),
    expectedAt: integer("expected_at", { mode: "timestamp_ms" }),
    /** Lo que dijo su Sitio la última vez que se leyó; `null` si no se sabe. */
    tipo: text("tipo").$type<TipoDeAnime>(),
    estado: text("estado").$type<EstadoDeAnime>(),
  },
  (table) => [
    primaryKey({ columns: [table.sitio, table.slug] }),
    // Para los que se llaman igual: `animes-nuevos.ts` lo busca escrito así.
    index("ficha_title_idx").on(table.sitio, sql`lower(${table.title})`),
  ],
);

export const episodio = sqliteTable(
  "episodio",
  {
    ...fichaColumns(),
    /** Tal como lo publica su Sitio; puede tener decimales. */
    number: real("number").notNull(),
    url: text("url").notNull(),
    /** Cuándo se detectó por primera vez: hace de fecha de publicación, que no todos los Sitios dan. */
    detectedAt: integer("detected_at", { mode: "timestamp_ms" }).notNull(),
    /**
     * Cuándo lo publicó su Sitio o, si no lo dice, cuándo se vio aparecer. `null` si ya estaba la primera
     * vez que se leyó su lista: no se sabe, y no es nuevo, salvo que después lo digan los Últimos agregados.
     */
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    /** Episodio especial: su número no es entero. */
    special: integer("special", { mode: "boolean" })
      .notNull()
      .generatedAlwaysAs(sql`"number" <> cast("number" as integer)`, { mode: "virtual" }),
  },
  (table) => [
    primaryKey({ columns: [table.sitio, table.slug, table.number] }),
    foreignKey({
      columns: [table.sitio, table.slug],
      foreignColumns: [ficha.sitio, ficha.slug],
    }).onDelete("cascade"),
  ],
);

/** Las claves de una tabla que relaciona una Ficha con otra: si se borra cualquiera, se borra la fila. */
const fichaKeys = (table: Record<"sitio" | "slug" | "otroSitio" | "otroSlug", AnySQLiteColumn>) => [
  foreignKey({
    columns: [table.sitio, table.slug],
    foreignColumns: [ficha.sitio, ficha.slug],
  }).onDelete("cascade"),
  foreignKey({
    columns: [table.otroSitio, table.otroSlug],
    foreignColumns: [ficha.sitio, ficha.slug],
  }).onDelete("cascade"),
];

/**
 * Lo que se sabe de una Ficha en otro Sitio, para todos los Usuarios. Si están emparejadas hay dos filas,
 * una desde cada Ficha: por la clave, ninguna de las dos se puede emparejar con otra de ese Sitio. Un grupo se guarda
 * completo: con tres Fichas son seis filas (`grupos.ts`). Nada de
 * lo ya registrado de una Ficha cambia por estar emparejada, así que se puede deshacer (ADR 0009).
 */
export const emparejamiento = sqliteTable(
  "emparejamiento",
  {
    ...fichaColumns(),
    otroSitio: text("otro_sitio").$type<SitioId>().notNull(),
    /** Su Ficha allí. `null` si no se emparejó. */
    otroSlug: text("otro_slug"),
    result: text("result").$type<EmparejamientoResult>().notNull(),
    /**
     * El último Episodio de su lista al buscarla. Si no se emparejó y cambia, se busca otra vez: puede que
     * ya esté, o que ya cuadre.
     */
    listedLast: real("listed_last"),
    searchedAt: integer("searched_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.sitio, table.slug, table.otroSitio] }),
    ...fichaKeys(table),
  ],
);

/**
 * Lo que un Usuario decidió a mano de una Ficha en otro Sitio. Solo vale para él, y manda sobre lo que se
 * emparejó solo. Como en `emparejamiento`, si las dos van juntas hay una fila desde cada una. Entre dos que ya se
 * emparejaron solas no hace falta ninguna.
 */
export const emparejamientoManual = sqliteTable(
  "emparejamiento_manual",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...fichaColumns(),
    otroSitio: text("otro_sitio").$type<SitioId>().notNull(),
    /** Su Ficha allí. `null` si no hay ninguna. */
    otroSlug: text("otro_slug"),
    /**
     * Lo dijo él: esa otra es la que eligió, o que no hay ninguna. En la fila de vuelta es `false`: el Anime ya tenía
     * la suya. Sin Ficha y `false`, hay dudas: lo que se emparejó solo choca con lo que él decidió.
     */
    chosen: integer("chosen", { mode: "boolean" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.sitio, table.slug, table.otroSitio] }),
    ...fichaKeys(table),
    // Quién decidió algo de una Ficha: si se empareja sola, hay que ver cómo queda su Anime (`grupos.ts`).
    index("emparejamiento_manual_ficha_idx").on(table.sitio, table.slug),
  ],
);

/**
 * Las Fichas que un Usuario quitó de un Anime, desde cada una de las que siguen en él. Lo que pasó con
 * ellas hasta entonces sigue siendo de ese Anime: ni se repite una Descarga, ni es nuevo un Episodio que
 * ya se conocía.
 */
export const fichaAnterior = sqliteTable(
  "ficha_anterior",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...fichaColumns(),
    otroSitio: text("otro_sitio").$type<SitioId>().notNull(),
    otroSlug: text("otro_slug").notNull(),
    removedAt: integer("removed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.sitio, table.slug, table.otroSitio, table.otroSlug],
    }),
    ...fichaKeys(table),
  ],
);

/** Los Últimos agregados que leyó la última Revisión. Cada lista reemplaza entera a la anterior. */
export const ultimoAgregado = sqliteTable(
  "ultimo_agregado",
  {
    /** Su lugar en la lista de su Sitio, desde el 0. */
    position: integer("position").primaryKey(),
    ...fichaColumns(),
    number: real("number").notNull(),
    /** La del Episodio en la página de inicio. No es la portada del Anime. */
    imageUrl: text("image_url"),
  },
  (table) => [
    foreignKey({
      columns: [table.sitio, table.slug, table.number],
      foreignColumns: [episodio.sitio, episodio.slug, episodio.number],
    }).onDelete("cascade"),
  ],
);

/**
 * Los Animes que la Revisión vio entre los que un Sitio acaba de añadir. Se acumulan, y solo los añade
 * ella: abrir el Detalle de uno antiguo no lo hace nuevo. Desde cuándo lo es cada uno, y hasta cuándo, lo
 * dice `animes-nuevos.ts`.
 */
export const animeNuevo = sqliteTable(
  "anime_nuevo",
  {
    ...fichaColumns(),
    /** Cuándo lo añadió su Sitio o, si no lo dice, cuándo se detectó su primer Episodio. No cambia. */
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
    /** Cuándo se subió la última lista en la que estaba. */
    listedAt: integer("listed_at", { mode: "timestamp_ms" }).notNull(),
    /** Cuándo se leyó su Ficha, aunque fuera al abrir su Detalle, sin ningún Episodio; `null` si nunca pasó. */
    emptyAt: integer("empty_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    primaryKey({ columns: [table.sitio, table.slug] }),
    foreignKey({
      columns: [table.sitio, table.slug],
      foreignColumns: [ficha.sitio, ficha.slug],
    }).onDelete("cascade"),
  ],
);

/**
 * Los Animes nuevos que un Usuario descartó, por las Fichas que tenían. Valen para todas las del Anime.
 */
export const animeDescartado = sqliteTable(
  "anime_descartado",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...fichaColumns(),
    /** Después lo deshizo. No se borra: así se sabe que ya lo conoce (`descartes.ts`). */
    restored: integer("restored", { mode: "boolean" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.sitio, table.slug] }),
    foreignKey({
      columns: [table.sitio, table.slug],
      foreignColumns: [ficha.sitio, ficha.slug],
    }).onDelete("cascade"),
  ],
);

/**
 * Un Usuario está viendo el Anime de esa Ficha. La clave garantiza uno solo por Usuario y Ficha, y toda
 * consulta filtra por Usuario. Si siguió dos Fichas que después se emparejaron, solo cuenta el más
 * antiguo (`isSeguimientoOf`).
 */
export const seguimiento = sqliteTable(
  "seguimiento",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...fichaColumns(),
    /** Entero: un Episodio especial no puede ser el de inicio. */
    startEpisodio: integer("start_episodio").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.sitio, table.slug] }),
    foreignKey({ columns: [table.sitio, table.slug], foreignColumns: [ficha.sitio, ficha.slug] }),
  ],
);

/**
 * Un Usuario terminó de ver el Anime de esa Ficha, con las estrellas que le dio. Si marcó dos Fichas que después
 * se emparejaron, solo cuenta el que calificó más tarde (`isVistoOf`).
 */
export const visto = sqliteTable(
  "visto",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...fichaColumns(),
    calificacion: real("calificacion").notNull(),
    /** Cuándo se marcó, o cuándo lo terminó por última vez si lo volvió a seguir. */
    markedAt: integer("marked_at", { mode: "timestamp_ms" }).notNull(),
    /** Cuándo se calificó por última vez. */
    ratedAt: integer("rated_at", { mode: "timestamp_ms" }).notNull(),
    /** Los del Seguimiento que se quitó al marcarlo, para poder devolverlo; `null` si no se seguía. */
    startEpisodio: integer("start_episodio"),
    followedAt: integer("followed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.sitio, table.slug] }),
    foreignKey({ columns: [table.sitio, table.slug], foreignColumns: [ficha.sitio, ficha.slug] }),
    check(
      "visto_calificacion",
      sql`"calificacion" between 1 and 5 and "calificacion" * 2 = cast("calificacion" * 2 as integer)`,
    ),
    // Los últimos marcados: una tanda lee solo los suyos.
    index("visto_marked_idx").on(table.userId, table.markedAt, table.slug, table.sitio),
    // Quién marcó una Ficha, para subir su versión (`version-de-vistos.ts`).
    index("visto_ficha_idx").on(table.sitio, table.slug),
  ],
);

/** Cuántas veces cambiaron los Vistos de un Usuario. Sin fila, ninguna. La sube `version-de-vistos.ts`. */
export const versionDeVistos = sqliteTable("version_de_vistos", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
});

/**
 * El registro de Descargas: una fila por cada una que terminó en un Dispositivo (ADR 0004), con la Ficha
 * de la que salió. No depende del Seguimiento: se conserva aunque el Usuario deje de seguir el Anime.
 */
export const descarga = sqliteTable(
  "descarga",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    dispositivoId: text("dispositivo_id").notNull(),
    ...fichaColumns(),
    /**
     * La Ficha para cuyo Anime cuenta. Es la de arriba, salvo que el Usuario la quitara de él: entonces,
     * una de las que siguen. El valor por defecto es solo de la migración que las añadió.
     */
    animeSitio: text("anime_sitio")
      .$type<SitioId>()
      .notNull()
      .default("" as SitioId),
    animeSlug: text("anime_slug").notNull().default(""),
    number: real("number").notNull(),
    result: text("result").$type<DescargaResult>().notNull(),
    /** Por qué terminó así, si hay algo que decir. */
    reason: text("reason").$type<DescargaReason>(),
    /** El Servidor de video que se usó, si se llegó a usar alguno. */
    videoServer: text("video_server"),
    attempts: integer("attempts").notNull(),
    /** Lo que pesa el archivo, si se sabe. */
    sizeBytes: integer("size_bytes"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.dispositivoId],
      foreignColumns: [dispositivo.userId, dispositivo.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.sitio, table.slug, table.number],
      foreignColumns: [episodio.sitio, episodio.slug, episodio.number],
    }).onDelete("cascade"),
    // Con su comienzo, para que el Dispositivo pueda repetir un registro sin duplicarlo.
    uniqueIndex("descarga_episodio_idx").on(
      table.userId,
      table.dispositivoId,
      table.sitio,
      table.slug,
      table.number,
      table.startedAt,
    ),
    index("descarga_anime_idx").on(
      table.userId,
      table.dispositivoId,
      table.animeSitio,
      table.animeSlug,
      table.number,
    ),
  ],
);

/**
 * Lo último que el Usuario pidió a mano de un Episodio en un Dispositivo. Sigue pendiente mientras no
 * termine una Descarga posterior.
 */
export const solicitud = sqliteTable(
  "solicitud",
  {
    userId: text("user_id").notNull(),
    dispositivoId: text("dispositivo_id").notNull(),
    ...fichaColumns(),
    number: real("number").notNull(),
    requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.dispositivoId, table.sitio, table.slug, table.number],
    }),
    foreignKey({
      columns: [table.userId, table.dispositivoId],
      foreignColumns: [dispositivo.userId, dispositivo.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.sitio, table.slug, table.number],
      foreignColumns: [episodio.sitio, episodio.slug, episodio.number],
    }).onDelete("cascade"),
  ],
);

/**
 * La Revisión, que es una para todo el sistema: una sola fila, con su última vez y su candado. Lo
 * tiene un Dispositivo hasta que termina o expira; como siempre, son su Usuario y su id.
 */
export const revision = sqliteTable("revision", {
  id: integer("id").primaryKey(),
  lastCompletedAt: integer("last_completed_at", { mode: "timestamp_ms" }),
  /** Cuándo se guardó la última lista de Últimos agregados, también si la Revisión se canceló. */
  ultimosAt: integer("ultimos_at", { mode: "timestamp_ms" }),
  lockUserId: text("lock_user_id"),
  lockDispositivoId: text("lock_dispositivo_id"),
  lockTakenAt: integer("lock_taken_at", { mode: "timestamp_ms" }),
  lockExpiresAt: integer("lock_expires_at", { mode: "timestamp_ms" }),
});
