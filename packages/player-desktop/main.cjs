const { app, BrowserWindow, dialog, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let rendererReady = false;
let pendingOpenPath = null;

function findBundledGame() {
  const candidates = [
    process.env.PIXOS_BUNDLED_GAME,
    process.resourcesPath ? path.join(process.resourcesPath, 'game.pxz') : null,
    path.join(__dirname, 'game.pxz'),
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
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
    return { type: 'url', target: process.env.PIXOS_CONSOLE_URL };
  }
  return null;
}

function deliverFileToRenderer(filePath) {
  if (!filePath) return;
  if (mainWindow && rendererReady) {
    mainWindow.webContents.send('load-game', filePath);
  } else {
    pendingOpenPath = filePath;
  }
}

function extractArgvFile(argv) {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) continue;
    if (/\.(pxz|zip|svrn|spritz)$/i.test(arg) && fs.existsSync(arg)) {
      return path.resolve(arg);
    }
  }
  return null;
}

function sanitizeSlotName(slot) {
  return String(slot || 'slot0').replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getSavesDir() {
  const dir = path.join(app.getPath('userData'), 'saves');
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
      preload: path.join(__dirname, 'preload.cjs'),
    },
    title: bundledGame ? 'PixoSpritz Game' : 'PixoSpritz Player',
  };
  if (fs.existsSync(iconPath)) {
    windowOptions.icon = iconPath;
  }

  mainWindow = new BrowserWindow(windowOptions);
  rendererReady = false;

  mainWindow.webContents.on('did-finish-load', () => {
    rendererReady = true;
    if (pendingOpenPath) {
      mainWindow.webContents.send('load-game', pendingOpenPath);
      pendingOpenPath = null;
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
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`Package file not found: ${resolved}`);
  }
  return fs.promises.readFile(resolved);
});

ipcMain.handle('get-save-dir', () => getSavesDir());

ipcMain.handle('read-save', async (_event, slot) => {
  const target = path.join(getSavesDir(), `${sanitizeSlotName(slot)}.json`);
  if (!fs.existsSync(target)) return null;
  return fs.promises.readFile(target, 'utf8');
});

ipcMain.handle('write-save', async (_event, slot, data) => {
  const target = path.join(getSavesDir(), `${sanitizeSlotName(slot)}.json`);
  await fs.promises.writeFile(target, String(data ?? ''), 'utf8');
  return true;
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
if (cliFile) pendingOpenPath = cliFile;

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
