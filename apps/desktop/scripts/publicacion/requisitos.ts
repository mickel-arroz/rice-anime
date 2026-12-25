import { appendFile } from "node:fs/promises";
import { publicApiUrl } from "@rice-anime/shared";
import { packageVersion } from "../version.ts";
import { gh, report, required } from "./actions.ts";
import { assertUnpublished, listReleases } from "./borrador.ts";

/** Dominios que nunca son una API pública: reservados (RFC 2606 y 6761), de una red local o una IP. */
const notPublic =
  /(^|\.)(invalid|localhost|test|example|example\.(com|net|org)|local|internal|\d+)$/;

/**
 * Lo que hace falta para publicar. Una app instalada no puede cambiar de API: con una URL
 * equivocada no serviría, y nadie podría arreglarla sin reinstalarla.
 */
export function releaseRequirements(env: NodeJS.ProcessEnv) {
  if (env.GITHUB_REF_TYPE !== "tag") throw new Error("Solo se publica desde un tag como v1.2.0");
  const version = packageVersion(env);

  const { MAIN_VITE_API_URL: value } = env;
  const howTo = "gh variable set MAIN_VITE_API_URL --body https://rice-anime-api.….workers.dev";
  if (!value) throw new Error(`Falta la URL de la API de producción. Créala con: ${howTo}`);
  const url = publicApiUrl.safeParse(value);
  if (!url.success) throw new Error(`MAIN_VITE_API_URL: ${url.error.issues[0]?.message}`);
  if (notPublic.test(new URL(url.data).hostname)) {
    throw new Error(`MAIN_VITE_API_URL es ${url.data}, que no es una API pública. Usa: ${howTo}`);
  }
  return { version, apiUrl: url.data };
}

if (import.meta.main) {
  await report(async () => {
    const { version, apiUrl } = releaseRequirements(process.env);
    assertUnpublished(await listReleases(gh), `v${version}`);
    await appendFile(required(process.env, "GITHUB_OUTPUT"), `api-url=${apiUrl}\n`);
    console.log(`Se puede publicar la ${version}, que usará ${apiUrl}`);
  });
}
