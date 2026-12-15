// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import ZoneHandler from '../src/v2/zoneHandler.js';
import ClientManager from '../src/v2/clientManager.js';

describe('ZoneHandler avatar animFrame delta parity', () => {
  it('preserves and broadcasts animFrame changes in avatar-delta', () => {
    const cm = new ClientManager();
    const sentA = [];
    const sentB = [];
    cm.setClient('player-a', {
      ws: { readyState: 1, send: msg => sentA.push(JSON.parse(msg)) },
    });
    cm.setClient('player-b', {
      ws: { readyState: 1, send: msg => sentB.push(JSON.parse(msg)) },
    });

    const zh = new ZoneHandler(cm);
    zh.handleJoinZone('player-a', { zoneId: 'plaza', avatar: { x: 1, y: 2, z: 0, animFrame: 0 } });
    zh.handleJoinZone('player-b', { zoneId: 'plaza', avatar: { x: 3, y: 4, z: 0, animFrame: 0 } });
    sentB.length = 0;

    const res = zh.handleAvatarUpdate('player-a', { x: 1.5, y: 2, z: 0, animFrame: 3 });
    expect(res.accepted).toBe(true);
    expect(res.delta.animFrame).toBe(3);

    const deltaMsg = sentB.find(m => m.type === 'avatar-delta');
    expect(deltaMsg).toBeDefined();
    expect(deltaMsg.payload.delta.animFrame).toBe(3);

    zh.destroy();
    cm.destroy();
    vi.restoreAllMocks();
  });
});
