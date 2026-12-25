const number = "(?:0|[1-9]\\d*)";
const prerelease = `(?:${number}|\\d*[a-zA-Z-][\\da-zA-Z-]*)`;
/** `v` y una versión semver, sin metadatos de compilación. */
const versionTag = new RegExp(
  `^v(${number}\\.${number}\\.${number}(?:-${prerelease}(?:\\.${prerelease})*)?)$`,
);

/**
 * La versión de la app que se empaqueta. Sale del tag de Git, y no de ningún archivo; sin tag es una
 * de desarrollo, menor que cualquiera publicada.
 */
export function packageVersion(env: NodeJS.ProcessEnv): string {
  const { GITHUB_REF_TYPE, GITHUB_REF_NAME = "", GITHUB_RUN_NUMBER } = env;
  if (GITHUB_REF_TYPE !== "tag") {
    return GITHUB_RUN_NUMBER ? `0.0.0-dev.${GITHUB_RUN_NUMBER}` : "0.0.0-dev";
  }
  const version = versionTag.exec(GITHUB_REF_NAME)?.[1];
  if (!version) throw new Error(`El tag ${GITHUB_REF_NAME} no es una versión como v1.2.0`);
  return version;
}
