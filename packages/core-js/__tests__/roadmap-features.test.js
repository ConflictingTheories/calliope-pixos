import { describe, it, expect, vi } from 'vitest';
import JSZip from 'jszip';
import NetworkManager from '../src/engine/core/net/NetworkManager.js';
import SpritzPlayer from '../src/spritz/player.js';
import {
  parsePortalUri,
  formatPortalUri,
  validateUniverseManifest,
} from '../../specs/src/universe.js';
import SharedDataStore from '../../server/src/v2/sharedStore.js';

describe('Roadmap Enhancements', () => {
  it('enforces NetworkManager host allowlists and syncs shared data lists', () => {
    const emitted = [];
    const sent = [];
    const engine = {
      eventSystem: { emit: (evt, payload) => emitted.push([evt, payload]) },
      store: { set: vi.fn() },
    };
    const nm = new NetworkManager(engine);
    nm.send = (type, payload) => sent.push([type, payload]);

    nm.requestSharedData('ghost_squads', 10);
    expect(
      sent.some(([type, p]) => type === 'shared-data-list' && p.collection === 'ghost_squads')
    ).toBe(true);

    nm.handleMessage(
      JSON.stringify({
        type: 'shared-data-list',
        payload: {
          collection: 'ghost_squads',
          items: [{ id: '1', data: { name: 'Alpha Team' } }],
        },
      })
    );
    expect(emitted.some(([evt]) => evt === 'net:shared-data-list')).toBe(true);
    expect(nm.getSharedData('ghost_squads')).toHaveLength(1);

    expect(nm.isUrlAllowed('ws://relay.local/ws', ['relay.local'])).toBe(true);
    expect(nm.isUrlAllowed('ws://us.relay.local/ws', ['*.relay.local'])).toBe(true);
    expect(nm.isUrlAllowed('ws://other.local/ws', ['*.relay.local'])).toBe(false);
    expect(nm.isUrlAllowed('ws://any.local/ws', [])).toBe(true);
  });

  it('computes and verifies SHA-256 archive integrity digests in SpritzPlayer', async () => {
    const zip = new JSZip();
    zip.file(
      'manifest.json',
      JSON.stringify({
        title: 'Integrity Test',
        version: '1.0.0',
        format: 'pixozine',
        formatVersion: '1.1.0',
        initialZones: ['start'],
      })
    );
    zip.file(
      'maps/start/map.json',
      JSON.stringify({
        name: 'Start',
        tileset: 'default',
        bounds: [0, 0, 2, 2],
      })
    );
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const digest = await SpritzPlayer.computeArchiveDigest(bytes);
    expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/);

    const okReport = await SpritzPlayer.inspectArchive(bytes, { expectedSha256: digest });
    expect(okReport.sha256).toBe(digest);
    expect(okReport.issues.some(i => i.code === 'checksum-mismatch')).toBe(false);

    const badReport = await SpritzPlayer.inspectArchive(bytes, {
      expectedSha256: 'sha256:' + '0'.repeat(64),
    });
    expect(badReport.valid).toBe(false);
    expect(badReport.issues.some(i => i.code === 'checksum-mismatch')).toBe(true);
  });

  it('parses, formats, and validates federated universe portal URIs and manifests', () => {
    const parsed = parsePortalUri('pxz://starlight/harbor_town#north_gate');
    expect(parsed).toEqual({
      valid: true,
      universeId: 'starlight',
      worldId: 'harbor_town',
      portalId: 'north_gate',
    });
    expect(formatPortalUri(parsed)).toBe('pxz://starlight/harbor_town#north_gate');
    expect(parsePortalUri('http://localhost/not-a-portal').valid).toBe(false);

    const validUniverse = validateUniverseManifest({
      id: 'starlight',
      title: 'Starlight Archipelago',
      version: '1.0.0',
      worlds: [{ id: 'harbor_town', packageUrl: '/packages/harbor.pxz' }],
      portals: [
        { from: 'pxz://starlight/harbor_town#north_gate', to: 'pxz://starlight/citadel#south' },
      ],
    });
    expect(validUniverse.valid).toBe(true);

    const invalidUniverse = validateUniverseManifest({
      id: 'bad id!',
      worlds: [],
      portals: [{ from: 'invalid://uri', to: 'pxz://starlight/citadel' }],
    });
    expect(invalidUniverse.valid).toBe(false);
    expect(invalidUniverse.issues.length).toBeGreaterThan(0);
  });

  it('stores, caps, and lists asynchronous shared data in SharedDataStore', () => {
    const store = new SharedDataStore({ maxPerCollection: 2 });
    store.put('ghosts', { id: 'g1', data: { name: 'Runner A' } });
    store.put('ghosts', { id: 'g2', data: { name: 'Runner B' } });
    store.put('ghosts', { id: 'g3', data: { name: 'Runner C' } });

    const listed = store.list('ghosts');
    expect(listed).toHaveLength(2);
    expect(listed[0].id).toBe('g2');
    expect(listed[1].id).toBe('g3');
    expect(store.list('ghosts', 1)).toHaveLength(1);
    expect(store.list('ghosts', 1)[0].id).toBe('g3');
  });
});
