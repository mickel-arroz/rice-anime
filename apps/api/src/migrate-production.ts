import { createClient } from "@libsql/client";
import { createDb } from "./db/db.ts";
import { applyMigrations } from "./db/migrations.ts";
import { readProductionEnv } from "./production-env.ts";

/** Pone al día la base de Turso. Se corre antes de desplegar el código que la necesita. */
try {
  const { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: authToken } = readProductionEnv();
  const client = createClient({ url, authToken });
  console.log(`Aplicando las migraciones en ${new URL(url).host}…`);
  await applyMigrations(createDb(client));
  const { rows } = await client.execute(
    "select name from sqlite_master where type = 'table' and name not like '\\_\\_%' escape '\\' and name not like 'sqlite\\_%' escape '\\' order by name",
  );
  console.log(`Base de producción al día. Tablas: ${rows.map((row) => row.name).join(", ")}`);
} catch (error) {
  // Solo la causa de fondo: el error completo lleva la consulta entera y no dice qué hacer.
  let cause = error;
  while (cause instanceof Error && cause.cause) cause = cause.cause;
  const message = cause instanceof Error ? cause.message : "Error desconocido.";
  console.error(`No se aplicaron las migraciones. ${message}`);
  if (error !== cause) {
    console.error(
      "Si dice 401, revisa TURSO_AUTH_TOKEN. Si no encontró el servidor, revisa TURSO_DATABASE_URL y tu conexión.",
    );
  }
  process.exitCode = 1;
}
