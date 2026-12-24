import { describe, it, expect } from 'vitest';
import {
  buildDesktopReleaseBundle,
  buildItchWebBundle,
  buildSelfHostedMultiplayerBundle,
} from '../exportBundles.js';
import { buildQrMatrix, renderQrSvg, renderQrSvgDataUri } from '../../shared/utils/qrSvg.js';

describe('exportBundles & QR SVG helper', () => {
  it('builds a self-hosted multiplayer bundle with Node, Docker, game.pxz, .gitignore, and guide', async () => {
    const pxzBytes = new Uint8Array([80, 75, 5, 6]);
    const zip = buildSelfHostedMultiplayerBundle({
      name: 'Lantern Plaza',
      meta: {
        title: 'Lantern Plaza MP',
        version: '1.2.0',
        network: { url: 'ws://localhost:9090', room: 'plaza-1', maxPlayers: 12, tickRate: 24 },
      },
      pxzBytes,
    });

    const names = Object.keys(zip.files);
    for (const req of [
      'game.pxz',
      'package.json',
      'server.mjs',
      'Dockerfile',
      'docker-compose.yml',
      '.gitignore',
      'README-SELF-HOST.md',
    ]) {
      expect(names).toContain(req);
    }

    const compose = await zip.file('docker-compose.yml').async('string');
    expect(compose).toContain('9090:9090');
    expect(compose).toContain('plaza-1');
    const pkg = JSON.parse(await zip.file('package.json').async('string'));
    expect(pkg.dependencies['pixospritz-server']).toBeTruthy();

    expect(Object.keys(buildItchWebBundle({ name: 'demo', pxzBytes }).files)).toContain(
      'index.html'
    );
    expect(Object.keys(buildDesktopReleaseBundle({ name: 'demo', pxzBytes }).files)).toContain(
      'release-config.json'
    );
  });

  it('generates a deterministic square QR matrix and SVG data URI', () => {
    const url = 'http://192.168.1.42:8080/console/?server=ws%3A%2F%2F192.168.1.42%3A8080&room=main';
    const matrix = buildQrMatrix(url);
    expect(matrix.length).toBeGreaterThanOrEqual(21);
    expect(matrix.every(row => row.length === matrix.length)).toBe(true);
    // Top-left finder corner must be dark
    expect(matrix[0][0]).toBe(true);
    expect(matrix[1][1]).toBe(false);
    expect(matrix[3][3]).toBe(true);

    const svg = renderQrSvg(url);
    expect(svg).toContain('<svg');
    expect(renderQrSvgDataUri(url)).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
  });
});
