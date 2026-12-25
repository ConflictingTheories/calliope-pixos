import JSZip from 'jszip';
import { DETERMINISTIC_DATE } from '../core/project/repository.js';

/**
 * Escapes HTML.
 * @param {string} text - Text.
 * @returns {string}
 */
function escapeHtml(text) {
  return String(text).replace(
    /[<>&"]/g,
    c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]
  );
}

/**
 * Packages a `.pxz` cartridge into a Standalone Web / itch.io launchable ZIP archive.
 * @param {{ name: string, meta?: any, pxzBytes: any }} options - Options object.
 * @returns {JSZip}
 */
export function buildItchWebBundle({ name, meta = {}, pxzBytes }) {
  const bundle = new JSZip();
  const title = meta.title || name;
  const safeTitle = escapeHtml(title);
  const res = Array.isArray(meta.settings?.resolution) ? meta.settings.resolution : [1280, 720];

  bundle.file('game.pxz', pxzBytes, { date: DETERMINISTIC_DATE, compression: 'DEFLATE' });
  bundle.file(
    'index.html',
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #090b10; color: #e2e8f0; font-family: system-ui, sans-serif; display: grid; place-items: center; overflow: hidden; }
    iframe { width: 100%; height: 100%; border: 0; display: block; }
    .notice { max-width: 560px; padding: 24px; border: 1px solid #334155; border-radius: 12px; background: #0f172a; text-align: center; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  <div id="mount" class="notice">
    <h1>${safeTitle}</h1>
    <p id="status">Checking for PixoSpritz Console runtime…</p>
    <p><a href="./game.pxz" download="${escapeHtml(name)}.pxz" style="color:#38bdf8">Download ${escapeHtml(name)}.pxz</a></p>
  </div>
  <script>
    (async function boot() {
      try {
        const res = await fetch('./console/index.html', { method: 'HEAD' });
        if (res.ok) {
          const frame = document.createElement('iframe');
          frame.src = './console/index.html?manifest=../game.pxz&standalone=1';
          frame.allow = 'autoplay; fullscreen; gamepad';
          document.body.innerHTML = '';
          document.body.appendChild(frame);
          return;
        }
      } catch (_) {}
      const el = document.getElementById('status');
      if (el) {
        el.innerHTML = 'Copy <code>packages/console/build</code> into <code>./console/</code> alongside this file to auto-launch in-browser, or open with <code>?manifest=game.pxz</code>.';
      }
    })();
  </script>
</body>
</html>
`,
    { date: DETERMINISTIC_DATE }
  );
  bundle.file(
    'README-ITCH.txt',
    `Standalone Web / itch.io Bundle (${title} v${meta.version || '1.0.0'})\n\n1. Copy packages/console/build into ./console/ inside this folder.\n2. Upload to itch.io / Netlify — index.html auto-launches ./console/index.html?manifest=../game.pxz.\n3. Recommended viewport: ${res[0]}x${res[1]}.\n4. Upload via butler: butler push . <user>/<game>:html5\n`,
    { date: DETERMINISTIC_DATE }
  );
  return bundle;
}

/**
 * Packages a `.pxz` cartridge into a Desktop / Steam release configuration ZIP bundle.
 * @param {{ name: string, meta?: any, pxzBytes: any }} options - Options object.
 * @returns {JSZip}
 */
export function buildDesktopReleaseBundle({ name, meta = {}, pxzBytes }) {
  const bundle = new JSZip();
  const title = meta.title || name;
  const res = Array.isArray(meta.settings?.resolution) ? meta.settings.resolution : [1280, 720];

  bundle.file('assets/game.pxz', pxzBytes, {
    date: DETERMINISTIC_DATE,
    compression: 'DEFLATE',
  });
  bundle.file('steam_appid.txt', '480\n', { date: DETERMINISTIC_DATE });
  bundle.file(
    'release-config.json',
    JSON.stringify(
      {
        appId: `com.pixospritz.${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        productName: title,
        version: meta.version || '1.0.0',
        window: {
          width: res[0] || 1280,
          height: res[1] || 720,
          fullscreen: Boolean(meta.settings?.fullscreen),
        },
        bundledGame: 'assets/game.pxz',
        playerOnly: true,
        targets: {
          win: ['zip', 'nsis'],
          mac: ['zip', 'dmg'],
          linux: ['tar.gz', 'AppImage'],
        },
      },
      null,
      2
    ),
    { date: DETERMINISTIC_DATE }
  );
  bundle.file(
    'BUILD-DESKTOP.md',
    `# Desktop / Steam Release Guide (${title})\n\n1. Copy \`assets/game.pxz\` into \`packages/player-desktop/assets/game.pxz\`.\n2. Replace \`steam_appid.txt\` (480 is Spacewar test ID) with your Steam App ID.\n3. Build the slim Player-only desktop binary (no Studio included):\n   \`npm run tauri:build -w pixospritz-player-desktop\`\n4. Upload the generated portable archive to SteamPipe or itch.io.\n`,
    { date: DETERMINISTIC_DATE }
  );
  return bundle;
}

