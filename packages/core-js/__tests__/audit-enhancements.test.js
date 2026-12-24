import { describe, it, expect, vi } from 'vitest';
import LightManager from '../src/engine/core/render/lighting/LightManager.js';
import TransitionManager from '../src/engine/core/render/effects/TransitionManager.js';
import PortalManager from '../src/engine/core/scene/PortalManager.js';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import NetworkManager from '../src/engine/core/net/NetworkManager.js';
import { validateManifest } from '../../specs/src/validator.js';

describe('Codebase Audit Enhancements & Regressions', () => {
  it('validates union type arrays (number | string) in spritz manifests', () => {
    const manifest = {
      title: 'Test Game',
      version: '1.0.0',
      format: 'spritz',
      formatVersion: '1.2.0',
      initialZones: ['start'],
      theme: {
        borderRadius: 8,
        backdropBlur: '10px',
      },
    };
    const res = validateManifest(manifest);
    const typeErrors = res.issues.filter(i => i.code === 'wrong-type');
    expect(typeErrors).toHaveLength(0);
    expect(res.valid).toBe(true);
  });

  it('isolates LightManager instances per RenderManager and updates baseColor on updateLight', () => {
    const mkRm = () => ({
      engine: { gl: {} },
      shaderProgram: { maxLights: 8 },
    });
    const lm1 = new LightManager(mkRm());
    const lm2 = new LightManager(mkRm());
    expect(lm1).not.toBe(lm2);

    lm1.addLight('torch', [1, 2, 3], [1, 0.5, 0.2], undefined, undefined, 1, undefined, true, {
      speed: 0.2,
      amount: 0.1,
    });
    expect(Object.keys(lm2.lights)).toHaveLength(0);

    lm1.updateLight('torch', null, [0.2, 0.6, 1.0], undefined, undefined, 0);
    expect(lm1.lights.torch.baseColor).toEqual([0.2, 0.6, 1.0]);
    expect(lm1.lights.torch.density).toBe(0);
    lm1.dispose();
    expect(Object.keys(lm1.lights)).toHaveLength(0);
  });

  it('handles zero-duration transitions without NaN hang and disposes WebGL resources', async () => {
    const deletedBuffers = [];
    const deletedPrograms = [];
    const gl = {
      deleteBuffer: b => deletedBuffers.push(b),
      deleteProgram: p => deletedPrograms.push(p),
    };
    const tm = new TransitionManager({ engine: { gl, spritz: { loaded: false } } });
    let resolved = false;
    const p = tm.start({ effect: 'fade', direction: 'out', duration: 0 }).then(() => {
      resolved = true;
    });
    tm.update();
    await p;
    expect(resolved).toBe(true);
    expect(tm.isTransitioning).toBe(false);

    tm.transitionGL.fade = { program: 'prog1', buffer: 'buf1' };
    tm.dispose();
    expect(deletedBuffers).toEqual(['buf1']);
    expect(deletedPrograms).toEqual(['prog1']);
    expect(tm.transitionGL).toEqual({});
  });

  it('resolves PortalManager transitions, zones[] fallback, and spawn offsets', () => {
    const pm = new PortalManager({});
    pm.registerPortals('town_square', [
      {
        id: 'exit_to_overworld',
        pos: [10, 18, 0],
        zones: ['overworld_map'],
        targetPortal: 'portal_town',
        targetFacing: 'E',
        transition: { effect: 'fade', duration: 500 },
      },
    ]);
    pm.registerPortals('overworld_map', [
      {
        id: 'portal_town',
        pos: [5, 5, 0],
        zones: ['town_square'],
        targetPortal: 'exit_to_overworld',
      },
    ]);
    expect(pm.validate()).toEqual([]);
    const dest = pm.resolveDestination(pm.findPortal('town_square', 'exit_to_overworld'));
    expect(dest).toMatchObject({
      targetMap: 'overworld_map',
      x: 5,
      y: 6,
      facing: 'E',
      transition: { effect: 'fade', duration: 500 },
    });
  });

  it('runs PxcPlayer live in-scene cutscenes with @mode live, @sprite walk/face, and @goto branching', async () => {
    const guide = {
      id: 'guide',
      pos: { x: 11, y: 9, z: 0 },
      facing: 'S',
      anim: 'idle',
      setFacing(f) {
        this.facing = f;
      },
      playAnimation(a) {
        this.anim = a;
      },
    };
    const storeMap = new Map();
    const engine = {
      hud: {
        setBackdrop: vi.fn(),
        setCutouts: vi.fn(),
        clearTextboxCache: vi.fn(),
      },
      store: {
        set: (k, v) => storeMap.set(k, v),
        get: k => storeMap.get(k),
        has: k => storeMap.has(k),
      },
      spritz: {
        world: {
          currentZone: {
            getSpriteById: id => (id === 'guide' ? guide : null),
            getHeight: () => 0,
          },
        },
      },
    };
    const spoken = [];
    const player = new PxcPlayer(engine, {
      onDialogueShow: d => spoken.push(`${d.actor}: ${d.text}`),
    });
    player.callbacks.onChoiceShow = async () => 1; // Pick second option ("Review")
    player.setSpeed(0);
    player.setAutoAdvance(true, 1);

    const script = `
@mode live
@backdrop none
@sprite guide walk 10 13 [duration=10]
@sprite guide face S
? Go now -> go_now
? Review -> review_branch
@label go_now
Hero: Moving out.
@goto finish
@label review_branch
Guide: Check your gear before entering.
@do setFlag [name=reviewed,value=true]
@label finish
@end
`;

    await player.playCutscene(script);
    expect(guide.pos.x).toBe(10);
    expect(guide.pos.y).toBe(13);
    expect(guide.facing).toBe('S');
    expect(guide.anim).toBe('idle');
    expect(storeMap.get('reviewed')).toBe(true);
    expect(spoken).toEqual(['Guide: Check your gear before entering.']);
  });

  it('provides general-purpose multiplayer primitives on NetworkManager', () => {
    const emitted = [];
    const sent = [];
    const engine = {
      eventSystem: { emit: (evt, payload) => emitted.push([evt, payload]) },
      store: { set: vi.fn() },
    };
    const nm = new NetworkManager(engine);
    nm.send = (type, payload) => sent.push([type, payload]);

    const batch = nm.sendTurnCommit({ turn: 2, commands: [{ action: 'move' }] });
    expect(batch.type).toBe('turn-commit');
    expect(sent[0][0]).toBe('turn-commit');

    const vote = nm.sendVote('poll_1', 'yes', { weight: 2 });
    expect(vote).toMatchObject({ type: 'session-vote', topicId: 'poll_1', choice: 'yes' });

    const shared = nm.uploadSharedData('ghost_squads', { name: 'Alpha Team', members: ['u1'] });
    expect(shared.collection).toBe('ghost_squads');
    expect(shared.data.name).toBe('Alpha Team');

    nm.sendCustomEvent('raid_invite', { roomId: 'r42' });
    nm.handleMessage(
      JSON.stringify({
        type: 'custom-event',
        payload: { eventType: 'raid_invite', data: { roomId: 'r42' } },
      })
    );
    expect(emitted.some(([evt]) => evt === 'net:custom:raid_invite')).toBe(true);
  });
});
