import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    /** Carpeta temporal para las bases de esta corrida. */
    dbDir: string;
  }
}

export default function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), "rice-anime-tests-"));
  project.provide("dbDir", dir);
  return () => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // En Windows, libSQL puede tener los archivos tomados un rato más; no es un fallo del test.
    }
  };
}
