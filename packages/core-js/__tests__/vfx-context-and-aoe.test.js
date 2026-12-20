import { describe, it, expect, vi } from 'vitest';
import PxcPlayer from '../src/engine/core/cutscene/PxcPlayer.js';
import {
  createSeededRng,
  resolveVfxValue,
  resolveAoeCells,
  resolveVfxSpawnPoints,
} from '../src/engine/core/vfx/vfxContext.js';

describe('VFX Runtime Context, Expressions, Variations & AoE (Track 1B)', () => {
  it('resolves dynamic $tokens, rand(), and pick() deterministically', () => {
    const rng = createSeededRng(42);
    const ctx = {
      damage: 1850,
      heal: 620,
      isCrit: true,
      casterId: 'lyra',
      targetId: 'drake',
    };

    expect(resolveVfxValue('$damage', ctx, rng)).toBe(1850);
    expect(resolveVfxValue('+$heal', ctx, rng)).toBe('+620');
    expect(resolveVfxValue('$kind', ctx, rng)).toBe('crit');
    expect(resolveVfxValue('$caster', ctx, rng)).toBe('lyra');
    expect(resolveVfxValue('$target', ctx, rng)).toBe('drake');

    const rolled = resolveVfxValue('rand(100,200)', ctx, rng);
    expect(rolled).toBeGreaterThanOrEqual(100);
    expect(rolled).toBeLessThanOrEqual(200);

    const picked = resolveVfxValue('pick(fire,ice,thunder)', ctx, rng);
    expect(['fire', 'ice', 'thunder']).toContain(picked);
  });

  it('computes accurate AoE footprints across shapes', () => {
    const radius1 = resolveAoeCells({
      shape: 'radius',
      targetPos: { x: 4, y: 4 },
      radius: 1,
    });
    expect(radius1).toHaveLength(5);

    const ring2 = resolveAoeCells({
      shape: 'ring',
      targetPos: { x: 4, y: 4 },
      radius: 2,
    });
    expect(ring2.every(c => Math.abs(c.x - 4) + Math.abs(c.y - 4) === 2)).toBe(true);

    const cross2 = resolveAoeCells({
      shape: 'cross',
      targetPos: { x: 4, y: 4 },
      radius: 2,
    });
    expect(cross2).toHaveLength(9);

    const line3 = resolveAoeCells({
      shape: 'line',
      casterPos: { x: 2, y: 4 },
      targetPos: { x: 4, y: 4 },
      radius: 3,
    });
    expect(line3.map(c => c.x)).toEqual([4, 5, 6, 7]);
  });

  it('generates caster_to_target projectile trajectory steps with stagger', () => {
    const pts = resolveVfxSpawnPoints(
      { anchor: 'caster_to_target', steps: 4, stagger: 50 },
      { casterPos: { x: 1, y: 5, z: 1 }, targetPos: { x: 4, y: 5, z: 1 } },
      createSeededRng(7)
    );
    expect(pts).toHaveLength(4);
    expect(pts[0].x).toBeCloseTo(1, 2);
    expect(pts[3].x).toBeCloseTo(4, 2);
    expect(pts[3].delayMs).toBeGreaterThan(pts[0].delayMs);
  });

  it('executes dynamic $damage, $kind, pick(), and all_targets in PxcPlayer.playVfxTimeline', async () => {
    const playedVfx = [];
    const spawnedPopups = [];
    const engine = {
      playPixelVfx: (preset, opts) => playedVfx.push({ preset, opts }),
      renderManager: { emitParticles: vi.fn() },
      hud: {
        damagePopups: {
          spawn: (x, y, amount, opts) => spawnedPopups.push({ x, y, amount, opts }),
        },
      },
    };
    const player = new PxcPlayer(engine);
    const vfxDef = {
      id: 'nova_test',
      name: 'Nova Test',
      targeting: { anchor: 'target', aoeShape: 'cross', aoeRadius: 1, staggerMs: 0 },
      tracks: [
        {
          timeMs: 0,
          command: '@vfx',
          args: 'pick(fire,crimson_flame) [anchor=target] [aoe=cross] [radius=1] [stagger=0] [seed=random]',
        },
        { timeMs: 0, command: '@damage', args: '$damage [anchor=all_targets] [kind=$kind]' },
      ],
    };

    await player.playVfxTimeline(vfxDef, {
      casterPos: { x: 2, y: 5, z: 1 },
      targetPos: { x: 5, y: 5, z: 1 },
      damage: 2450,
      isCrit: true,
      targets: [
        { id: 't1', x: 5, y: 5, damage: 2450, isCrit: true },
        { id: 't2', x: 6, y: 5, damage: 1900, isCrit: false },
      ],
    });

    expect(playedVfx).toHaveLength(5); // cross radius 1 = 5 cells
    expect(['fire', 'crimson_flame']).toContain(playedVfx[0].preset);
    expect(spawnedPopups).toHaveLength(2);
    expect(spawnedPopups[0]).toMatchObject({ x: 5, y: 5, amount: 2450, opts: { type: 'crit' } });
    expect(spawnedPopups[1]).toMatchObject({ x: 6, y: 5, amount: 1900, opts: { type: 'damage' } });
  });
});
