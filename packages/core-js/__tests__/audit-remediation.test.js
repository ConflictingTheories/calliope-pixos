import { describe, it, expect, vi, beforeEach } from 'vitest';
import PixoScriptInterpreter from '../src/engine/scripting/PixoScriptInterpreter.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import NetworkManager from '../src/engine/core/net/NetworkManager.js';
import PortalManager from '../src/engine/core/scene/PortalManager.js';
import BehaviorManager, { BUILT_IN_BEHAVIORS } from '../src/engine/core/scene/BehaviorManager.js';
import SaveManager from '../src/engine/core/persistence/SaveManager.js';
import { normalizePointerEvent } from '../src/engine/core/input/normalizePointerEvent.js';

describe('Core-JS Audit Remediation Regressions', () => {
  describe('CORE-01: Script capability policy & forbidden pattern enforcement', () => {
    it('enforces default-deny capabilities and blocks forbidden globals in package scripts', async () => {
      const interp = new PixoScriptInterpreter(null);
      const policy = interp.configurePolicy([], {});
      expect(policy.granted).not.toContain('net');
      expect(policy.granted).not.toContain('fs');
      expect(policy.granted).not.toContain('io');

      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(
        interp.run('local x = io.open("/etc/passwd")', 'scripts/evil.pxs')
      ).rejects.toThrow();
      errSpy.mockRestore();
    });
  });

  describe('CORE-02: Multi-instance isolation (no static singletons)', () => {
    it('keeps RenderManager instances isolated per engine', () => {
      const engineA = { name: 'A' };
      const engineB = { name: 'B' };
      const rmA = new RenderManager(engineA);
      const rmB = new RenderManager(engineB);
      expect(rmA).not.toBe(rmB);
      expect(rmA.engine).toBe(engineA);
      expect(rmB.engine).toBe(engineB);
      expect(RenderManager._instance).toBeUndefined();
    });
  });

  describe('CORE-05 & CORE-09: NetworkManager protocol handlers, tickRate throttle, and actionType', () => {
    it('handles avatar-delta, avatar-update-rejected, and error frames', () => {
      const emitted = [];
      const avatar = { pos: { x: 0, y: 0, z: 0 }, facing: 0 };
      const updateRemoteAvatar = vi.fn();
      const engine = {
        spritz: {
          world: {
            avatarManager: { avatar },
            updateRemoteAvatar,
          },
        },
        eventSystem: {
          emit: (ev, payload) => emitted.push({ ev, payload }),
        },
      };
      const net = new NetworkManager(engine);
      net.clientId = 'p1';

      net.handleMessage(
        JSON.stringify({
          type: 'avatar-delta',
          payload: { clientId: 'p2', delta: { x: 3, y: 4, z: 0 } },
        })
      );
      expect(updateRemoteAvatar).toHaveBeenCalledWith(
        'p2',
        expect.objectContaining({ x: 3, y: 4, z: 0 })
      );

      net.handleMessage(
        JSON.stringify({
          type: 'avatar-update-rejected',
          payload: { authoritative: { x: 1, y: 2, z: 0 }, reason: 'speed-hack' },
        })
      );
      expect(avatar.pos.x).toBe(1);
      expect(avatar.pos.y).toBe(2);
      expect(emitted.some(u => u.ev === 'net:avatar-rejected')).toBe(true);

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      net.handleMessage(
        JSON.stringify({
          type: 'error',
          payload: { code: 'RATE_LIMIT', message: 'slow down' },
        })
      );
      expect(emitted.some(u => u.ev === 'net:error')).toBe(true);
      warnSpy.mockRestore();
    });

    it('uses explicit actionType instead of minified constructor.name and throttles by tickRate', () => {
      const sent = [];
      const net = new NetworkManager({
        spritz: { manifest: { network: { tickRate: 10 } }, world: {} },
      });
      net.authority = 'server';
      net.isConnected = () => true;
      net.send = (type, payload) => sent.push({ type, payload });

      net.updateAvatarPosition({ id: 'p1', pos: { x: 1, y: 1, z: 0 } });
      net.updateAvatarPosition({ id: 'p1', pos: { x: 2, y: 2, z: 0 } });
      expect(sent.filter(m => m.type === 'update-avatar').length).toBe(1);

      net.sendAction(
        { actionType: 'InteractAction', params: { targetId: 'npc-1' } },
        { id: 'player-1' }
      );
      const actionMsg = sent.find(m => m.type === 'action');
      expect(actionMsg?.payload?.action).toBe('interactaction');
    });
  });

  describe('CORE-06: SaveManager metadata reset & checksum corruption rejection', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('resets slots to empty when gameId has no metadata and rejects corrupted saves', async () => {
      const sm = new SaveManager({
        spritz: { manifest: { id: 'game-empty' } },
        emit: vi.fn(),
      });
      sm.slots = [{ slotIndex: 1, timestamp: 123 }];

      sm.loadMetadata();
      expect(sm.slots).toEqual([]);

      localStorage.setItem(
        'pixospritz_save_game-empty_slot_1',
        JSON.stringify({
          slotId: 1,
          timestamp: Date.now(),
          checksum: 'deadbeef',
          data: { hp: 999 },
        })
      );
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const loaded = await sm.loadGame(1);
      expect(loaded).toBe(false);
      errSpy.mockRestore();
    });
  });

  describe('CORE-07: PortalManager defaultSpawn fallback & BehaviorManager wander/onExit', () => {
    it('returns null coordinates when targetPortal is omitted so §9 defaultSpawn applies', () => {
      const pm = new PortalManager({});
      const resolved = pm.resolveDestination({
        targetMap: 'town',
      });
      expect(resolved.targetMap).toBe('town');
      expect(resolved.x).toBeNull();
      expect(resolved.y).toBeNull();
    });

    it('implements wander movement and trigger onExit hook', () => {
      const bm = new BehaviorManager({});
      expect(BUILT_IN_BEHAVIORS.wander).toBeTruthy();
      expect(BUILT_IN_BEHAVIORS.trigger).toBeTruthy();

      const obj = { id: 'guard', pos: { x: 5, y: 5 } };
      BUILT_IN_BEHAVIORS.wander.onUpdate(
        obj,
        { radius: 3, speed: 1, pauseChance: 0, intervalMs: 150 },
        { now: 1000, random: () => 0.1 }
      );
      expect(obj.pos.x !== 5 || obj.pos.y !== 5).toBe(true);
      expect(bm.getBehavior('wander')).toBe(BUILT_IN_BEHAVIORS.wander);
    });
  });

  describe('CORE-10: Shared normalizePointerEvent helper', () => {
    it('maps client coordinates into logical canvas space', () => {
      const canvas = {
        width: 320,
        height: 240,
        getBoundingClientRect: () => ({ left: 10, top: 20, width: 640, height: 480 }),
      };
      const pt = normalizePointerEvent({ clientX: 330, clientY: 260 }, canvas);
      expect(pt.canvasX).toBe(160);
      expect(pt.canvasY).toBe(120);
    });
  });
});
