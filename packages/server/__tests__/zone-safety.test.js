import { describe, it, expect, vi } from 'vitest';
import ZoneHandler from '../src/v2/zoneHandler.js';

describe('ZoneHandler payload safety & destroy cleanup', () => {
  it('ignores load-zone and join-zone payloads missing a valid zoneId and clears maps on destroy', () => {
    const fakeClient = {
      id: 'c1',
      zoneId: null,
      avatar: null,
      isReady: () => true,
      getZoneId() {
        return this.zoneId;
      },
      setZoneId(z) {
        this.zoneId = z;
      },
      getAvatar() {
        return this.avatar;
      },
      setAvatar(a) {
        this.avatar = a;
      },
      sendMessage: vi.fn(),
    };
    const clientManager = {
      getClient: id => (id === 'c1' ? fakeClient : null),
      handleDisconnect: vi.fn(),
    };
    const handler = new ZoneHandler(clientManager);

    handler.handleLoadZone('c1', {});
    handler.handleJoinZone('c1', null);
    expect(handler.zones.size).toBe(0);

    handler.handleJoinZone('c1', { zoneId: 'town', avatar: { x: 1, y: 2, z: 0 } });
    expect(handler.zones.has('town')).toBe(true);
    expect(handler.zoneHosts.get('town')).toBe('c1');

    handler.destroy();
    expect(handler.zones.size).toBe(0);
    expect(handler.roomSnapshots.size).toBe(0);
    expect(handler.zoneHosts.size).toBe(0);
    expect(handler._rateState.size).toBe(0);
  });
});
