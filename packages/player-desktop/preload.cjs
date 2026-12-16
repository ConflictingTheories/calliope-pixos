/**
 * @fileoverview Electron preload script exposing the sandboxed `window.pixosDesktop`
 * IPC bridge for offline PixoSpritz Console and Studio desktop windows.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pixosDesktop', {
  /** Indicates the app is running inside the Electron desktop shell. */
  isDesktop: true,
  /** Indicates offline desktop mode is active. */
  offlineMode: true,
  /** @returns {Promise<'console'|'studio'>} Current desktop window mode. */
  getAppMode: () => ipcRenderer.invoke('get-app-mode'),
  /**
   * @param {'console'|'studio'} mode Target window mode.
   * @returns {*}
   */
  switchMode: mode => ipcRenderer.invoke('switch-mode', mode),
  /**
   * Opens or focuses the standalone Studio window, optionally with cartridge params.
   * @param {Object} options - Options.
   * @returns {*}
   */
  openStudioWindow: options => ipcRenderer.invoke('open-studio-window', options),
  /**
   * @param {string} [filePath] Optional package path to open in Console mode.
   * @returns {*}
   */
  openConsoleWindow: filePath => ipcRenderer.invoke('open-console-window', filePath),
  /**
   * Opens a native file dialog for `.pxz`/`.pxpack` projects.
   * @returns {*}
   */
  openProjectDialog: () => ipcRenderer.invoke('open-project-dialog'),
  /**
   * Prompts the user to save a project archive to disk.
   * @param {string} suggestedName Default filename in the save dialog.
   * @param {Uint8Array|Buffer|string} bytes Archive bytes to write.
   * @returns {*}
   */
  saveProjectFile: (suggestedName, bytes) =>
    ipcRenderer.invoke('save-project-file', suggestedName, bytes),
  /**
   * Registers a callback for incoming game file paths from OS/menu actions.
   * @param {(filePath: string) => void} callback Listener invoked with the file path.
   * @returns {() => void} Unsubscribe function.
   */
  onLoadGame(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('load-game', listener);
    return () => ipcRenderer.removeListener('load-game', listener);
  },
  /**
   * Registers a callback for incoming `.pxa` avatar file paths from OS/menu actions.
   * @param {(filePath: string) => void} callback Listener invoked with the file path.
   * @returns {() => void} Unsubscribe function.
   */
  onLoadAvatar(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('load-avatar', listener);
    return () => ipcRenderer.removeListener('load-avatar', listener);
  },
  /**
   * @param {string} filePath Previously authorized local file path to read.
   * @returns {*}
   */
  readLocalFile: filePath => ipcRenderer.invoke('read-local-file', filePath),
  /**
   * Returns the bundled `game.pxz` path if present, or `null`.
   * @returns {*}
   */
  getBundledGame: () => ipcRenderer.invoke('get-bundled-game'),
  /**
   * Returns the local saves directory path.
   * @returns {*}
   */
  getSaveDir: () => ipcRenderer.invoke('get-save-dir'),
  /**
   * Lists all saved JSON slot files in the local saves directory.
   * @returns {*}
   */
  listSaves: () => ipcRenderer.invoke('list-saves'),
  /**
   * Pulls any cold-start pending game or avatar file paths queued before renderer mount.
   * @returns {*}
   */
  getPendingFiles: () => ipcRenderer.invoke('get-pending-files'),
  /**
   * @param {string} slot Save slot identifier.
   * @returns {*}
   */
  readSave: slot => ipcRenderer.invoke('read-save', slot),
  /**
   * Persists save data (JSON-serialized if an object) to a named slot.
   * @param {string} slot Save slot identifier.
   * @param {object|string} data Save payload.
   * @returns {*}
   */
  writeSave: (slot, data) => ipcRenderer.invoke('write-save', slot, data),
  /**
   * Deletes a persisted save slot from disk.
   * @param {string} slot Save slot identifier.
   * @returns {*}
   */
  deleteSave: slot => ipcRenderer.invoke('delete-save', slot),
  /**
   * Lists locally stored universal avatar files.
   * @returns {*}
   */
  listAvatars: () => ipcRenderer.invoke('list-avatars'),
  /**
   * @param {string} avatarId Avatar identifier to read.
   * @returns {*}
   */
  readAvatar: avatarId => ipcRenderer.invoke('read-avatar', avatarId),
  /**
   * Writes a local universal avatar file.
   * @param {string} avatarId Avatar identifier.
   * @param {Uint8Array|Buffer|string} payload Avatar bytes or JSON string.
   * @param {'pxa'|'json'} [format='pxa'] Target file format.
   * @returns {*}
   */
  writeAvatar: (avatarId, payload, format) =>
    ipcRenderer.invoke('write-avatar', avatarId, payload, format),
  /**
   * Opens a native file dialog for `.pxa` character avatars.
   * @returns {*}
   */
  openAvatarDialog: () => ipcRenderer.invoke('open-avatar-dialog'),
  /**
   * Toggles fullscreen state on the focused desktop window.
   * @returns {*}
   */
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  /**
   * Subscribes to native desktop fullscreen transitions.
   * @param {Function} callback - Callback.
   * @returns {Function}
   */
  onFullscreenChange(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, isFullscreen) => callback(Boolean(isFullscreen));
    ipcRenderer.on('fullscreen-change', listener);
    return () => ipcRenderer.removeListener('fullscreen-change', listener);
  },
  /**
   * Quits the desktop application.
   * @returns {*}
   */
  quit: () => ipcRenderer.invoke('quit-app'),
});
