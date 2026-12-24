// Electron lo carga antes que la app (`-r`), así que solo puede ser CommonJS.
const { EventEmitter } = require("node:events");
const { replaceElectron } = require("./replace-electron.cjs");

/**
 * El icono de la bandeja no sale en la del sistema: queda en `trays`, donde el test ve lo que muestra
 * y pulsa su menú.
 */
const trays = [];
globalThis.trays = trays;

class FakeTray extends EventEmitter {
  constructor(image) {
    super();
    this.image = image;
    trays.push(this);
  }
  setImage(image) {
    this.image = image;
  }
  setToolTip(text) {
    this.text = text;
  }
  setContextMenu(menu) {
    this.menu = menu;
  }
  destroy() {
    trays.splice(trays.indexOf(this), 1);
  }
}

replaceElectron({ Tray: FakeTray });
