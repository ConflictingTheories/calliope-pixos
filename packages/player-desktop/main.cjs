/**
 * @fileoverview Electron main process for PixoSpritz Offline Desktop
 * (Console Player and Studio Editor windows, local saves, and BYOC avatar storage).
 */
const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { URL } = require('url');

const ALLOWED_PACKAGE_EXT_RE = /\.(pxz|pxa|pxpack|zip|spritz)$/i;
const AVATAR_FILE_EXT_RE = /\.(pxa|json)$/i;
const MAX_PACKAGE_BYTES = 256 * 1024 * 1024; // 256 MB
const MAX_SAVE_BYTES = 16 * 1024 * 1024; // 16 MB
const MAX_AVATAR_BYTES = 32 * 1024 * 1024; // 32 MB
const STUDIO_WINDOW_SIZE = { width: 1440, height: 900 };
const CONSOLE_WINDOW_SIZE = { width: 1280, height: 800 };
const STUDIO_TITLE = 'PixoSpritz Studio (Offline Desktop)';
const CONSOLE_TITLE = 'PixoSpritz Console Player (Offline Desktop)';
const AVATAR_DIALOG_FILTERS = [
  { name: 'PixoSpritz Character Avatars', extensions: ['pxa', 'zip'] },
];

/**
 * Coerce an IPC payload (Buffer, Uint8Array, or string) into a Node Buffer.
 * @param {Buffer|Uint8Array|string|null|undefined} payload
 * @returns {Buffer}
 */
function toBuffer(payload) {
  if (Buffer.isBuffer(payload)) return payload;
  if (payload instanceof Uint8Array) return Buffer.from(payload);
  return Buffer.from(String(payload ?? ''), 'utf8');
}

let mainWindow = null;
let studioWindow = null;
let rendererReady = false;
let pendingOpenPath = null;
let pendingAvatarPath = null;
let activeMode =
  process.argv.includes('--studio') || process.env.PIXOS_DESKTOP_MODE === 'studio'
    ? 'studio'
    : 'console';

/**
 * Explicit allowlist of local file paths the user has authorized this session
 * (via bundled game, CLI argument, OS file association, or native file dialog).
 * Prevents untrusted renderer content from reading arbitrary host files.
 */
const allowedLocalPaths = new Set();

function authorizeLocalPath(filePath) {
  if (!filePath) return null;
  const resolved = path.resolve(String(filePath));
  if (!ALLOWED_PACKAGE_EXT_RE.test(resolved)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  allowedLocalPaths.add(resolved);
  return resolved;
}

function findBundledGame() {
  const candidates = [
    process.env.PIXOS_BUNDLED_GAME,
    process.resourcesPath ? path.join(process.resourcesPath, 'game.pxz') : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'assets', 'game.pxz') : null,
    path.join(__dirname, 'assets', 'game.pxz'),
    path.join(__dirname, 'game.pxz'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const authorized = authorizeLocalPath(candidate);
    if (authorized) return authorized;
  }
  return null;
}

/**
 * Resolve the HTML entry file or dev URL for a desktop app mode.
 * @param {string} packagedDir Subdirectory inside `process.resourcesPath`.
 * @param {string} workspacePkg Sibling workspace folder under `packages/`.
 * @param {string} envUrlVar Optional environment variable override URL.
 * @returns {{ type: 'file'|'url', target: string } | null}
 */
function resolveModeEntry(packagedDir, workspacePkg, envUrlVar) {
  const packaged = process.resourcesPath
    ? path.join(process.resourcesPath, packagedDir, 'index.html')
    : null;
  if (packaged && fs.existsSync(packaged)) return { type: 'file', target: packaged };

  const workspaceBuild = path.join(__dirname, '..', workspacePkg, 'build', 'index.html');
  if (fs.existsSync(workspaceBuild)) return { type: 'file', target: workspaceBuild };

  const envUrl = process.env[envUrlVar];
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { type: 'url', target: parsed.toString() };
      }
    } catch {
      // Ignore malformed URL
    }
  }
  return null;
}