/**
 * Packages a `.pxz` cartridge into a self-hosted multiplayer server bundle
 * with Node/Docker `pixospritz-server` config, LAN join instructions, and `.gitignore`.
 * @param {{ name: string, meta?: any, pxzBytes: any, networkConfig?: any }} options
 * @returns {JSZip}
 */
export function buildSelfHostedMultiplayerBundle({
  name,
  meta = {},
  pxzBytes,
  networkConfig = null,
}) {
  const bundle = new JSZip();
  const title = meta.title || name;
  const net = {
    room: 'default',
    maxPlayers: 16,
    tickRate: 20,
    ...(meta.network || {}),
    ...(networkConfig || {}),
  };
  let port = 8080;
  try {
    if (net.url && /^wss?:\/\//i.test(net.url)) {
      const parsed = new URL(net.url);
      if (parsed.port) port = Number(parsed.port) || 8080;
    }
  } catch {
    port = 8080;
  }

  bundle.file('game.pxz', pxzBytes, { date: DETERMINISTIC_DATE, compression: 'DEFLATE' });
  bundle.file(
    'package.json',
    `${JSON.stringify(
      {
        name: `${name.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-server`,
        version: meta.version || '1.0.0',
        private: true,
        type: 'module',
        scripts: {
          start: 'node server.mjs',
        },
        dependencies: {
          'pixospritz-server': '^1.1.0',
        },
      },
      null,
      2
    )}\n`,
    { date: DETERMINISTIC_DATE }
  );
  bundle.file(
    'server.mjs',
    `import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import API from 'pixospritz-server/src/v2/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || ${port});
const ROOM = process.env.ROOM || ${JSON.stringify(String(net.room || 'default'))};
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || ${Number(net.maxPlayers) || 16});
const TICK_RATE = Number(process.env.TICK_RATE || ${Number(net.tickRate) || 20});

const cartridge = readFileSync(path.join(__dirname, 'game.pxz'));
const api = new API({ port: PORT, gameId: ${JSON.stringify(name)}, region: 'self-hosted' });

const baseHandler = api.httpHandler;
api.httpServer.removeAllListeners('request');
api.httpServer.on('request', (req, res) => {
  if (req.url === '/game.pxz') {
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(cartridge);
    return;
  }
  baseHandler(req, res);
});

api.listen();
const tickMs = Math.max(16, Math.round(1000 / Math.max(1, TICK_RATE)));
const timer = setInterval(() => api.processActionQueue(), tickMs);

console.log('[pixospritz] Self-hosted multiplayer gateway listening on port ' + PORT + ' (room=' + ROOM + ', maxPlayers=' + MAX_PLAYERS + ', tickRate=' + TICK_RATE + 'Hz)');

process.on('SIGTERM', async () => { clearInterval(timer); await api.shutdown(); process.exit(0); });
process.on('SIGINT', async () => { clearInterval(timer); await api.shutdown(); process.exit(0); });
`,
    { date: DETERMINISTIC_DATE }
  );
  bundle.file(
    'Dockerfile',
    `FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.mjs game.pxz ./
ENV PORT=${port}
ENV ROOM=${String(net.room || 'default')}
ENV MAX_PLAYERS=${Number(net.maxPlayers) || 16}
ENV TICK_RATE=${Number(net.tickRate) || 20}
EXPOSE ${port}
CMD ["node", "server.mjs"]
`,
    { date: DETERMINISTIC_DATE }
  );
  bundle.file(
    'docker-compose.yml',
    `services:
  pixospritz-server:
    build: .
    ports:
      - "${port}:${port}"
    environment:
      PORT: "${port}"
      ROOM: "${String(net.room || 'default')}"
      MAX_PLAYERS: "${Number(net.maxPlayers) || 16}"
      TICK_RATE: "${Number(net.tickRate) || 20}"
    restart: unless-stopped
`,
    { date: DETERMINISTIC_DATE }
  );
  bundle.file('.gitignore', 'node_modules/\n.env\n*.log\n.DS_Store\n', {
    date: DETERMINISTIC_DATE,
  });
  bundle.file(
    'README-SELF-HOST.md',
    `# Self-Hosted Multiplayer Bundle — ${title}

This bundle lets you run **${title}** 100% locally or on your own server with zero cloud lock-in.

## Option 1: Docker Compose (Recommended)
\`\`\`bash
docker compose up -d
\`\`\`

## Option 2: Node.js
\`\`\`bash
npm start
# Or launch the full PixoSpritz WebSocket relay:
npx pixospritz-server --port ${port}
\`\`\`

## LAN / QR Code Join
Share this URL with players on your LAN (replace \`localhost\` with your LAN IP):
\`http://<YOUR_LAN_IP>:${port}/?server=ws://<YOUR_LAN_IP>:${port}&room=${String(net.room || 'default')}\`

## Local Folder Git Sync
Unpack \`game.pxz\` (it is a standard ZIP archive) into a local folder to version-control your world with Git:
\`\`\`bash
mkdir -p project && unzip game.pxz -d project
cd project && git init && git add . && git commit -m "Initial cartridge import"
\`\`\`
Re-pack anytime with \`zip -r ../game.pxz .\` or open in PixoSpritz Studio.
`,
    { date: DETERMINISTIC_DATE }
  );
  return bundle;
}
