import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { openFileDb } from "./db/file-db.ts";

declare module "vitest" {
  interface ProvidedContext {
    /** Carpeta temporal para las bases de esta corrida. */
    dbDir: string;
    /** Una base vacía y ya migrada, para copiarla. */
    migratedDb: string;
  }
}

export default async function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), "rice-anime-tests-"));
  project.provide("dbDir", dir);
  const migratedDb = join(dir, "migrada.db");
  (await openFileDb(migratedDb)).$client.close();
  project.provide("migratedDb", migratedDb);
  return () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // En Windows, libSQL puede tener los archivos tomados un rato más; no es un fallo del test.
    }
  };
}
