import { expect, test } from "vitest";
import { createTraySupport } from "./tray-support.ts";

/** Un escritorio de Linux en el que solo están esos programas, con lo que responde cada uno. */
const linux = (answers: Record<string, string | Error>) => {
  const asked: string[] = [];
  const isSupported = createTraySupport("linux", async (program) => {
    asked.push(program);
    const answer = answers[program];
    if (answer === undefined) throw Object.assign(new Error("No está"), { code: "ENOENT" });
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { isSupported, asked };
};

test("Windows y macOS siempre tienen dónde poner el icono", async () => {
  for (const platform of ["win32", "darwin"] as const) {
    const isSupported = createTraySupport(platform, async () => {
      throw new Error("No hay nada que preguntar");
    });
    expect(await isSupported()).toBe(true);
  }
});

test("en Linux lo dice quien muestra los iconos", async () => {
  expect(await linux({ gdbus: "(<true>,)\n" }).isSupported()).toBe(true);
  expect(await linux({ gdbus: "(<false>,)\n" }).isSupported()).toBe(false);
});

test("si el escritorio no conoce los iconos de bandeja, no los hay", async () => {
  const error = Object.assign(new Error("ServiceUnknown"), { code: 1 });
  const { isSupported, asked } = linux({ gdbus: error, "dbus-send": "boolean true" });

  expect(await isSupported()).toBe(false);
  expect(asked).toEqual(["gdbus"]);
});

test("sin gdbus pregunta con dbus-send y, sin ninguno, cuenta con que no los hay", async () => {
  const answer = "method return time=1\n   variant       boolean true\n";
  expect(await linux({ "dbus-send": answer }).isSupported()).toBe(true);
  expect(await linux({}).isSupported()).toBe(false);
});
