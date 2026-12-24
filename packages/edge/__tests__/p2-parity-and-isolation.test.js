// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';
import { constants } from 'pixospritz-specs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

function extractSwitchCases(filePath) {
  const src = fs.readFileSync(filePath, 'utf8');
  return new Set(Array.from(src.matchAll(/case\s+['"]([^'"]+)['"]\s*:/g), m => m[1]));
}

describe('P2 — Multiplayer Protocol Parity & Dedicated Console Origin Isolation', () => {
  it('verifies Edge ZoneRoomDO and self-hosted pixospritz-server implement 100% of coreZoneClientMessages', () => {
    const specMessages = constants.multiplayerProtocol.coreZoneClientMessages;
    expect(specMessages.length).toBeGreaterThanOrEqual(15);

    const edgeCases = extractSwitchCases(
      path.join(repoRoot, 'packages', 'edge', 'src', 'durable', 'ZoneRoomDO.js')
    );
    const serverCases = extractSwitchCases(
      path.join(repoRoot, 'packages', 'server', 'src', 'v2', 'api.js')
    );

    const missingInEdge = specMessages.filter(m => !edgeCases.has(m));
    const missingInServer = specMessages.filter(m => !serverCases.has(m));

    expect(missingInEdge).toEqual([]);
    expect(missingInServer).toEqual([]);
  });

  it('isolates dedicated HOSTS.console origin from account/creator APIs and routes root to Console', async () => {
    const consoleHost = ['console', 'pixospritz.test'].join('.');
    const consoleBase = ['https://', consoleHost].join('');
    const env = {
      HOSTS: JSON.stringify({ main: 'pixospritz.com', console: consoleHost }),
      ASSETS: {
        async fetch(req) {
          return new Response(`STATIC:${new URL(req.url).pathname}`, { status: 200 });
        },
      },
      DISABLE_RATE_LIMIT: '1',
    };

    const rootRes = await worker.fetch(new Request(`${consoleBase}/`), env);
    expect(rootRes.status).toBe(200);
    expect(await rootRes.text()).toBe('STATIC:/console/index.html');
    expect(rootRes.headers.get('content-security-policy')).not.toContain("'unsafe-eval'");

    const authBlocked = await worker.fetch(
      new Request(`${consoleBase}/api/auth/me`, { method: 'GET' }),
      env
    );
    expect(authBlocked.status).toBe(403);

    const creatorBlocked = await worker.fetch(
      new Request(`${consoleBase}/api/creator/dashboard`, { method: 'GET' }),
      env
    );
    expect(creatorBlocked.status).toBe(403);
  });
});
