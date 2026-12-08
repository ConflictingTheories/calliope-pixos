const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pixosDesktop', {
  onLoadGame(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('load-game', listener);
    return () => ipcRenderer.removeListener('load-game', listener);
  },
  readLocalFile: filePath => ipcRenderer.invoke('read-local-file', filePath),
  getBundledGame: () => ipcRenderer.invoke('get-bundled-game'),
  getSaveDir: () => ipcRenderer.invoke('get-save-dir'),
  readSave: slot => ipcRenderer.invoke('read-save', slot),
  writeSave: (slot, data) => ipcRenderer.invoke('write-save', slot, data),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  quit: () => ipcRenderer.invoke('quit-app'),
});
