import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createAutostart, type LoginItems } from "./autostart.ts";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "rice-anime-inicio-"));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(home, { recursive: true, force: true });
});

type Options = Partial<Parameters<typeof createAutostart>[0]>;

/** Los ajustes de inicio de Windows: una lista de programas, que el Usuario también puede apagar. */
function windowsItems() {
  const entries = new Map<string, { path: string; args: string[]; enabled: boolean }>();
  const loginItems = {
    getLoginItemSettings: ({ path }: { path?: string } = {}) => ({
      openAtLogin: false,
      launchItems: [...entries]
        .filter(([, item]) => item.path === path)
        .map(([name, item]) => ({ name, scope: "user", ...item })),
    }),
    setLoginItemSettings: ({
      name = "",
      openAtLogin,
      path = "",
      args = [],
      enabled = true,
    }: Electron.Settings) => {
      if (openAtLogin) entries.set(name, { path, args, enabled });
      else entries.delete(name);
    },
  } as unknown as LoginItems;
  return { entries, loginItems };
}

const windowsApp = (loginItems: LoginItems, options: Options = {}) =>
  createAutostart({
    platform: "win32",
    isPackaged: true,
    execPath: "C:\\Archivos de programa\\rice-anime\\rice-anime.exe",
    appPath: "C:\\Archivos de programa\\rice-anime\\resources\\app.asar",
    argv: ["rice-anime.exe"],
    env: {},
    home,
    file: join(home, "inicio.json"),
    loginItems,
    ...options,
  });

