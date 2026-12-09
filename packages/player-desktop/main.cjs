const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { URL } = require('url');

const ALLOWED_PACKAGE_EXT_RE = /\.(pxz|pxa|zip|svrn|spritz)$/i;
const MAX_PACKAGE_BYTES = 256 * 1024 * 1024; // 256 MB
const MAX_SAVE_BYTES = 16 * 1024 * 1024; // 16 MB
const MAX_AVATAR_BYTES = 32 * 1024 * 1024; // 32 MB

let mainWindow = null;
let rendererReady = false;
let pendingOpenPath = null;
let pendingAvatarPath = null;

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

function resolveConsoleEntry() {
  const packaged = process.resourcesPath
    ? path.join(process.resourcesPath, 'player', 'index.html')
    : null;
  if (packaged && fs.existsSync(packaged)) return { type: 'file', target: packaged };

  const workspaceBuild = path.join(__dirname, '..', 'console', 'build', 'index.html');
  if (fs.existsSync(workspaceBuild)) return { type: 'file', target: workspaceBuild };

  if (process.env.PIXOS_CONSOLE_URL) {
    try {
      const parsed = new URL(process.env.PIXOS_CONSOLE_URL);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { type: 'url', target: parsed.toString() };
      }
    } catch {
      // Ignore malformed URL
    }
  }
  return null;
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

function createWindow() {
  const bundledGame = findBundledGame();
  const iconPath = path.join(__dirname, 'icon.png');
  const windowOptions = {
    width: 1280,
    height: 800,
    autoHideMenuBar: Boolean(bundledGame),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    title: bundledGame ? 'PixoSpritz Game' : 'PixoSpritz Player',
  };
  if (fs.existsSync(iconPath)) {
    windowOptions.icon = iconPath;
  }

  mainWindow = new BrowserWindow(windowOptions);
  rendererReady = false;

  // Lock down popups and unexpected top-level navigations
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const entry = resolveConsoleEntry();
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

  const entry = resolveConsoleEntry();
  if (entry?.type === 'file') {
    mainWindow.loadFile(entry.target);
  } else if (entry?.type === 'url') {
    mainWindow.loadURL(entry.target);
  } else {
    const html = `
      <!doctype html><html><body style="font-family:monospace;background:#0a0a12;color:#e8e8f0;padding:40px">
        <h2>PixoSpritz Console Build Missing</h2>
        <p>Run <code>npm run build:console</code> in the repository root before launching the desktop player.</p>
      </body></html>`;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  }

  if (bundledGame) {
    Menu.setApplicationMenu(null);
  } else {
    const template = [
      {
        label: 'File',
        submenu: [
          {
            label: 'Open Game…',
            accelerator: 'CmdOrCtrl+O',
            click: async () => {
              const result = await dialog.showOpenDialog(mainWindow, {
                properties: ['openFile'],
                filters: [
                  { name: 'PixoSpritz Packages', extensions: ['pxz', 'zip', 'svrn', 'spritz'] },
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
        label: 'View',
        submenu: [{ role: 'togglefullscreen' }, { role: 'toggledevtools' }],
      },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });
}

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
    .filter(e => e.isFile() && /\.(pxa|json)$/i.test(e.name))
    .map(e => ({
      id: e.name.replace(/\.(pxa|json)$/i, ''),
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
  const buf = Buffer.isBuffer(payload)
    ? payload
    : payload instanceof Uint8Array
      ? Buffer.from(payload)
      : Buffer.from(String(payload ?? ''), 'utf8');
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
    filters: [{ name: 'PixoSpritz Character Avatars', extensions: ['pxa', 'zip'] }],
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
