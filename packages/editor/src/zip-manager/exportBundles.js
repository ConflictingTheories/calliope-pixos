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
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #090b10; color: #e2e8f0; font-family: system-ui, sans-serif; display: grid; place-items: center; }
    iframe { width: 100%; height: 100%; border: 0; }
    .notice { max-width: 560px; padding: 24px; border: 1px solid #334155; border-radius: 12px; background: #0f172a; text-align: center; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  <div id="mount" class="notice">
    <h1>${safeTitle}</h1>
    <p>Serve alongside the built PixoSpritz Console assets with <code>?manifest=game.pxz</code> to launch automatically, or load the bundled cartridge directly.</p>
    <p><a href="./game.pxz" download="${escapeHtml(name)}.pxz" style="color:#38bdf8">Download ${escapeHtml(name)}.pxz</a></p>
  </div>
</body>
</html>
`,
    { date: DETERMINISTIC_DATE }
  );
  bundle.file(
    'README-ITCH.txt',
    `Standalone Web / itch.io Bundle (${title} v${meta.version || '1.0.0'})\n\n1. Copy the contents of packages/console/build into this folder.\n2. Serve over HTTP (Netlify / itch.io) or open Console with ?manifest=game.pxz.\n3. Recommended viewport: ${res[0]}x${res[1]}.\n4. Upload via butler: butler push . <user>/<game>:html5\n`,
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
    `# Desktop / Steam Release Guide (${title})\n\n1. Copy \`assets/game.pxz\` into \`packages/player-desktop/assets/game.pxz\`.\n2. Replace \`steam_appid.txt\` (480 is Spacewar test ID) with your Steam App ID.\n3. Build console & desktop targets:\n   \`npm run build:console && npm run dist -w pixospritz-player-desktop\`\n4. Upload the generated portable archive to SteamPipe or itch.io.\n`,
    { date: DETERMINISTIC_DATE }
  );
  return bundle;
}
