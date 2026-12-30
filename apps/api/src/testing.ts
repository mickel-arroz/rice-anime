import { randomBytes, randomUUID } from "node:crypto";
import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Client, createClient } from "@libsql/client";
import { type Sitio, sitiosConocidosHeader, sitiosConocidosValue } from "@rice-anime/shared";
import { inject } from "vitest";
import { createApp } from "./app.ts";
import type { GoogleClient } from "./auth.ts";
import { createDb } from "./db/db.ts";
import { seedSession } from "./db/seed.ts";

interface TestApiOptions {
  google?: GoogleClient;
  /** La base de la que parte, que no se toca. Sin más, una vacía y ya migrada. */
  from?: string;
  /** Otra lista de Sitios activos. Sin ella, la de verdad. */
  activos?: readonly Sitio[];
  /** Qué Sitios dice la app que conoce. Sin ello, los de ahora; con `null` no lo dice, como la 1.2.0. */
  conoce?: string | null;
}

/**
 * libsql 0.5.29 cierra dos veces cada conexión que se libera, también con `close()`, y en Windows eso
 * a veces tumba el proceso (#94). Aquí se quedan abiertas hasta que Vitest lo termina.
 */
const neverFreed: Client[] = [];

/** Una API con su propia base, solo para el test que la pide. */
export async function createTestApi({
  google,
  from = inject("migratedDb"),
  activos,
  conoce = sitiosConocidosValue,
}: TestApiOptions = {}) {
  // De archivo y no `:memory:`, que rechaza consultas simultáneas a una transacción.
  const file = join(inject("dbDir"), `${randomUUID()}.db`);
  await copyFile(from, file);
  const client = createClient({ url: pathToFileURL(file).href });
  neverFreed.push(client);
  // Estos datos no tienen que sobrevivir a un apagón, y en CI esperar al disco era casi todo el tiempo.
  await client.execute("pragma synchronous = off");
  await client.execute("pragma journal_mode = memory");
  let trips = 0;
  const counted = new Proxy(client, {
    get(target, name) {
      const value: unknown = Reflect.get(target, name, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        trips++;
        return Reflect.apply(value, target, args);
      };
    },
  });
  const db = createDb(counted);
  const errors: unknown[] = [];
  const authConfig = {
    baseUrl: "http://api.test",
    secret: randomBytes(32).toString("base64url"),
    google,
  };
  const deploy = (activos: readonly Sitio[] | undefined) =>
    createApp({ db, authConfig, logError: (...details) => errors.push(...details), activos });
  let app = deploy(activos);

  return {
    get app() {
      return app;
    },
    db,
    /** Lo que la API registró como error inesperado. */
    errors,
    /** Despliega la API otra vez con esos Sitios activos, sobre la misma base. */
    deploy(activos: readonly Sitio[]) {
      app = deploy(activos);
    },
    /** Todas las filas de cada tabla, para comprobar que algo no cambia ninguna. */
    async rows() {
      const { rows: tables } = await client.execute(
        "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
      );
      const all: Record<string, string[]> = {};
      for (const { name } of tables) {
        const { rows } = await client.execute(`select * from "${name}"`);
        all[String(name)] = rows.map((row) => JSON.stringify({ ...row })).sort();
      }
      return all;
    },
    /** Cuántas veces va a la base mientras dura `action`. En producción, cada una es una petición a Turso. */
    async tripsOf(action: () => Promise<unknown>) {
      const before = trips;
      await action();
      return trips - before;
    },
    /** Siembra una sesión, y su Usuario si no existe, como si hubiera entrado con Google. */
    seedSession: (options?: Parameters<typeof seedSession>[1]) => seedSession(db, options),
    /** Hace la petición con el token como `Bearer`. Sus cabeceras mandan sobre `conoce`. */
    requestAs(token: string, path: string, init?: RequestInit) {
      const headers = new Headers(init?.headers);
      headers.set("authorization", `Bearer ${token}`);
      if (conoce !== null && !headers.has(sitiosConocidosHeader))
        headers.set(sitiosConocidosHeader, conoce);
      return app.request(path, { ...init, headers });
    },
  };
}
