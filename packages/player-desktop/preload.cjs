const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pixosDesktop', {
  isDesktop: true,
  offlineMode: true,
  getAppMode: () => ipcRenderer.invoke('get-app-mode'),
  switchMode: mode => ipcRenderer.invoke('switch-mode', mode),
  openStudioWindow: () => ipcRenderer.invoke('open-studio-window'),
  openConsoleWindow: filePath => ipcRenderer.invoke('open-console-window', filePath),
  openProjectDialog: () => ipcRenderer.invoke('open-project-dialog'),
  saveProjectFile: (suggestedName, bytes) =>
    ipcRenderer.invoke('save-project-file', suggestedName, bytes),
  onLoadGame(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('load-game', listener);
    return () => ipcRenderer.removeListener('load-game', listener);
  },
  onLoadAvatar(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('load-avatar', listener);
    return () => ipcRenderer.removeListener('load-avatar', listener);
  },
  readLocalFile: filePath => ipcRenderer.invoke('read-local-file', filePath),
  getBundledGame: () => ipcRenderer.invoke('get-bundled-game'),
  getSaveDir: () => ipcRenderer.invoke('get-save-dir'),
  readSave: slot => ipcRenderer.invoke('read-save', slot),
  writeSave: (slot, data) => ipcRenderer.invoke('write-save', slot, data),
  listAvatars: () => ipcRenderer.invoke('list-avatars'),
  readAvatar: avatarId => ipcRenderer.invoke('read-avatar', avatarId),
  writeAvatar: (avatarId, payload, format) =>
    ipcRenderer.invoke('write-avatar', avatarId, payload, format),
  openAvatarDialog: () => ipcRenderer.invoke('open-avatar-dialog'),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  quit: () => ipcRenderer.invoke('quit-app'),
});
