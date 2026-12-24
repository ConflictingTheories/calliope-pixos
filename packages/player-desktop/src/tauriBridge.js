/**
 * @fileoverview Tauri v2 Desktop Bridge exposing the `window.pixosDesktop` IPC
 * API surface so PixoSpritz Studio and Console run natively inside a
 * lightweight Tauri v2 webview shell.
 */

/**
 * Encodes a Uint8Array, ArrayBuffer, or string into a base64 string for Tauri IPC.
 * @param {Uint8Array|ArrayBuffer|string} input
 * @returns {string}
 */
export function toBase64(input) {
  let bytes;
  if (typeof input === 'string') {
    bytes = new TextEncoder().encode(input);
  } else if (input instanceof Uint8Array) {
    bytes = input;
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else {
    bytes = new Uint8Array(0);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Decodes a base64 string returned by Tauri IPC into a Uint8Array.
 * @param {string} b64
 * @returns {Uint8Array}
 */
export function fromBase64(b64) {
  if (!b64) return new Uint8Array(0);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Creates a `window.pixosDesktop` bridge backed by Tauri v2 `invoke` and `listen`.
 * @param {{ invoke: (cmd: string, args?: Record<string, any>) => Promise<any>, listen?: (event: string, cb: (evt: { payload: any }) => void) => Promise<() => void> }} tauriApi
 */
export function createTauriDesktopBridge(tauriApi) {
  const invoke = tauriApi?.invoke;
  const listen = tauriApi?.listen;

  function subscribeEvent(eventName, callback, transform = v => v) {
    if (typeof callback !== 'function' || typeof listen !== 'function') {
      return () => {};
    }
    let unlistenFn = null;
    let disposed = false;
    Promise.resolve(
      listen(eventName, evt => {
        if (!disposed) callback(transform(evt?.payload));
      })
    )
      .then(fn => {
        if (disposed) {
          fn?.();
        } else {
          unlistenFn = fn;
        }
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlistenFn?.();
      unlistenFn = null;
    };
  }

  return {
    isDesktop: true,
    runtime: 'tauri-v2',
    offlineMode: true,

    getAppMode: () => invoke('get_app_mode'),
    switchMode: mode => invoke('switch_mode', { mode }),
    openStudioWindow: options => invoke('open_studio_window', { options: options || null }),
    openConsoleWindow: filePath => invoke('open_console_window', { filePath: filePath || null }),
    openProjectDialog: () => invoke('open_project_dialog'),
    openAvatarDialog: () => invoke('open_avatar_dialog'),

    saveProjectFile: (suggestedName, bytes) =>
      invoke('save_project_file', {
        suggestedName: String(suggestedName || 'project.pxz'),
        bytesBase64: toBase64(bytes),
      }),

    exportExecutable: ({ name, id, version, bytes }) =>
      invoke('export_executable', {
        options: {
          name: String(name || 'PixoSpritz Game'),
          id: id ? String(id) : null,
          version: version ? String(version) : '1.0.0',
          bytesBase64: toBase64(bytes),
        },
      }),

    onLoadGame: callback => subscribeEvent('load-game', callback),
    onLoadAvatar: callback => subscribeEvent('load-avatar', callback),

    readLocalFile: async filePath => {
      const res = await invoke('read_local_file', { filePath });
      if (!res) return null;
      return fromBase64(res.bytesBase64);
    },

    getBundledGame: async () => {
      const res = await invoke('get_bundled_game');
      if (!res) return null;
      if (typeof res === 'string') return { path: res };
      return res;
    },
    getSaveDir: () => invoke('get_save_dir'),
    listSaves: () => invoke('list_saves'),
    getPendingFiles: () => invoke('get_pending_files'),
    readSave: async slot => {
      const raw = await invoke('read_save', { slot });
      if (raw == null) return { ok: false, data: null };
      if (typeof raw === 'object' && 'ok' in raw) return raw;
      try {
        return { ok: true, data: typeof raw === 'string' ? JSON.parse(raw) : raw };
      } catch {
        return { ok: false, data: null };
      }
    },
    writeSave: (slot, data) =>
      invoke('write_save', {
        slot,
        data: typeof data === 'string' ? data : JSON.stringify(data),
      }),
    deleteSave: slot => invoke('delete_save', { slot }),

    listAvatars: () => invoke('list_avatars'),
    readAvatar: async avatarId => {
      const res = await invoke('read_avatar', { avatarId });
      if (!res) return null;
      return fromBase64(res.bytesBase64);
    },
    writeAvatar: (avatarId, payload, format = 'pxa') =>
      invoke('write_avatar', {
        avatarId,
        payloadBase64: toBase64(payload),
        format,
      }),

    toggleFullscreen: () => invoke('toggle_fullscreen'),
    onFullscreenChange: callback => subscribeEvent('fullscreen-change', callback, Boolean),
    quit: () => invoke('quit_app'),
  };
}

/**
 * Installs `window.pixosDesktop` automatically when running inside a Tauri v2 WebView.
 * No-op in standard browsers or when `window.pixosDesktop` is already defined.
 * @param {any} [win=globalThis.window]
 * @returns {object|null}
 */
export function installTauriDesktopBridge(win = typeof window !== 'undefined' ? window : null) {
  if (!win || win.pixosDesktop) return win?.pixosDesktop || null;
  const internals = win.__TAURI_INTERNALS__;
  const tauriGlobal = win.__TAURI__;
  const invoke = tauriGlobal?.core?.invoke || internals?.invoke;
  const listen = tauriGlobal?.event?.listen;
  if (typeof invoke !== 'function') return null;
  const bridge = Object.freeze(createTauriDesktopBridge({ invoke, listen }));
  try {
    Object.defineProperty(win, 'pixosDesktop', {
      value: bridge,
      writable: false,
      configurable: false,
      enumerable: true,
    });
  } catch {
    win.pixosDesktop = bridge;
  }
  try {
    win.document?.documentElement?.setAttribute?.('data-desktop-runtime', 'tauri');
  } catch {
    // ignore in headless/non-DOM environments
  }
  return bridge;
}
