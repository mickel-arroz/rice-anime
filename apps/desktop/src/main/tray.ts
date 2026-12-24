import { Menu, Tray } from "electron";
import { trayImage } from "./icon.ts";
import type { TrayActions, TrayStatus } from "./lifecycle.ts";

/** El icono de la bandeja; en macOS, de la barra de menús. */
export function createTray() {
  let tray: Tray | null = null;
  return {
    /** Lo pone, o lo cambia si ya estaba. */
    show({ icon, text }: TrayStatus, actions: TrayActions) {
      const image = trayImage(icon);
      if (tray) tray.setImage(image);
      else {
        tray = new Tray(image);
        // En macOS pulsarlo abre el menú, como es habitual.
        if (process.platform !== "darwin") tray.on("click", actions.open);
      }
      tray.setToolTip(text);
      tray.setContextMenu(
        Menu.buildFromTemplate([
          // Un solo `&` subrayaría la letra siguiente, en vez de verse.
          { label: text.replaceAll("&", "&&"), enabled: false },
          { type: "separator" },
          { label: "Abrir rice-anime", click: actions.open },
          { label: "Actualizar", click: actions.sync },
          { type: "separator" },
          { label: "Salir", click: actions.quit },
        ]),
      );
    },
    remove() {
      tray?.destroy();
      tray = null;
    },
  };
}
