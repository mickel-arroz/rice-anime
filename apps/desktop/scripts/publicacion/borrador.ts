import { appendFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { packageVersion } from "../version.ts";
import { type Gh, gh, git, report } from "./actions.ts";
import { digest } from "./archivos.ts";

/** Lo que se usa de una Release, tal como la devuelve la API de GitHub. */
export interface Release {
  id: number;
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  body: string | null;
  assets: { name: string; size: number; state: string; digest: string | null }[];
}

interface DraftOptions {
  tag: string;
  /** El commit con el que se compiló. */
  commit: string;
  /** La carpeta con lo que se publica, y nada más. */
  dir: string;
  notesFile: string;
}

/** Los borradores solo salen si el token puede escribir. */
export async function listReleases(gh: Gh): Promise<Release[]> {
  const pages = await gh(
    "api",
    "--paginate",
    "--slurp",
    "repos/{owner}/{repo}/releases?per_page=100",
  );
  return JSON.parse(pages).flat();
}

export function assertUnpublished(releases: Release[], tag: string) {
  if (releases.some(({ tag_name, draft }) => tag_name === tag && !draft)) {
    throw new Error(
      `La ${tag} ya está publicada, y no se reemplaza. Publica otra con un tag nuevo.`,
    );
  }
}

const draftsOf = (releases: Release[], tag: string) =>
  releases.filter(({ tag_name, draft }) => tag_name === tag && draft);

async function deleteDrafts(gh: Gh, tag: string) {
  const releases = await listReleases(gh);
  assertUnpublished(releases, tag);
  const drafts = draftsOf(releases, tag);
  // Solo la Release: el tag se queda.
  for (const { id } of drafts) {
    await gh("api", "--method", "DELETE", `repos/{owner}/{repo}/releases/${id}`);
  }
  return drafts;
}

async function createCommand({ tag, dir, notesFile }: DraftOptions) {
  const files = (await readdir(dir)).map((name) => join(dir, name));
  return [
    ...["release", "create", tag, "--draft", "--verify-tag"],
    ...(tag.includes("-") ? ["--prerelease"] : []),
    ...["--title", `rice-anime ${tag.slice(1)}`, "--notes-file", notesFile],
    ...files,
  ];
}

/** Los borradores de una versión recién creada. GitHub puede tardar en listar el nuevo. */
async function newDrafts(gh: Gh, tag: string) {
  for (let attempt = 1; ; attempt++) {
    const drafts = draftsOf(await listReleases(gh), tag);
    if (drafts.length > 0 || attempt === 5) return drafts;
    await delay(2000);
  }
}

/** Lo que falta o no coincide entre el borrador y la carpeta. */
async function differences(gh: Gh, { tag, dir }: DraftOptions) {
  const drafts = await newDrafts(gh, tag);
  if (drafts.length !== 1) return [`hay ${drafts.length} borradores`];
  const assets = new Map(drafts[0]?.assets.map((asset) => [asset.name, asset]));
  const names = await readdir(dir);
  const wrong = [...assets.keys()].filter((name) => !names.includes(name));
  for (const name of names) {
    const asset = assets.get(name);
    const file = join(dir, name);
    const expected = `sha256:${await digest(file, "sha256", "hex")}`;
    const matches =
      asset?.state === "uploaded" &&
      asset.size === (await stat(file)).size &&
      // Si GitHub no la da, al menos coincide el tamaño.
      (asset.digest ?? expected) === expected;
    if (!matches) wrong.push(name);
  }
  return wrong;
}

/**
 * Crea el borrador del Release. Se puede repetir: reemplaza el borrador que haya de esa versión, y
 * se niega si ya está publicada. Si algo falla no deja uno a medias, que alguien podría publicar.
 */
export async function createDraft(gh: Gh, options: DraftOptions) {
  const { tag, commit } = options;
  const tagged = (
    await gh("api", `repos/{owner}/{repo}/commits/tags/${tag}`, "--jq", ".sha")
  ).trim();
  if (tagged !== commit) {
    throw new Error(`El tag ${tag} ahora apunta a ${tagged}, y esto se compiló con ${commit}`);
  }

  const replaced = await deleteDrafts(gh, tag);
  try {
    const url = (await gh(...(await createCommand(options)))).trim();
    const wrong = await differences(gh, options);
    if (wrong.length > 0) throw new Error(`El borrador no quedó bien: ${wrong.join(", ")}`);
    return { url, replacedNotes: replaced.map(({ body }) => body ?? "") };
  } catch (error) {
    await deleteDrafts(gh, tag).catch((problem) => {
      console.error(`Puede quedar un borrador a medias de la ${tag}. Bórralo a mano.`, problem);
    });
    throw error;
  }
}

if (import.meta.main) {
  await report(async () => {
    const [dir, notesFile, mode] = process.argv.slice(2);
    if (!dir || !notesFile) throw new Error("Uso: borrador.ts <carpeta> <notas> [--ensayo]");
    const tag = `v${packageVersion(process.env)}`;
    const options = { tag, commit: (await git("rev-parse", "HEAD")).trim(), dir, notesFile };

    if (mode === "--ensayo") {
      assertUnpublished(await listReleases(gh), tag);
      console.log(`Ensayo, no se crea nada: gh ${(await createCommand(options)).join(" ")}`);
      return;
    }

    const { url, replacedNotes } = await createDraft(gh, options);
    const summary = [
      `Borrador de la ${tag}: ${url}`,
      "Revísalo y publícalo a mano.",
      ...replacedNotes
        .filter(Boolean)
        .map((body) => `Reemplaza un borrador anterior, que tenía estas notas:\n\n${body}`),
    ].join("\n\n");
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  });
}
