import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { assertUnpublished, createDraft, type Release } from "./borrador.ts";

const commit = "a".repeat(40);
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "rice-anime-borrador-"));
  await writeFile(join(dir, "app.exe"), "instalador");
  await writeFile(join(dir, "SHA256SUMS"), "sumas");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const release = (changes: Partial<Release> = {}): Release => ({
  id: 1,
  tag_name: "v1.2.0",
  draft: false,
  prerelease: false,
  body: "",
  assets: [],
  ...changes,
});

/** El `gh` de un repo con esas Releases. Solo entiende lo que se le pide aquí. */
function fakeGitHub(
  releases: Release[],
  { tagCommit = commit, failUpload = false, corrupt = false } = {},
) {
  const calls: string[][] = [];
  const gh = async (...args: string[]) => {
    calls.push(args);
    const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
    if (args.includes("DELETE")) {
      const id = Number(basename(path));
      releases.splice(
        releases.findIndex((one) => one.id === id),
        1,
      );
      return "";
    }
    if (path.includes("/commits/tags/")) return `${tagCommit}\n`;
    if (path.includes("/releases?")) return JSON.stringify([releases]);
    if (args[0] === "release" && args[1] === "create") {
      const files = args.filter((arg) => arg.startsWith(dir) && !arg.endsWith("notas.md"));
      const assets = await Promise.all(
        files.slice(0, failUpload ? 1 : undefined).map(async (file) => {
          const bytes = corrupt ? Buffer.from("otra cosa") : await readFile(file);
          return {
            name: basename(file),
            size: bytes.length,
            state: "uploaded",
            digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
          };
        }),
      );
      releases.push(
        release({
          id: 99,
          tag_name: args[2] ?? "",
          draft: args.includes("--draft"),
          prerelease: args.includes("--prerelease"),
          assets,
        }),
      );
      if (failUpload) throw new Error("se cortó la subida");
      return "https://github.com/x/y/releases/tag/untagged-1\n";
    }
    throw new Error(`gh ${args.join(" ")}`);
  };
  return { gh, calls, releases };
}

const options = (tag = "v1.2.0") => ({
  tag,
  commit,
  dir,
  notesFile: join(dir, "../notas.md"),
  keepNotes: async () => {},
});

test("crea un borrador con todos los archivos", async () => {
  const github = fakeGitHub([]);

  const url = await createDraft(github.gh, options());

  expect(url).toBe("https://github.com/x/y/releases/tag/untagged-1");
  expect(github.releases).toMatchObject([{ tag_name: "v1.2.0", draft: true, prerelease: false }]);
  expect(github.releases[0]?.assets.map(({ name }) => name).toSorted()).toEqual([
    "SHA256SUMS",
    "app.exe",
  ]);
});

test("una versión de prueba sale marcada como tal", async () => {
  const github = fakeGitHub([]);
  await createDraft(github.gh, options("v0.0.1-test"));
  expect(github.releases).toMatchObject([{ draft: true, prerelease: true }]);
});

test("no toca una versión ya publicada", async () => {
  const published = release();
  const github = fakeGitHub([published]);

  await expect(createDraft(github.gh, options())).rejects.toThrow("ya está publicada");

  expect(github.releases).toEqual([published]);
  expect(github.calls.flat()).not.toContain("DELETE");
});

test("aunque además haya un borrador de esa versión", async () => {
  const github = fakeGitHub([release({ id: 2, draft: true }), release()]);
  await expect(createDraft(github.gh, options())).rejects.toThrow("ya está publicada");
  expect(github.releases).toHaveLength(2);
});

test("al repetirla reemplaza su borrador, y solo ese, y antes guarda las notas que tenía", async () => {
  const other = release({ id: 3, tag_name: "v1.1.0", draft: true });
  const github = fakeGitHub([other, release({ id: 2, draft: true, body: "Notas a mano" })]);

  const kept: string[] = [];

  await createDraft(github.gh, {
    ...options(),
    keepNotes: async (notes) => {
      expect(github.releases.map(({ id }) => id)).toEqual([3, 2]);
      kept.push(...notes);
    },
  });

  expect(kept).toEqual(["Notas a mano"]);
  expect(github.releases.map(({ id }) => id)).toEqual([3, 99]);
});

test("si no se pueden guardar las notas, no borra el borrador que las tiene", async () => {
  const github = fakeGitHub([release({ id: 2, draft: true, body: "Notas a mano" })]);
  const keepNotes = () => Promise.reject(new Error("disco lleno"));

  await expect(createDraft(github.gh, { ...options(), keepNotes })).rejects.toThrow("disco lleno");

  expect(github.releases.map(({ id }) => id)).toEqual([2]);
});

test("si la subida se corta, no deja un borrador a medias", async () => {
  const github = fakeGitHub([], { failUpload: true });
  await expect(createDraft(github.gh, options())).rejects.toThrow("se cortó la subida");
  expect(github.releases).toEqual([]);
});

test("si lo subido no es lo que se comprobó, no deja el borrador", async () => {
  const github = fakeGitHub([], { corrupt: true });
  await expect(createDraft(github.gh, options())).rejects.toThrow("app.exe");
  expect(github.releases).toEqual([]);
});

test("si el tag se movió a otro commit, no publica lo compilado con el anterior", async () => {
  const github = fakeGitHub([release({ draft: true })], { tagCommit: "b".repeat(40) });
  await expect(createDraft(github.gh, options())).rejects.toThrow("v1.2.0");
  expect(github.releases).toHaveLength(1);
});

test("la comprobación previa solo se queja de una versión publicada", () => {
  expect(() => assertUnpublished([release()], "v1.2.0")).toThrow("ya está publicada");
  expect(() => assertUnpublished([release({ draft: true })], "v1.2.0")).not.toThrow();
  expect(() => assertUnpublished([release()], "v1.2.1")).not.toThrow();
});
