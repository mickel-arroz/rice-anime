import { expect, test } from "vitest";
import { packageVersion } from "./version.ts";

const tag = (name: string) => ({ GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: name });

test.each([
  ["v1.2.0", "1.2.0"],
  ["v0.0.1-test", "0.0.1-test"],
  ["v2.0.0-beta.3", "2.0.0-beta.3"],
])("con el tag %s la versión es %s", (name, version) => {
  expect(packageVersion(tag(name))).toBe(version);
});

test.each(["1.2.0", "v1.2", "v01.2.0", "v1.2.0 ", "version", "v1.2.0-", "v1.2.0-01"])(
  "falla con el tag %j, que no es una versión",
  (name) => {
    expect(() => packageVersion(tag(name))).toThrow("v1.2.0");
  },
);

test("en un PR es una versión de desarrollo con el número de la ejecución", () => {
  const env = {
    GITHUB_REF_TYPE: "branch",
    GITHUB_REF_NAME: "28/merge",
    GITHUB_RUN_NUMBER: "57",
  };
  expect(packageVersion(env)).toBe("0.0.0-dev.57");
});

test("fuera de CI es una versión de desarrollo", () => {
  expect(packageVersion({})).toBe("0.0.0-dev");
});
