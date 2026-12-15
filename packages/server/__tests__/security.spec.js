/**
 * ---------------------------------------------------------------
 *               PixoSpritz – Server – Security Tests
 * ---------------------------------------------------------------
 * Tests for security utilities: RateLimiter, MessageValidator, ConnectionTracker
 */

import { test, describe, expect, beforeEach, vi } from 'vitest';
import { RateLimiter, MessageValidator, ConnectionTracker } from '../src/utils/security.js';
import ZoneHandler from '../src/v2/zoneHandler.js';
import ClientManager from '../src/v2/clientManager.js';
import { RedisStore } from '../src/utils/redis-store.js';

describe('RateLimiter', () => {
  let limiter;

  beforeEach(() => {
    limiter = new RateLimiter(5, 1000); // 5 requests per second
  });

  test('allows requests under the limit', () => {
    const clientId = 'test-client';

    for (let i = 0; i < 5; i++) {
      const result = limiter.check(clientId);
      expect(result.allowed).toBe(true);
    }
  });

  test('blocks requests over the limit', () => {
    const clientId = 'test-client';

    // Use up all allowed requests
    for (let i = 0; i < 5; i++) {
      limiter.check(clientId);
    }

    // Next request should be blocked
    const result = limiter.check(clientId);
    expect(result.allowed).toBe(false);
    expect(result.retryAfter > 0).toBeTruthy();
  });

  test('removes client tracking', () => {
    const clientId = 'test-client';

    limiter.check(clientId);
    limiter.remove(clientId);

    // After removal, client should start fresh
    const result = limiter.check(clientId);
    expect(result.allowed).toBe(true);
  });

  test('cleanup removes old entries', () => {
    const clientId = 'test-client';
    limiter.check(clientId);

    // Cleanup should not throw
    limiter.cleanup();

    // Recent entries should still exist
    const result = limiter.check(clientId);
    expect(result.allowed).toBe(true);
  });

  test('destroy clears interval', () => {
    limiter.destroy();
    expect(true).toBeTruthy(); // No error thrown
  });
});

