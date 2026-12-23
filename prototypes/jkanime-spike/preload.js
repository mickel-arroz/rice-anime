// PROTOTIPO DESECHABLE (rama prototype/jkanime-spike).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('proto', {
  run: (action, arg) => ipcRenderer.invoke('do', action, arg),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
});
