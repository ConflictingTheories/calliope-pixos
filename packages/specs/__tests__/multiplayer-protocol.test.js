import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MULTIPLAYER_PROTOCOL_VERSION,
  CORE_ZONE_CLIENT_MESSAGES,
  LOBBY_SESSION_CLIENT_MESSAGES,
  SERVER_EVENTS,
  isCoreZoneClientMessage,
  isLobbyOrSessionClientMessage,
  isKnownServerEvent,
  createProtocolEnvelope,
  computeAvatarDelta,
} from '../src/multiplayer-protocol.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..', '..', '..');

describe('Shared Multiplayer Wire Protocol (specs ↔ edge ↔ server)', () => {
  it('exposes canonical protocol version and message sets', () => {
    expect(MULTIPLAYER_PROTOCOL_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(isCoreZoneClientMessage('join-zone')).toBe(true);
    expect(isCoreZoneClientMessage('update-avatar')).toBe(true);
    expect(isCoreZoneClientMessage('unknown-op')).toBe(false);
    expect(isLobbyOrSessionClientMessage('create-lobby')).toBe(true);
    expect(isKnownServerEvent('avatar-delta')).toBe(true);
    expect(SERVER_EVENTS.length).toBeGreaterThan(10);
    expect(LOBBY_SESSION_CLIENT_MESSAGES.length).toBeGreaterThan(5);
  });

  it('builds canonical protocol envelopes', () => {
    const env = createProtocolEnvelope('avatar-delta', { playerId: 'p1', delta: { animFrame: 2 } });
    expect(env.type).toBe('avatar-delta');
    expect(env.protocolVersion).toBe(MULTIPLAYER_PROTOCOL_VERSION);
    expect(env.playerId).toBe('p1');
    expect(typeof env.timestamp).toBe('number');
  });

  it('computes minimal flat avatar deltas including anim, animFrame, state, and xyz', () => {
    const prev = { x: 1, y: 2, z: 0, facing: 'S', anim: 'idle', animFrame: 0, state: 'active' };
    expect(computeAvatarDelta(prev, { ...prev })).toEqual({});
    expect(computeAvatarDelta(null, prev)).toEqual(prev);

    const delta = computeAvatarDelta(prev, {
      x: 2,
      y: 2,
      z: 0,
      facing: 'S',
      anim: 'walk',
      animFrame: 3,
      state: 'active',
    });
    expect(delta).toEqual({
      x: 2,
      anim: 'walk',
      animFrame: 3,
    });
  });

  it('stays in 100% parity with Cloudflare Edge ZoneRoomDO handled cases', () => {
    const doSrc = readFileSync(
      resolve(repoRoot, 'packages/edge/src/durable/ZoneRoomDO.js'),
      'utf8'
    );
    const handled = new Set([...doSrc.matchAll(/case\s+['"]([a-z0-9_:-]+)['"]/g)].map(m => m[1]));
    for (const msg of CORE_ZONE_CLIENT_MESSAGES) {
      expect(handled.has(msg), `ZoneRoomDO missing core zone handler: ${msg}`).toBe(true);
    }
  });
});
