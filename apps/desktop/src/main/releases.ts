import { z } from "zod";
import { repo } from "./app-id.ts";

/** La única página que la app abre para bajar una versión. No sale de ninguna respuesta. */
export const releasePage = `https://github.com/${repo.owner}/${repo.name}/releases/latest`;

/** Sin los borradores ni las versiones de prueba. */
const latestUrl = `https://api.github.com/repos/${repo.owner}/${repo.name}/releases/latest`;

const timeoutMs = 30_000;
const latestSchema = z.object({ tag_name: z.string() });

interface ReleasesFeedOptions {
  /** La de esta copia. */
  version: string;
  fetch(url: string, init: RequestInit): Promise<Response>;
}

/**
 * Pregunta a GitHub por la última versión publicada. Devuelve la nueva, o `null` si no la hay; si no se
 * pudo saber, falla. Lo usan las copias que no se actualizan solas.
 */
export const createReleasesFeed =
  ({ version, fetch }: ReleasesFeedOptions) =>
  async (): Promise<string | null> => {
    const response = await fetch(latestUrl, {
      headers: { accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Todavía no se ha publicado ninguna.
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub respondió ${response.status}`);
    const latest = latestSchema.parse(await response.json()).tag_name.replace(/^v/, "");
    return isNewer(latest, version) ? latest : null;
  };

/** Si una versión publicada es posterior a la instalada, que puede ser de prueba (`1.4.0-beta.1`). */
function isNewer(published: string, installed: string) {
  const [ours, theirs] = [numbersOf(installed), numbersOf(published)];
  const different = theirs.findIndex((number, index) => number !== ours[index]);
  if (different === -1) return installed.includes("-");
  return (theirs[different] ?? 0) > (ours[different] ?? 0);
}

function numbersOf(version: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-|$)/.exec(version);
  if (!match) throw new Error(`${version} no es una versión`);
  return match.slice(1).map(Number);
}
