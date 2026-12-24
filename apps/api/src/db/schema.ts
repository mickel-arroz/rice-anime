import type { DescargaReason, DescargaResult } from "@rice-anime/shared";
import { sql } from "drizzle-orm";
import {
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
export const unlinkedSession = sqliteTable(
  "unlinked_session",
  {
    token: text("token").primaryKey(),
    userId: text("user_id").notNull(),
    dispositivoId: text("dispositivo_id").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.dispositivoId],
      foreignColumns: [dispositivo.userId, dispositivo.id],
    }).onDelete("cascade"),
  ],
);

/*
 * El Catálogo: lo que se leyó de jkanime, guardado una sola vez para todos los Usuarios (ADR 0007).
 */

export const anime = sqliteTable("anime", {
  slug: text("slug").primaryKey(),
  title: text("title").notNull(),
  imageUrl: text("image_url"),
  description: text("description"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  /** Cuántos Episodios tenía la lista de jkanime al leerla completa; `null` si nunca se leyó así. */
  listedCount: integer("listed_count"),
  /** El último de esa lista. */
  listedLast: real("listed_last"),
  /** Cuándo lo leyó completo una Revisión. */
  revisedAt: integer("revised_at", { mode: "timestamp_ms" }),
});

export const episodio = sqliteTable(
  "episodio",
  {
    animeSlug: text("anime_slug")
      .notNull()
      .references(() => anime.slug, { onDelete: "cascade" }),
    /** Tal como lo publica jkanime; puede tener decimales. */
    number: real("number").notNull(),
    url: text("url").notNull(),
    /** Cuándo se detectó por primera vez: hace de fecha de publicación, que jkanime no da. */
    detectedAt: integer("detected_at", { mode: "timestamp_ms" }).notNull(),
    /** Episodio especial: su número no es entero. */
    special: integer("special", { mode: "boolean" })
      .notNull()
      .generatedAlwaysAs(sql`"number" <> cast("number" as integer)`, { mode: "virtual" }),
  },
  (table) => [primaryKey({ columns: [table.animeSlug, table.number] })],
);

/** Los Últimos agregados que leyó la última Revisión. Cada lista reemplaza entera a la anterior. */
export const ultimoAgregado = sqliteTable(
  "ultimo_agregado",
  {
    /** Su lugar en la lista de jkanime, desde el 0. */
    position: integer("position").primaryKey(),
    animeSlug: text("anime_slug").notNull(),
    number: real("number").notNull(),
    /** La del Episodio en la página de inicio. No es la portada del Anime. */
    imageUrl: text("image_url"),
  },
  (table) => [
    foreignKey({
      columns: [table.animeSlug, table.number],
      foreignColumns: [episodio.animeSlug, episodio.number],
    }).onDelete("cascade"),
  ],
);

/**
 * Un Usuario está viendo un Anime. La clave garantiza uno solo por Usuario y Anime, y toda consulta
 * filtra por Usuario.
 */
export const seguimiento = sqliteTable(
  "seguimiento",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    animeSlug: text("anime_slug")
      .notNull()
      .references(() => anime.slug),
    /** Entero: un Episodio especial no puede ser el de inicio. */
    startEpisodio: integer("start_episodio").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.animeSlug] })],
);

/**
 * El registro de Descargas: una fila por cada una que terminó en un Dispositivo (ADR 0004). No
 * depende del Seguimiento: se conserva aunque el Usuario deje de seguir el Anime.
 */
export const descarga = sqliteTable(
  "descarga",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    dispositivoId: text("dispositivo_id").notNull(),
    animeSlug: text("anime_slug").notNull(),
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
      columns: [table.animeSlug, table.number],
      foreignColumns: [episodio.animeSlug, episodio.number],
    }).onDelete("cascade"),
    // Con su comienzo, para que el Dispositivo pueda repetir un registro sin duplicarlo.
    uniqueIndex("descarga_episodio_idx").on(
      table.userId,
      table.dispositivoId,
      table.animeSlug,
      table.number,
      table.startedAt,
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
    animeSlug: text("anime_slug").notNull(),
    number: real("number").notNull(),
    requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.dispositivoId, table.animeSlug, table.number] }),
    foreignKey({
      columns: [table.userId, table.dispositivoId],
      foreignColumns: [dispositivo.userId, dispositivo.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.animeSlug, table.number],
      foreignColumns: [episodio.animeSlug, episodio.number],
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
