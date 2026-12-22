import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, it, expect, vi } from 'vitest';
import { validateManifest } from '../../specs/src/validator.js';
import ZoneHandler from '../src/v2/zoneHandler.js';
import ClientManager from '../src/v2/clientManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_DIR = path.resolve(__dirname, '../../../demos/lantern-plaza-mp');

function createMockSocket() {
  return {
    readyState: 1,
    sent: [],
    send(raw) {
      this.sent.push(JSON.parse(raw));
    },
    close: vi.fn(),
  };
}

describe('Lantern Plaza Online multiplayer demo', () => {
  it('has a valid manifest with formalized network configuration', () => {
    const manifestPath = path.join(DEMO_DIR, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const report = validateManifest(manifest);

    expect(report.valid).toBe(true);
    expect(manifest.network?.enabled).toBe(true);
    expect(manifest.network?.authority).toBe('server');
    expect(manifest.initialZones).toContain('plaza_hub');
    expect(manifest.maps).toEqual(['plaza_hub', 'duel_courtyard']);
  });

  it('builds a complete lantern-plaza-mp.pxz archive', async () => {
    const pxzPath = path.join(DEMO_DIR, 'lantern-plaza-mp.pxz');
    expect(fs.existsSync(pxzPath)).toBe(true);

    const zip = await JSZip.loadAsync(fs.readFileSync(pxzPath));
    expect(zip.file('manifest.json')).toBeTruthy();
    expect(zip.file('maps/plaza_hub/map.json')).toBeTruthy();
    expect(zip.file('maps/duel_courtyard/map.json')).toBeTruthy();
    expect(zip.file('modes/multiplayer/setup.pxs')).toBeTruthy();
    expect(zip.file('modes/multiplayer/update.pxs')).toBeTruthy();
  });

  it('synchronizes two live clients across plaza_hub via ZoneHandler', () => {
    const cm = new ClientManager();
    const zh = new ZoneHandler(cm);
    const wsA = createMockSocket();
    const wsB = createMockSocket();

    const idA = 'player-a';
    const idB = 'player-b';
    cm.setClient(idA, { ws: wsA });
    cm.setClient(idB, { ws: wsB });

    try {
      zh.handleJoinZone(idA, {
        zoneId: 'plaza_hub',
        avatar: { x: 7, y: 7, z: 0, type: 'traveler' },
      });
      zh.handleJoinZone(idB, {
        zoneId: 'plaza_hub',
        avatar: { x: 8, y: 7, z: 0, type: 'traveler' },
      });

      const bJoined = wsB.sent.find(m => m.type === 'zone-joined');
      expect(bJoined?.payload?.zoneId).toBe('plaza_hub');
      expect(bJoined?.payload?.players?.length).toBe(1);
      expect(bJoined?.payload?.players?.[0]?.clientId).toBe(idA);

      const aSawJoin = wsA.sent.find(m => m.type === 'player-joined');
      expect(aSawJoin?.payload?.client?.clientId).toBe(idB);

      const res = zh.handleAvatarUpdate(idA, { x: 7.5, y: 7, z: 0, facing: 'E', anim: 'walk' });
      expect(res.accepted).toBe(true);

      const bSawDelta = wsB.sent.find(m => m.type === 'avatar-delta');
      expect(bSawDelta?.payload?.clientId).toBe(idA);
      expect(bSawDelta?.payload?.delta?.x).toBe(7.5);
    } finally {
      cm.destroy();
    }
  });
});