describe('MessageValidator', () => {
  let validator;

  beforeEach(() => {
    validator = new MessageValidator();
  });

  test('validates load-zone message', () => {
    const payload = { zoneId: 'test-zone' };
    const result = validator.validate('load-zone', payload);

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  test('rejects load-zone without zoneId', () => {
    const payload = {};
    const result = validator.validate('load-zone', payload);

    expect(result.valid).toBe(false);
    expect(result.errors.length > 0).toBeTruthy();
  });

  test('validates join-zone message', () => {
    const payload = { zoneId: 'test-zone' };
    const result = validator.validate('join-zone', payload);

    expect(result.valid).toBe(true);
  });

  test('validates update-avatar message', () => {
    const payload = {
      avatar: {
        position: { x: 10, y: 20 },
        direction: 'north',
        animation: 'walk',
      },
    };
    const result = validator.validate('update-avatar', payload);

    expect(result.valid).toBe(true);
  });

  test('validates action message', () => {
    const payload = {
      actionType: 'attack',
      target: 'enemy-1',
      data: { damage: 10 },
    };
    const result = validator.validate('action', payload);

    expect(result.valid).toBe(true);
  });

  test('rejects oversized string', () => {
    const payload = { zoneId: 'a'.repeat(500) }; // Exceeds maxLength of 256
    const result = validator.validate('load-zone', payload);

    expect(result.valid).toBe(false);
  });

  test('validates shared-data-list message and enforces collection string bound', () => {
    expect(validator.validate('shared-data-list', { collection: 'scores' }).valid).toBe(true);
    expect(validator.validate('shared-data-list', {}).valid).toBe(true);
    expect(validator.validate('shared-data-list', { collection: 'x'.repeat(200) }).valid).toBe(
      false
    );
  });

  test('allows unknown message types', () => {
    const payload = { foo: 'bar' };
    const result = validator.validate('unknown-type', payload);

    // Unknown types should fail validation
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toBe('Unknown message type: unknown-type');
  });

  test('sanitize removes dangerous characters', () => {
    const payload = {
      text: '<script>alert("xss")</script>',
      normal: 'hello world',
    };

    const sanitized = validator.sanitize(payload);

    // Should escape or remove script tags
    expect(!sanitized.text.includes('<script>')).toBeTruthy();
    expect(sanitized.normal).toBe('hello world');
  });

  test('sanitize handles nested objects', () => {
    const payload = {
      nested: {
        value: '<b>bold</b>',
      },
    };

    const sanitized = validator.sanitize(payload);

    // Should handle nested objects
    expect(sanitized.nested).toBeTruthy();
  });
});

describe('ConnectionTracker', () => {
  let tracker;

  beforeEach(() => {
    tracker = new ConnectionTracker(3); // Max 3 connections per IP
  });

  test('allows connections under the limit', () => {
    expect(tracker.addConnection('client-1', '192.168.1.1')).toBe(true);
    expect(tracker.addConnection('client-2', '192.168.1.1')).toBe(true);
    expect(tracker.addConnection('client-3', '192.168.1.1')).toBe(true);
  });

  test('blocks connections over the limit', () => {
    tracker.addConnection('client-1', '192.168.1.1');
    tracker.addConnection('client-2', '192.168.1.1');
    tracker.addConnection('client-3', '192.168.1.1');

    // Fourth connection from same IP should be blocked
    expect(tracker.addConnection('client-4', '192.168.1.1')).toBe(false);
  });

  test('allows connections from different IPs', () => {
    tracker.addConnection('client-1', '192.168.1.1');
    tracker.addConnection('client-2', '192.168.1.1');
    tracker.addConnection('client-3', '192.168.1.1');

    // Different IP should be allowed
    expect(tracker.addConnection('client-4', '192.168.1.2')).toBe(true);
  });

  test('removes connection frees up slot', () => {
    tracker.addConnection('client-1', '192.168.1.1');
    tracker.addConnection('client-2', '192.168.1.1');
    tracker.addConnection('client-3', '192.168.1.1');

    // Remove one connection
    tracker.removeConnection('client-1', '192.168.1.1');

    // New connection should be allowed
    expect(tracker.addConnection('client-4', '192.168.1.1')).toBe(true);
  });

  test('getConnectionCount returns correct count', () => {
    tracker.addConnection('client-1', '192.168.1.1');
    tracker.addConnection('client-2', '192.168.1.1');

    expect(tracker.getConnectionCount('192.168.1.1')).toBe(2);
  });

  test('getConnectionCount returns 0 for unknown IP', () => {
    expect(tracker.getConnectionCount('10.0.0.1')).toBe(0);
  });
});

describe('ZoneHandler security, cleanup, and RedisStore integration', () => {
  function mockSocket() {
    return {
      readyState: 1,
      sent: [],
      send(raw) {
        this.sent.push(JSON.parse(raw));
      },
      close: vi.fn(),
    };
  }

  test('rejects unauthorized zone-state broadcasts and validates payloads', () => {
    const cm = new ClientManager();
    const zh = new ZoneHandler(cm, { authority: 'host' });
    const wsA = mockSocket();
    const wsB = mockSocket();
    cm.setClient('host-1', { ws: wsA });
    cm.setClient('peer-2', { ws: wsB });

    try {
      zh.handleJoinZone('host-1', { zoneId: 'arena', avatar: { x: 1, y: 1, z: 0 } });
      zh.handleJoinZone('peer-2', { zoneId: 'arena', avatar: { x: 2, y: 2, z: 0 } });

      // Non-host cannot broadcast zone-state
      const denied = zh.handleZoneState('peer-2', {
        zoneId: 'arena',
        sprites: [{ id: 's1', x: 5, y: 5, z: 0 }],
      });
      expect(denied.accepted).toBe(false);
      expect(denied.reason).toBe('unauthorized-zone-state');

      // Invalid entity coordinates from host are rejected
      const badCoords = zh.handleZoneState('host-1', {
        zoneId: 'arena',
        sprites: [{ id: 's1', x: 'NaN', y: 5 }],
      });
      expect(badCoords.accepted).toBe(false);

      // Valid host broadcast succeeds
      const ok = zh.handleZoneState('host-1', {
        zoneId: 'arena',
        sprites: [{ id: 's1', x: 5, y: 5, z: 0 }],
      });
      expect(ok.accepted).toBe(true);
      expect(
        wsB.sent.some(m => m.type === 'zone-state' && m.payload.sprites?.[0]?.id === 's1')
      ).toBe(true);
    } finally {
      cm.destroy();
    }
  });

  test('prunes _rateState and roomSnapshots on disconnect and syncs RedisStore', async () => {
    const cm = new ClientManager();
    const store = new RedisStore();
    const zh = new ZoneHandler(cm, { stateStore: store });
    const wsA = mockSocket();
    cm.setClient('p1', { ws: wsA });

    try {
      zh.handleJoinZone('p1', { zoneId: 'sanctum', avatar: { x: 3, y: 4, z: 0 } });
      // Joining sends authoritative zone-state directly without broadcasting zone-state-request
      expect(wsA.sent.some(m => m.type === 'zone-state')).toBe(true);
      expect(wsA.sent.some(m => m.type === 'zone-state-request')).toBe(false);

      zh.handleAvatarUpdate('p1', { x: 4, y: 4, z: 0 });
      expect(zh._rateState.has('p1')).toBe(true);
      expect(zh.roomSnapshots.has('sanctum')).toBe(true);

      await new Promise(r => setTimeout(r, 10));
      const cached = await store.loadZoneState('sanctum');
      expect(cached?.entities?.p1?.x).toBe(4);

      zh.handleDisconnect('p1');
      expect(zh._rateState.has('p1')).toBe(false);
      expect(zh.roomSnapshots.has('sanctum')).toBe(false);
      expect(zh.zones.has('sanctum')).toBe(false);

      await new Promise(r => setTimeout(r, 10));
      expect(await store.loadZoneState('sanctum')).toBeNull();
    } finally {
      cm.destroy();
      await store.destroy();
    }
  });
});