function resolveEntryForMode(mode) {
  return mode === 'studio'
    ? resolveModeEntry('studio', 'editor', 'PIXOS_STUDIO_URL')
    : resolveModeEntry('player', 'console', 'PIXOS_CONSOLE_URL');
}

function loadEntryIntoWindow(win, mode) {
  const entry = resolveEntryForMode(mode);
  if (entry?.type === 'file') {
    win.loadFile(entry.target);
    return true;
  }
  if (entry?.type === 'url') {
    win.loadURL(entry.target);
    return true;
  }
  const cmd = mode === 'studio' ? 'npm run build:editor' : 'npm run build:console';
  const label = mode === 'studio' ? 'PixoSpritz Studio' : 'PixoSpritz Console';
  const html = `
    <!doctype html><html><body style="font-family:monospace;background:#0a0a12;color:#e8e8f0;padding:40px">
      <h2>${label} Build Missing</h2>
      <p>Run <code>${cmd}</code> in the repository root before launching ${label} in Desktop Offline Mode.</p>
    </body></html>`;
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return false;
}

function deliverFileToRenderer(filePath) {
  const authorized = authorizeLocalPath(filePath);
  if (!authorized) return;
  if (/\.pxa$/i.test(authorized)) {
    if (mainWindow && rendererReady) {
      mainWindow.webContents.send('load-avatar', authorized);
    } else {
      pendingAvatarPath = authorized;
    }
    return;
  }
  if (mainWindow && rendererReady) {
    mainWindow.webContents.send('load-game', authorized);
  } else {
    pendingOpenPath = authorized;
  }
}

function extractArgvFile(argv) {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) continue;
    const authorized = authorizeLocalPath(arg);
    if (authorized) return authorized;
  }
  return null;
}

function sanitizeId(raw, fallback = 'slot0') {
  const cleaned = String(raw || fallback).replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.replace(/^\.+/, '_') || fallback;
}

function getSavesDir() {
  const dir = path.join(app.getPath('userData'), 'saves');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getAvatarsDir() {
  const dir = path.join(app.getPath('userData'), 'avatars');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function lockDownWindowNavigation(win, getMode) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const entry = resolveEntryForMode(getMode());
    const allowedOrigin = entry?.type === 'url' ? new URL(entry.target).origin : null;
    try {
      const parsed = new URL(targetUrl);
      const isAllowedFile = parsed.protocol === 'file:' && entry?.type === 'file';
      const isAllowedHttp = allowedOrigin && parsed.origin === allowedOrigin;
      if (!isAllowedFile && !isAllowedHttp) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });
}

