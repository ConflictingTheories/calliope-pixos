import { describe, it, expect } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import { parsePxcScript } from '../src/engine/core/cutscene/PxcParser.js';
import {
  evaluateCutsceneStateAt,
  evaluateEasing,
  parseWaypointTokens,
  projectMapCoordsToStage,
  sampleMovementPath,
  unprojectStageToMapCoords,
} from '../src/engine/core/cutscene/PxcEvaluator.js';

describe('Cutscene Movement Scripting, Splines & Live FX Parity (Track 1A)', () => {
  it('samples Catmull-Rom movement paths with easing and preserves endpoints', () => {
    const pts = parseWaypointTokens(['(2,4)', '(6,8,1)', '(12,4,2)']);
    expect(pts).toHaveLength(3);
    expect(pts[1]).toEqual({ x: 6, y: 8, z: 1 });

    const start = sampleMovementPath(pts, 0, 'smoothstep');
    const mid = sampleMovementPath(pts, 0.5, 'smoothstep');
    const end = sampleMovementPath(pts, 1, 'smoothstep');

    expect(start.x).toBeCloseTo(2, 3);
    expect(start.y).toBeCloseTo(4, 3);
    expect(mid.x).toBeCloseTo(6, 2);
    expect(mid.y).toBeCloseTo(8, 2);
    expect(end.x).toBeCloseTo(12, 3);
    expect(end.y).toBeCloseTo(4, 3);
    expect(end.z).toBeCloseTo(2, 3);

    expect(evaluateEasing(0.5, 'linear')).toBe(0.5);
    expect(evaluateEasing(0.5, 'quadIn')).toBe(0.25);
    expect(evaluateEasing(0.5, 'quadOut')).toBe(0.75);
  });

  it('round-trips map <-> stage coordinate projection cleanly', () => {
    const stage = projectMapCoordsToStage(10, 8, 20, 16);
    const back = unprojectStageToMapCoords(stage.x, stage.y, 20, 16);
    expect(back.x).toBeCloseTo(10, 1);
    expect(back.y).toBeCloseTo(8, 1);
  });

  it('executes @sprite path and lookAt movement in PxcPlayer', async () => {
    const hero = {
      pos: { x: 2, y: 2, z: 0 },
      facing: 'S',
      anims: [],
      setFacing(dir) {
        this.facing = dir;
      },
      playAnimation(name) {
        this.anims.push(name);
      },
    };
    const npc = { pos: { x: 10, y: 2, z: 0 } };
    const engine = {
      spritz: {
        world: {
          currentZone: {
            getSpriteById: id => (id === 'hero' ? hero : id === 'npc' ? npc : null),
            getHeight: (x, y) => Math.round((x + y) * 0.1 * 10) / 10,
          },
        },
      },
    };
    const player = new PxcPlayer(engine);
    await player.playCutscene(`
@mode live
@sprite hero path (2,2) (6,4) (10,6) [duration=64,ease=smoothstep,lookAt=npc]
@end
`);
    expect(hero.pos.x).toBeCloseTo(10, 2);
    expect(hero.pos.y).toBeCloseTo(6, 2);
    expect(hero.pos.z).toBeCloseTo(1.6, 1);
    expect(hero.anims[0]).toBe('walk');
    expect(hero.anims[hero.anims.length - 1]).toBe('idle');
  });

  it('deterministically evaluates paths, camera rails, atmosphere, post-FX, and lights', () => {
    const script = `
@mode live
@atmosphere dusk
@fog [color=#1e293b,near=6,far=24]
@skybox twilight
@bloom [intensity=0.9,threshold=0.6]
@focal [y=0.45,blur=2.2]
@light add lantern_1 [pos=8,6,2,color=#fbbf24,intensity=1.4]
@effect sepia [intensity=0.5]
@sprite hero path (2,4) (6,6) (12,8) [duration=900,ease=quadOut]
@camera rail (4,4,0) (10,6,0) (14,8,0) [duration=1200]
@end
`;
    const events = parsePxcScript(script);
    const state = evaluateCutsceneStateAt(events, events.length - 1, {
      mapWidth: 20,
      mapHeight: 16,
    });

    expect(state.mode).toBe('live');
    expect(state.atmosphere.preset).toBe('dusk');
    expect(state.atmosphere.skybox).toBe('twilight');
    expect(state.atmosphere.fogEnabled).toBe(true);
    expect(state.atmosphere.fogNear).toBe(6);
    expect(state.postProcessing.bloom.enabled).toBe(true);
    expect(state.postProcessing.bloom.intensity).toBe(0.9);
    expect(state.postProcessing.focal.enabled).toBe(true);
    expect(state.postProcessing.effects.sepia).toBeTruthy();
    expect(state.lights).toHaveLength(1);
    expect(state.lights[0].id).toBe('lantern_1');
    expect(state.actorPaths.hero.waypoints).toHaveLength(3);
    expect(state.actors.hero.mapX).toBe(12);
    expect(state.actors.hero.mapY).toBe(8);
    expect(state.cameraRail.waypoints).toHaveLength(3);
    expect(state.camera.focusX).toBe(14);
    expect(state.camera.focusY).toBe(8);
  });
});
