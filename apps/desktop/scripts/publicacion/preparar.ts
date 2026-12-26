import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { packageVersion } from "../version.ts";
import { gh, git, report, required } from "./actions.ts";
import { checkArtifacts, installers, isSigned, writeChecksums } from "./archivos.ts";
import { listReleases } from "./borrador.ts";
import { previousVersion, releaseNotes } from "./notas.ts";

/**
 * Deja listo lo que se publica: comprueba los archivos, sin cambiar ninguno, y escribe sus checksums
 * y las notas. No necesita permiso para escribir en GitHub, y CI lo ejecuta en cada PR.
 */
await report(async () => {
  const [dir, notesFile] = process.argv.slice(2);
  if (!dir || !notesFile) throw new Error("Uso: preparar.ts <carpeta> <notas>");
  const version = packageVersion(process.env);

  await checkArtifacts(dir, version);
  await writeChecksums(dir);

  const previous = previousVersion(
    version,
    await listReleases(gh),
    (await git("tag", "--merged", "HEAD")).split("\n"),
  );
  const log = previous ? await git("log", "--no-merges", "--format=%s", `${previous}..HEAD`) : "";
  const notes = releaseNotes({
    version,
    repository: required(process.env, "GITHUB_REPOSITORY"),
    previous,
    commits: log.split("\n").filter(Boolean),
    signed: await isSigned(join(dir, installers(version).windows)),
  });
  await writeFile(notesFile, notes);
  console.log(`Listo para publicar la ${version}. Versión anterior: ${previous ?? "ninguna"}`);
});
