// PROTOTIPO: saca las capturas de docs/design/f2 con el Edge o Chrome del sistema.
// node prototype-f2.capture.ts <prototipo.html> <carpeta>
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const [page_ = "", out = ""] = process.argv.slice(2);
const url = pathToFileURL(resolve(page_)).href;
const shots: [name: string, theme: "oscuro" | "claro", hash: string, act?: string][] = [
  ["01-inicio-oscuro", "oscuro", "escenario=datos"],
  ["01-inicio-claro", "claro", "escenario=datos"],
  ["02-inicio-cargando", "oscuro", "escenario=cargando"],
  ["03-inicio-vacio", "oscuro", "escenario=vacio"],
  ["04-busqueda", "oscuro", "escenario=datos&q=de"],
  ["05-busqueda-sin-resultados", "oscuro", "escenario=datos&q=zzz"],
  ["06-detalle", "oscuro", "escenario=datos&anime=invierno-en-el-anden-7"],
  ["07-elegir-episodio-de-inicio", "claro", "escenario=datos&anime=invierno-en-el-anden-7", "pick"],
  ["08-detalle-siguiendo", "oscuro", "escenario=datos&anime=los-mil-mares"],
  ["09-detalle-cargando", "oscuro", "escenario=cargando&anime=faro-de-sal"],
  ["10-revision-en-curso", "oscuro", "escenario=revisando"],
  ["11-revisa-otro-dispositivo", "oscuro", "escenario=otro"],
  ["12-verificacion-oscuro", "oscuro", "escenario=verificacion&q=de"],
  ["12-verificacion-claro", "claro", "escenario=verificacion&q=de"],
  ["13-verificacion-en-detalle", "oscuro", "escenario=verificacion&anime=taller-de-gigantes"],
  ["14-notificacion-del-sistema", "oscuro", "escenario=notificacion"],
  ["15-verificacion-sin-resolver", "oscuro", "escenario=cancelada"],
  ["16-jkanime-no-responde-oscuro", "oscuro", "escenario=caido&q=de"],
  ["16-jkanime-no-responde-claro", "claro", "escenario=caido&q=de"],
  ["17-jkanime-cambio-su-pagina", "oscuro", "escenario=cambio&q=de"],
  ["18-detalle-guardado-sin-jkanime", "oscuro", "escenario=caido&anime=faro-de-sal"],
  ["19-sin-conexion-con-la-api", "oscuro", "escenario=sinapi"],
  ["20-sin-conexion-en-detalle", "oscuro", "escenario=sinapi&anime=faro-de-sal"],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
async function capture([name, theme, hash, act]: (typeof shots)[number]) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
  page.on("pageerror", (error) => console.error(name, error.message));
  page.on(
    "console",
    (message) => message.type() === "error" && console.error(name, message.text()),
  );
  await page.goto(`${url}#${hash}&tema=${theme}&limpio=1`);
  if (act) {
    await page.locator("footer button", { hasText: "Estoy viendo" }).click();
    await page.getByRole("button", { name: "Episodio 7", exact: true }).click();
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${name}.png`) });
  await page.close();
}

// Seis páginas a la vez.
const queue = [...shots];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let shot = queue.shift(); shot; shot = queue.shift()) await capture(shot);
  }),
);
await browser.close();
