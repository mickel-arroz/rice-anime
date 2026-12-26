import versions from "../herramientas.json" with { type: "json" };
import { programNotices } from "../prepare-licencias.ts";
import { checksumsFile, installers } from "./archivos.ts";
import type { Release } from "./borrador.ts";

/** Los programas que van en algún instalador. */
const redistributed = [
  versions["win32-x64"],
  versions["darwin-arm64"],
  versions["darwin-x64"],
  versions["linux-x64"],
];

interface ReleaseInfo {
  version: string;
  /** `dueño/repo`. */
  repository: string;
  /** El tag de la última versión publicada, si hay alguna. */
  previous: string | undefined;
  /** La primera línea de cada commit desde esa versión. */
  commits: string[];
  /** Si el instalador de Windows lleva firma. */
  signed: boolean;
}

/**
 * El tag de la última versión publicada de la que sale este commit. Las que se quedaron en borrador
 * no cuentan, y las de prueba solo cuentan para otra de prueba.
 */
export function previousVersion(
  version: string,
  /** De la más nueva a la más vieja, como las devuelve GitHub. */
  releases: Pick<Release, "tag_name" | "draft" | "prerelease">[],
  mergedTags: string[],
) {
  return releases.find(
    ({ tag_name, draft, prerelease }) =>
      !draft && (!prerelease || version.includes("-")) && mergedTags.includes(tag_name),
  )?.tag_name;
}

/** Los cambios de un tipo de commit. Los de la API no son de la app: se despliega aparte. */
function changes(type: "feat" | "fix", commits: string[]) {
  const pattern = new RegExp(`^${type}(?:\\((?!api\\))[^)]+\\))?!?: (.)(.*)$`);
  return commits.flatMap((commit) => {
    const [, first, rest] = pattern.exec(commit) ?? [];
    if (first === undefined) return [];
    // Sin el espacio de ancho cero, `@types/node` avisaría a un usuario de GitHub.
    const text = `${first.toUpperCase()}${rest}`.replaceAll("<", "&lt;").replaceAll("@", "@\u200b");
    return [`- ${text}`];
  });
}

function whatsNew({ previous, commits }: ReleaseInfo) {
  if (!previous) {
    return `Primera versión de rice-anime: sigue tus Animes de AnimeAV1 y jkanime y descarga sus Episodios nuevos.

- **Baja sola lo que sigues**, en 1080p cuando lo hay, y retoma lo que se cortó.
- **Enseña los Animes recién añadidos**, y avisa de ellos.
- **La misma lista en todas tus computadoras**, con la misma cuenta de Google.`;
  }
  const sections = [
    ["Novedades", changes("feat", commits)],
    ["Arreglos", changes("fix", commits)],
  ] as const;
  const text = sections
    .filter(([, list]) => list.length > 0)
    .map(([title, list]) => `### ${title}\n\n${list.join("\n")}`)
    .join("\n\n");
  return text || "Mejoras internas, sin cambios a la vista.";
}

/** La página del Release. El dueño del repo la revisa, y puede cambiarla, antes de publicarla. */
export function releaseNotes(release: ReleaseInfo) {
  const { version, repository, signed } = release;
  const tag = `v${version}`;
  const { windows, mac, deb, appImage } = installers(version);
  const link = (file: string) =>
    `[\`${file}\`](https://github.com/${repository}/releases/download/${tag}/${file})`;
  const guide = `https://github.com/${repository}/blob/${tag}/docs/instalar.md`;

  const intro = version.includes("-")
    ? "> **Es una versión de prueba.** Puede fallar más que una normal.\n\n"
    : "";
  return `${intro}## Qué hay de nuevo

${whatsNew(release)}

## Qué archivo bajar

| Sistema | Archivo |
| --- | --- |
| Windows 10 y 11 (x64) | ${link(windows)} |
| macOS, Intel y Apple Silicon | ${link(mac)} |
| Debian y Ubuntu (x64) | ${link(deb)} |
| Otros Linux (x64) | ${link(appImage)} |

\`${checksumsFile}\` sirve para comprobar la descarga. Los demás archivos los usa la app para actualizarse.

## La primera vez que la abras

- **Windows:** SmartScreen puede mostrar "Windows protegió su PC". Pulsa **Más información** y después **Ejecutar de todas formas**.${signed ? "" : " Esta versión va sin firma."}
- **macOS:** al abrirla sale un aviso, porque la app no está notarizada por Apple. Ciérralo y ve a **Ajustes del Sistema → Privacidad y seguridad → Abrir igualmente**.
- **Linux, AppImage:** dale permiso de ejecución con \`chmod +x\`.

La [guía de instalación](${guide}) lo explica paso a paso, y también cómo comprobar la descarga con [\`${checksumsFile}\`](https://github.com/${repository}/releases/download/${tag}/${checksumsFile}).

## Programas incluidos

La app incluye [FFmpeg](https://ffmpeg.org) y [yt-dlp](https://github.com/yt-dlp/yt-dlp), sin modificar y como programas aparte (en macOS, las dos arquitecturas de ffmpeg van unidas en un archivo). Los textos de sus licencias van dentro de la app, en la carpeta \`licencias\`.

<details>
<summary>Versiones exactas, licencias y código fuente</summary>

\`\`\`text
${programNotices(redistributed).join("\n\n")}
\`\`\`

</details>
`;
}
