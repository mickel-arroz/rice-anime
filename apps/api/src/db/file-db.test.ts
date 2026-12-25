import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, inject, test } from "vitest";
import { openFileDb } from "./file-db.ts";
import { seedSession } from "./seed.ts";

/** Otro proceso que escribe durante medio segundo, como la API mientras se siembra una sesión. */
const writing = `
  import { createClient } from "@libsql/client";
  const client = createClient({ url: process.argv[1] });
  const transaction = await client.transaction("write");
  console.log("escribiendo");
  setTimeout(() => transaction.rollback(), 500);
`;

test("si otro proceso está escribiendo en la base, espera su turno", async () => {
  const path = join(inject("dbDir"), "ocupada.db");
  const db = await openFileDb(path);
  const args = ["--input-type=module", "-e", writing, pathToFileURL(path).href];
  const other = spawn(process.execPath, args, { cwd: import.meta.dirname });
  const ended = once(other, "exit");
  await once(other.stdout, "data");

  await expect(seedSession(db)).resolves.toMatchObject({ token: expect.any(String) });

  await ended;
  db.$client.close();
});