test("en Windows viene apagado; encendido arranca oculta, y apagado deja de arrancar", async () => {
  const { entries, loginItems } = windowsItems();
  const autostart = windowsApp(loginItems);
  expect(await autostart.isEnabled()).toBe(false);

  expect(await autostart.setEnabled(true)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(true);
  expect([...entries.values()]).toEqual([
    {
      path: "C:\\Archivos de programa\\rice-anime\\rice-anime.exe",
      args: ["--hidden"],
      enabled: true,
    },
  ]);

  expect(await autostart.setEnabled(false)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(false);
  expect(entries.size).toBe(0);
});

test("en Windows sin instalar arranca Electron con la carpeta de la app, aparte de la instalada", async () => {
  const { entries, loginItems } = windowsItems();
  await windowsApp(loginItems).setEnabled(true);
  const development = windowsApp(loginItems, {
    isPackaged: false,
    execPath: "C:\\repo\\electron.exe",
    appPath: "C:\\mis repos\\desktop",
  });
  expect(await development.isEnabled()).toBe(false);

  await development.setEnabled(true);

  expect([...entries.values()].map(({ path, args }) => [path, ...args])).toEqual([
    ["C:\\Archivos de programa\\rice-anime\\rice-anime.exe", "--hidden"],
    ["C:\\repo\\electron.exe", "C:\\mis repos\\desktop", "--hidden"],
  ]);
});

test("en Windows nota que se desactivó en el Administrador de tareas, y puede volver a activarlo", async () => {
  const { entries, loginItems } = windowsItems();
  const autostart = windowsApp(loginItems);
  await autostart.setEnabled(true);
  for (const item of entries.values()) item.enabled = false;
  expect(await autostart.isEnabled()).toBe(false);

  expect(await autostart.setEnabled(true)).toBe("saved");

  expect(await autostart.isEnabled()).toBe(true);
});

test("en Windows, si cambió la carpeta de la app, al abrirla se corrige", async () => {
  const { entries, loginItems } = windowsItems();
  await windowsApp(loginItems).setEnabled(true);
  const moved = windowsApp(loginItems, { execPath: "D:\\rice-anime\\rice-anime.exe" });
  // Todavía arranca la de antes, y se dice.
  expect(await moved.isEnabled()).toBe(true);

  await moved.repair();

  expect(await moved.isEnabled()).toBe(true);
  expect([...entries]).toEqual([
    ["rice-anime", { path: "D:\\rice-anime\\rice-anime.exe", args: ["--hidden"], enabled: true }],
  ]);
  // Y otra vez, aunque el interruptor no se haya vuelto a tocar.
  await windowsApp(loginItems, { execPath: "E:\\rice-anime.exe" }).repair();
  expect(entries.get("rice-anime")?.path).toBe("E:\\rice-anime.exe");
});

test("en Windows, abrir otra copia no enciende lo que está apagado, ni toca la instalada desde desarrollo", async () => {
  const { entries, loginItems } = windowsItems();
  const other = { execPath: "D:\\rice-anime.exe" };
  await windowsApp(loginItems, other).repair();
  expect(entries.size).toBe(0);

  await windowsApp(loginItems).setEnabled(true);
  const before = structuredClone(entries);
  const development = windowsApp(loginItems, { isPackaged: false, execPath: "C:\\electron.exe" });
  await development.repair();
  expect(await development.isEnabled()).toBe(false);
  expect(entries).toEqual(before);

  // Lo que se desactivó en el Administrador de tareas sigue desactivado.
  for (const item of entries.values()) item.enabled = false;
  await windowsApp(loginItems, other).repair();
  expect(await windowsApp(loginItems, other).isEnabled()).toBe(false);
  expect([...entries.values()]).toMatchObject([{ enabled: false }]);
});

test("si Windows no hace el cambio, lo dice", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { loginItems } = windowsItems();
  const ignored = windowsApp({ ...loginItems, setLoginItemSettings: () => {} });
  expect(await ignored.setEnabled(true)).toBe("failed");

  const broken = windowsApp({
    ...loginItems,
    setLoginItemSettings: () => {
      throw new Error("Fallo inesperado");
    },
  });
  expect(await broken.setEnabled(true)).toBe("failed");
});

/** macOS solo registra la app entera, sin argumentos, y puede esperar el permiso del Usuario. */
function macItems({ needsApproval = false, wasOpenedAtLogin = false } = {}) {
  const mac = { status: "not-registered", calls: 0 };
  const loginItems = {
    getLoginItemSettings: () => ({
      status: mac.status,
      openAtLogin: mac.status === "enabled",
      wasOpenedAtLogin,
    }),
    setLoginItemSettings: ({ openAtLogin }: Electron.Settings) => {
      mac.calls++;
      const registered = needsApproval ? "requires-approval" : "enabled";
      mac.status = openAtLogin ? registered : "not-registered";
    },
  } as unknown as LoginItems;
  return { mac, loginItems };
}

const macApp = (loginItems: LoginItems, options: Options = {}) =>
  windowsApp(loginItems, {
    platform: "darwin",
    execPath: "/Applications/rice-anime.app/Contents/MacOS/rice-anime",
    argv: ["rice-anime"],
    ...options,
  });

test("en macOS se enciende, se apaga y refleja lo que dicen los ajustes del sistema", async () => {
  const { mac, loginItems } = macItems();
  const autostart = macApp(loginItems);
  expect(await autostart.isEnabled()).toBe(false);

  expect(await autostart.setEnabled(true)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(true);
  mac.status = "requires-approval";
  expect(await autostart.isEnabled()).toBe(false);
  mac.status = "enabled";

  expect(await autostart.setEnabled(false)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(false);
});

test("si macOS espera el permiso del Usuario, lo dice", async () => {
  const autostart = macApp(macItems({ needsApproval: true }).loginItems);

  expect(await autostart.setEnabled(true)).toBe("needs-approval");
  expect(await autostart.isEnabled()).toBe(false);
});

test("en macOS sin instalar no se registra: arrancaría Electron sin la app", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { mac, loginItems } = macItems();

  expect(await macApp(loginItems, { isPackaged: false }).setEnabled(true)).toBe("failed");
  expect(mac.calls).toBe(0);
});

test("sabe si la arrancó el sistema: por el argumento o, en macOS, porque él lo dice", () => {
  const { loginItems } = windowsItems();
  expect(windowsApp(loginItems).isHiddenStart()).toBe(false);
  const argv = ["electron.exe", "C:\\app", "--otro", "--hidden"];
  expect(windowsApp(loginItems, { argv }).isHiddenStart()).toBe(true);
  expect(linuxApp({ argv }).isHiddenStart()).toBe(true);

  expect(macApp(macItems().loginItems).isHiddenStart()).toBe(false);
  expect(macApp(macItems({ wasOpenedAtLogin: true }).loginItems).isHiddenStart()).toBe(true);
});

/** En Linux Electron no ofrece nada: usarlo sería un error. */
const noLoginItems = {
  getLoginItemSettings: () => {
    throw new Error("No existe en Linux");
  },
  setLoginItemSettings: () => {
    throw new Error("No existe en Linux");
  },
} as LoginItems;

const linuxApp = (options: Options = {}) =>
  windowsApp(noLoginItems, {
    platform: "linux",
    execPath: "/opt/rice-anime/rice-anime",
    appPath: "/opt/rice-anime/resources/app.asar",
    argv: ["rice-anime"],
    ...options,
  });

const desktopFile = () => join(home, ".config", "autostart", "rice-anime.desktop");
const execLine = async (file = desktopFile()) =>
  (await readFile(file, "utf8")).split("\n").find((line) => line.startsWith("Exec="));

test("en Linux crea el .desktop al encenderlo y lo borra al apagarlo", async () => {
  const autostart = linuxApp();
  expect(await autostart.isEnabled()).toBe(false);
  expect(await autostart.setEnabled(false)).toBe("saved");

  expect(await autostart.setEnabled(true)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(true);
  expect(await readFile(desktopFile(), "utf8")).toMatch(
    /^\[Desktop Entry\]\nType=Application\n(.+\n)*Name=rice-anime\n/,
  );
  expect(await execLine()).toBe('Exec="/opt/rice-anime/rice-anime" "--hidden"');
  // Desinstalada, el escritorio la ignora en vez de fallar.
  expect(await readFile(desktopFile(), "utf8")).toContain("\nTryExec=/opt/rice-anime/rice-anime\n");

  expect(await autostart.setEnabled(false)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(false);
  expect(await readdir(join(home, ".config", "autostart"))).toEqual([]);
});

test("en Linux respeta XDG_CONFIG_HOME, salvo que no sea una ruta absoluta", async () => {
  const config = join(home, "otra");
  await linuxApp({ env: { XDG_CONFIG_HOME: config } }).setEnabled(true);
  expect(await readdir(join(config, "autostart"))).toEqual(["rice-anime.desktop"]);

  await linuxApp({ env: { XDG_CONFIG_HOME: "relativa" } }).setEnabled(true);
  expect(await execLine()).toBeDefined();
});

test("en Linux sin instalar arranca Electron con la carpeta de la app, en otro archivo", async () => {
  await linuxApp({
    isPackaged: false,
    execPath: "/repo/electron",
    appPath: "/mis repos/desktop",
    // De la terminal, que es otra AppImage.
    env: { APPIMAGE: "/apps/terminal.AppImage", APPDIR: "/tmp/.mount_terminal" },
  }).setEnabled(true);

  const file = join(home, ".config", "autostart", "rice-anime-dev.desktop");
  expect(await execLine(file)).toBe('Exec="/repo/electron" "/mis repos/desktop" "--hidden"');
});

test("en Linux escapa lo que Exec obliga a escapar", async () => {
  const autostart = linuxApp({ execPath: '/opt/50% "a" $b `c` \\d/rice-anime' });
  await autostart.setEnabled(true);

  // Las comillas piden una barra antes de " ` $ y \, y cada barra se escribe doble.
  expect(await execLine()).toBe(
    String.raw`Exec="/opt/50%% \\"a\\" \\$b \\` +
      String.raw`${"`"}c\\${"`"} \\\\d/rice-anime" "--hidden"`,
  );
  expect(await autostart.isEnabled()).toBe(true);
});

test("una AppImage se arranca por su archivo, y no por donde está montada", async () => {
  await linuxApp({
    execPath: "/tmp/.mount_rice01/rice-anime",
    env: { APPIMAGE: "/home/ana/rice-anime.AppImage", APPDIR: "/tmp/.mount_rice01" },
  }).setEnabled(true);

  expect(await execLine()).toBe('Exec="/home/ana/rice-anime.AppImage" "--hidden"');
});

test("en Linux nota que el escritorio lo desactivó", async () => {
  const autostart = linuxApp();
  await autostart.setEnabled(true);
  const content = await readFile(desktopFile(), "utf8");

  await writeFile(desktopFile(), `${content}Hidden=true\n`);
  expect(await autostart.isEnabled()).toBe(false);
  await writeFile(desktopFile(), `${content}\n[Desktop Action x]\nHidden=true\n`);
  expect(await autostart.isEnabled()).toBe(true);
  await writeFile(desktopFile(), `${content}X-GNOME-Autostart-enabled = false\n`);
  expect(await autostart.isEnabled()).toBe(false);

  expect(await autostart.setEnabled(true)).toBe("saved");
  expect(await autostart.isEnabled()).toBe(true);
});

test("en Linux, si cambió la ruta de la app, sigue encendido y al abrirla se corrige", async () => {
  const appImage = (version: string) =>
    linuxApp({
      execPath: "/tmp/.mount_rice01/rice-anime",
      env: { APPIMAGE: `/home/ana/rice-${version}.AppImage`, APPDIR: "/tmp/.mount_rice01" },
    });
  await appImage("1").setEnabled(true);
  const updated = appImage("2");
  expect(await updated.isEnabled()).toBe(true);

  await updated.repair();

  expect(await execLine()).toBe('Exec="/home/ana/rice-2.AppImage" "--hidden"');
  expect(await updated.isEnabled()).toBe(true);
  expect(await updated.setEnabled(false)).toBe("saved");
});

test("en Linux, abrir la app no enciende lo apagado, ni toca la instalada desde desarrollo", async () => {
  await linuxApp().repair();
  await expect(readdir(join(home, ".config"))).rejects.toThrow();

  await linuxApp().setEnabled(true);
  const content = await readFile(desktopFile(), "utf8");
  const development = linuxApp({ isPackaged: false, execPath: "/repo/electron" });
  await development.repair();
  expect(await development.isEnabled()).toBe(false);
  expect(await readFile(desktopFile(), "utf8")).toBe(content);

  // El escritorio lo desactivó: se queda como está.
  await writeFile(desktopFile(), `${content}Hidden=true\n`);
  await linuxApp({ execPath: "/otra/rice-anime" }).repair();
  expect(await readFile(desktopFile(), "utf8")).toBe(`${content}Hidden=true\n`);
});

test("si en Linux no se puede escribir, lo dice", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await mkdir(join(home, ".config"));
  await writeFile(join(home, ".config", "autostart"), "no es una carpeta");

  expect(await linuxApp().setEnabled(true)).toBe("failed");
  expect(await linuxApp().isEnabled()).toBe(false);
});
