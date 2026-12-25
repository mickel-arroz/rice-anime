import { expect, test } from "vitest";
import { previousVersion, releaseNotes } from "./notas.ts";

const release = {
  version: "1.2.0",
  repository: "mickel-arroz/rice-anime",
  previous: "v1.1.0",
  commits: [] as string[],
  signed: true,
};

test("dice qué archivo bajar en cada sistema, con su enlace", () => {
  const notes = releaseNotes(release);
  const base = "https://github.com/mickel-arroz/rice-anime/releases/download/v1.2.0";
  for (const [system, file] of [
    ["Windows", "rice-anime-1.2.0-win-x64.exe"],
    ["macOS", "rice-anime-1.2.0-mac-universal.dmg"],
    ["Debian", "rice-anime-1.2.0-linux-amd64.deb"],
    ["Linux", "rice-anime-1.2.0-linux-x86_64.AppImage"],
  ] as const) {
    const row = notes.split("\n").find((line) => line.includes(`${base}/${file}`));
    expect(row, file).toContain(system);
  }
});

test("cuenta lo que cambia para el Usuario, y nada más", () => {
  const notes = releaseNotes({
    ...release,
    commits: [
      "feat(desktop): la app se actualiza sola (#32)",
      "fix: el foco no se pierde",
      "fix(api): una petición atrasada ya no cierra la sesión",
      "refactor(desktop): un solo diálogo",
      "docs: la guía de la firma",
    ],
  });

  expect(notes).toContain("### Novedades\n\n- La app se actualiza sola (#32)\n");
  expect(notes).toContain("### Arreglos\n\n- El foco no se pierde\n");
  for (const hidden of ["petición atrasada", "un solo diálogo", "la guía de la firma"]) {
    expect(notes).not.toContain(hidden);
  }
});

test("un commit no avisa a nadie de GitHub ni mete HTML en la página", () => {
  const notes = releaseNotes({ ...release, commits: ["fix: usa @types/node y <img src=x>"] });
  expect(notes).not.toMatch(/@types/);
  expect(notes).not.toContain("<img");
});

test("sin cambios a la vista, lo dice", () => {
  expect(releaseNotes({ ...release, commits: ["docs: README"] })).toContain("Mejoras internas");
});

test("la primera versión se presenta, sin la lista de todo lo hecho hasta ahora", () => {
  const notes = releaseNotes({ ...release, previous: undefined, commits: ["feat: el login"] });
  expect(notes).toContain("Primera versión de rice-anime: sigue tus Animes de AnimeAV1 y jkanime");
  expect(notes).not.toContain("El login");
});

test("avisa de una versión de prueba, y de una sin firmar", () => {
  expect(releaseNotes(release)).not.toMatch(/de prueba|sin firma/);
  expect(releaseNotes({ ...release, version: "1.2.0-beta.1" })).toContain("de prueba");
  expect(releaseNotes({ ...release, signed: false })).toContain("sin firma");
});

test("explica las advertencias, cómo verificar la descarga y de quién es ffmpeg", () => {
  const notes = releaseNotes(release);
  for (const text of ["SmartScreen", "Abrir igualmente", "SHA256SUMS"]) {
    expect(notes).toContain(text);
  }
  // El código fuente de cada compilación que se redistribuye.
  expect(notes).toContain("https://github.com/FFmpeg/FFmpeg/tree/b19b76de55");
  expect(notes).toContain("https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz");
  expect(notes).toContain("https://github.com/yt-dlp/yt-dlp/tree/2026.12.12");
  // Solo las que van en algún instalador.
  expect(notes).not.toMatch(/winarm64|linuxarm64|aarch64/);
});

const published = (tag_name: string, draft = false) => ({
  tag_name,
  draft,
  prerelease: tag_name.includes("-"),
});
const releases = [
  published("v1.3.0"),
  published("v1.2.0", true),
  published("v1.2.0-beta.1"),
  published("v1.1.0"),
  published("v1.0.0"),
];
/** Los tags de los que sale el commit que se publica. La v1.3.0 es de otra rama. */
const merged = ["v1.0.0", "v1.1.0", "v1.2.0", "v1.2.0-beta.1"];

test.each([
  ["1.2.0", "v1.1.0"],
  ["1.2.0-beta.2", "v1.2.0-beta.1"],
])("la anterior a la %s es %s, la última que alguien pudo instalar", (version, previous) => {
  expect(previousVersion(version, releases, merged)).toBe(previous);
});

test("una versión de prueba publicada no quita que la primera normal sea la primera", () => {
  expect(previousVersion("1.0.0", [published("v0.0.1-test")], ["v0.0.1-test"])).toBeUndefined();
});