function buildAppMenu(bundledGame) {
  if (bundledGame) {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Open Game / Project (.pxz)…',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            const result = await dialog.showOpenDialog(mainWindow, {
              properties: ['openFile'],
              filters: [
                {
                  name: 'PixoSpritz Packages',
                  extensions: ['pxz', 'pxpack', 'zip', 'spritz'],
                },
              ],
            });
            if (!result.canceled && result.filePaths.length > 0) {
              deliverFileToRenderer(result.filePaths[0]);
            }
          },
        },
        {
          label: 'Load Character Avatar (.pxa)…',
          accelerator: 'CmdOrCtrl+Shift+O',
          click: async () => {
            const result = await dialog.showOpenDialog(mainWindow, {
              properties: ['openFile'],
              filters: [{ name: 'PixoSpritz Character Avatars', extensions: ['pxa', 'zip'] }],
            });
            if (!result.canceled && result.filePaths.length > 0) {
              const authorized = authorizeLocalPath(result.filePaths[0]);
              if (authorized && mainWindow && rendererReady) {
                mainWindow.webContents.send('load-avatar', authorized);
              }
            }
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Mode',
      submenu: [
        {
          label: 'PixoSpritz Studio (Offline Editor)',
          type: 'radio',
          checked: activeMode === 'studio',
          accelerator: 'CmdOrCtrl+1',
          click: () => switchWindowMode('studio'),
        },
        {
          label: 'PixoSpritz Console (Offline Player)',
          type: 'radio',
          checked: activeMode === 'console',
          accelerator: 'CmdOrCtrl+2',
          click: () => switchWindowMode('console'),
        },
        { type: 'separator' },
        {
          label: 'Open Studio in New Window',
          click: () => openStudioWindow(),
        },
      ],
    },
    {
      label: 'View',
      submenu: [{ role: 'togglefullscreen' }, { role: 'toggledevtools' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function switchWindowMode(mode) {
  const next = mode === 'studio' ? 'studio' : 'console';
  activeMode = next;
  if (mainWindow) {
    rendererReady = false;
    mainWindow.setTitle(next === 'studio' ? STUDIO_TITLE : CONSOLE_TITLE);
    loadEntryIntoWindow(mainWindow, next);
  }
  buildAppMenu(findBundledGame());
  return activeMode;
}

function openStudioWindow() {
  if (studioWindow && !studioWindow.isDestroyed()) {
    studioWindow.focus();
    return true;
  }
  studioWindow = new BrowserWindow({
    ...STUDIO_WINDOW_SIZE,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    title: STUDIO_TITLE,
  });
  lockDownWindowNavigation(studioWindow, () => 'studio');
  loadEntryIntoWindow(studioWindow, 'studio');
  studioWindow.on('closed', () => {
    studioWindow = null;
  });
  return true;
}

function createWindow() {
  const bundledGame = findBundledGame();
  if (bundledGame) activeMode = 'console';
  const iconPath = path.join(__dirname, 'icon.png');
  const windowSize = activeMode === 'studio' ? STUDIO_WINDOW_SIZE : CONSOLE_WINDOW_SIZE;
  let windowTitle = activeMode === 'studio' ? STUDIO_TITLE : CONSOLE_TITLE;
  if (bundledGame) windowTitle = 'PixoSpritz Game';
  const windowOptions = {
    ...windowSize,
    autoHideMenuBar: Boolean(bundledGame),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    title: windowTitle,
  };
  if (fs.existsSync(iconPath)) {
    windowOptions.icon = iconPath;
  }

  mainWindow = new BrowserWindow(windowOptions);
  rendererReady = false;

  lockDownWindowNavigation(mainWindow, () => activeMode);

  mainWindow.webContents.on('did-finish-load', () => {
    rendererReady = true;
    if (pendingOpenPath) {
      mainWindow.webContents.send('load-game', pendingOpenPath);
      pendingOpenPath = null;
    }
    if (pendingAvatarPath) {
      mainWindow.webContents.send('load-avatar', pendingAvatarPath);
      pendingAvatarPath = null;
    }
  });

  loadEntryIntoWindow(mainWindow, activeMode);
  buildAppMenu(bundledGame);

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });
}

ipcMain.handle('get-app-mode', () => activeMode);
ipcMain.handle('switch-mode', (_event, mode) => switchWindowMode(mode));
ipcMain.handle('open-studio-window', () => openStudioWindow());
ipcMain.handle('open-console-window', (_event, filePath) => {
  switchWindowMode('console');
  if (filePath) deliverFileToRenderer(filePath);
  return true;
});

ipcMain.handle('open-project-dialog', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [
      { name: 'PixoSpritz Projects', extensions: ['pxz', 'pxpack', 'zip', 'spritz'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const authorized = authorizeLocalPath(result.filePaths[0]);
  return authorized ? { path: authorized } : null;
});

ipcMain.handle('save-project-file', async (_event, suggestedName, bytes) => {
  const targetWin = BrowserWindow.getFocusedWindow() || mainWindow;
  if (!targetWin) return { saved: false };
  const buf = toBuffer(bytes);
  if (buf.length > MAX_PACKAGE_BYTES) {
    throw new Error(`Project exceeds maximum size limit (${MAX_PACKAGE_BYTES} bytes).`);
  }
  const result = await dialog.showSaveDialog(targetWin, {
    defaultPath: String(suggestedName || 'project.pxz'),
    filters: [
      { name: 'PixoSpritz Cartridge', extensions: ['pxz'] },
      { name: 'PixoSpritz Pack', extensions: ['pxpack'] },
    ],
  });
  if (result.canceled || !result.filePath) return { saved: false };
  await fs.promises.writeFile(result.filePath, buf);
  authorizeLocalPath(result.filePath);
  return { saved: true, path: result.filePath };
});

ipcMain.handle('get-bundled-game', () => {
  const gamePath = findBundledGame();
  return gamePath ? { path: gamePath } : null;
});

ipcMain.handle('read-local-file', async (_event, filePath) => {
  const resolved = path.resolve(String(filePath || ''));
  if (!allowedLocalPaths.has(resolved)) {
    throw new Error('Access denied: file was not authorized by the user.');
  }
  const stat = await fs.promises.stat(resolved);
  if (!stat.isFile()) {
    throw new Error(`Package file not found: ${path.basename(resolved)}`);
  }
  if (stat.size > MAX_PACKAGE_BYTES) {
    throw new Error(`Package exceeds maximum size limit (${MAX_PACKAGE_BYTES} bytes).`);
  }
  return fs.promises.readFile(resolved);
});

ipcMain.handle('get-save-dir', () => getSavesDir());

ipcMain.handle('read-save', async (_event, slot) => {
  const target = path.join(getSavesDir(), `${sanitizeId(slot, 'slot0')}.json`);
  if (!fs.existsSync(target)) return null;
  return fs.promises.readFile(target, 'utf8');
});

ipcMain.handle('write-save', async (_event, slot, data) => {
  const text = String(data ?? '');
  if (Buffer.byteLength(text, 'utf8') > MAX_SAVE_BYTES) {
    throw new Error(`Save payload exceeds maximum size (${MAX_SAVE_BYTES} bytes).`);
  }
  const target = path.join(getSavesDir(), `${sanitizeId(slot, 'slot0')}.json`);
  await fs.promises.writeFile(target, text, 'utf8');
  return true;
});

/* BYOC Local Universal Avatar (.pxa / .json) storage */
ipcMain.handle('list-avatars', async () => {
  const dir = getAvatarsDir();
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  return entries
    .filter(e => e.isFile() && AVATAR_FILE_EXT_RE.test(e.name))
    .map(e => ({
      id: e.name.replace(AVATAR_FILE_EXT_RE, ''),
      filename: e.name,
      format: e.name.toLowerCase().endsWith('.pxa') ? 'pxa' : 'json',
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
});

ipcMain.handle('read-avatar', async (_event, avatarId) => {
  const clean = sanitizeId(avatarId, 'default');
  const dir = getAvatarsDir();
  const pxaPath = path.join(dir, `${clean}.pxa`);
  if (fs.existsSync(pxaPath)) {
    return { format: 'pxa', data: await fs.promises.readFile(pxaPath) };
  }
  const jsonPath = path.join(dir, `${clean}.json`);
  if (fs.existsSync(jsonPath)) {
    return { format: 'json', data: await fs.promises.readFile(jsonPath, 'utf8') };
  }
  return null;
});

ipcMain.handle('write-avatar', async (_event, avatarId, payload, format = 'pxa') => {
  const clean = sanitizeId(avatarId, 'default');
  const ext = format === 'json' ? 'json' : 'pxa';
  const buf = toBuffer(payload);
  if (buf.length > MAX_AVATAR_BYTES) {
    throw new Error(`Avatar payload exceeds maximum size (${MAX_AVATAR_BYTES} bytes).`);
  }
  const target = path.join(getAvatarsDir(), `${clean}.${ext}`);
  await fs.promises.writeFile(target, buf);
  return { id: clean, format: ext };
});

ipcMain.handle('open-avatar-dialog', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: AVATAR_DIALOG_FILTERS,
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const authorized = authorizeLocalPath(result.filePaths[0]);
  return authorized ? { path: authorized } : null;
});

ipcMain.handle('toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('quit-app', () => {
  app.quit();
});

const cliFile = extractArgvFile(process.argv);
if (cliFile) {
  if (/\.pxa$/i.test(cliFile)) pendingAvatarPath = cliFile;
  else pendingOpenPath = cliFile;
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  deliverFileToRenderer(filePath);
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) createWindow();
});
