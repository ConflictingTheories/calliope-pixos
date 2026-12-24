import { describe, it, expect, vi } from 'vitest';
import AudioSystem, { REVERB_PRESETS } from '../src/engine/core/audio/AudioSystem.js';
import RenderStats from '../src/engine/core/render/RenderStats.js';
import RenderManager from '../src/engine/core/render/RenderManager.js';
import Zone from '../src/engine/core/scene/Zone.js';
import { buildZoneChunks } from '../src/engine/core/scene/zone/ZoneMeshBuilder.js';
import ModelObject from '../src/engine/core/resource/ModelObject.js';
import Sprite from '../src/engine/core/scene/Sprite.js';
import { createAudioBindings } from '../src/engine/scripting/bindings/audioBindings.js';
import { createZoneBindings } from '../src/engine/scripting/bindings/zoneBindings.js';

describe('Phase 5: Spatial/Reverb Audio, Surface Footsteps, Layer Toggles & Frame-Budget Profiler', () => {
  describe('AudioSystem reverb presets, reverb zones, and surface footsteps', () => {
    it('switches reverb presets and evaluates spatial reverb zones by priority and distance', () => {
      const audio = new AudioSystem({});
      expect(Object.keys(REVERB_PRESETS)).toEqual(
        expect.arrayContaining(['none', 'outdoor', 'room', 'hall', 'cavern', 'cathedral'])
      );

      expect(audio.setReverbPreset('cavern')).toBe(true);
      expect(audio.activeReverbPreset).toBe('cavern');
      expect(audio.setReverbPreset('nonexistent')).toBe(false);

      audio.addReverbZone('main_hall', { pos: [0, 0, 0], radius: 10, preset: 'hall', priority: 1 });
      audio.addReverbZone('inner_crypt', {
        pos: [2, 0, 0],
        radius: 4,
        preset: 'cathedral',
        priority: 2,
      });

      // Inside both -> higher priority 'inner_crypt' wins
      expect(audio.updateReverbZones(2, 0, 0)).toBe('cathedral');
      // Inside main_hall only
      expect(audio.updateReverbZones(8, 0, 0)).toBe('hall');
      // Outside all zones -> reverts to 'none'
      expect(audio.updateReverbZones(25, 25, 0)).toBe('none');

      expect(audio.removeReverbZone('inner_crypt')).toBe(true);
      audio.clearReverbZones();
      expect(audio.reverbZones.size).toBe(0);
    });

    it('routes surface-aware footsteps with pitch variation and default fallback', async () => {
      const audio = new AudioSystem({});
      const playSpy = vi.spyOn(audio, 'play').mockResolvedValue('sfx_1');
      audio.registerFootstepMap({
        stone: ['audio/sfx/step_stone_1.ogg', 'audio/sfx/step_stone_2.ogg'],
        default: 'audio/sfx/step_default.ogg',
      });

      const id = await audio.playFootstep('stone', { volume: 0.6, position: [3, 4, 0] });
      expect(id).toBe('sfx_1');
      expect(playSpy).toHaveBeenCalledWith(
        expect.stringMatching(/step_stone_[12]\.ogg/),
        expect.objectContaining({
          channel: 'sfx',
          volume: 0.6,
          position: [3, 4, 0],
          pitch: expect.any(Number),
        })
      );

      // Unknown surface falls back to 'default'
      await audio.playFootstep('lava');
      expect(playSpy).toHaveBeenLastCalledWith(
        'audio/sfx/step_default.ogg',
        expect.objectContaining({ channel: 'sfx' })
      );
    });

    it('exposes Phase 5 audio bindings (play_spatial_sfx, set_reverb, add_reverb_zone, play_footstep)', () => {
      const audioSystem = new AudioSystem({});
      const playSpy = vi.spyOn(audioSystem, 'play').mockResolvedValue('id_1');
      const bindings = createAudioBindings({
        engine: { audioSystem },
        toPlainVal: v => v,
      });

      bindings.play_spatial_sfx('audio/sfx/torch.ogg', [4, 5, 1], { volume: 0.8 });
      expect(playSpy).toHaveBeenCalledWith(
        'audio/sfx/torch.ogg',
        expect.objectContaining({ channel: 'sfx', volume: 0.8, position: [4, 5, 1] })
      );

      expect(bindings.set_reverb('hall')).toBe(true);
      expect(audioSystem.activeReverbPreset).toBe('hall');
      expect(
        bindings.add_reverb_zone('cave', { pos: [1, 2, 0], radius: 5, preset: 'cavern' })
      ).toBe(true);
      expect(audioSystem.reverbZones.size).toBe(1);
      expect(bindings.clear_reverb_zones()).toBe(true);
      expect(audioSystem.reverbZones.size).toBe(0);
    });
  });

  describe('Zone named layer toggles & PixoScript bindings', () => {
    it('toggles named biome/state layers cleanly', () => {
      const zone = new Zone('test_zone', { id: 'world_1', engine: {} });
      expect(zone.isLayerVisible('night_lanterns')).toBe(true);
      zone.setLayerVisible('night_lanterns', false);
      expect(zone.isLayerVisible('night_lanterns')).toBe(false);

      const bindings = createZoneBindings({
        engine: { spritz: { world: { currentZone: zone } } },
        envScope: { zone },
        toPlainVal: v => v,
        toLuaVal: v => v,
      });

      expect(bindings.is_layer_visible('night_lanterns')).toBe(false);
      expect(bindings.set_layer_visible('night_lanterns', true)).toBe(true);
      expect(bindings.is_layer_visible('night_lanterns')).toBe(true);
    });
  });

  describe('RenderStats frame-budget profiler & RenderManager shader precaching', () => {
    it('computes rolling avg/p95 frame times, FPS, over-budget counts, and chunk/draw counters', () => {
      const stats = new RenderStats({ budgetMs: 16.67, historySize: 10 });
      stats.trackDrawCall(12);
      stats.trackChunk(false);
      stats.trackChunk(false);
      stats.trackChunk(true);
      expect(stats.drawCalls).toBe(12);
      expect(stats.chunksRendered).toBe(2);
      expect(stats.chunksCulled).toBe(1);

      for (let i = 0; i < 8; i++) stats.recordFrame(10);
      stats.recordFrame(22); // over budget
      const report = stats.getFrameBudgetReport();
      expect(report.totalFrames).toBe(9);
      expect(report.overBudgetFrames).toBe(1);
      expect(report.p95FrameMs).toBe(22);
      expect(report.withinBudget).toBe(false);
      expect(report.fps).toBeGreaterThan(60);

      stats.resetFrame();
      expect(stats.drawCalls).toBe(0);
      expect(stats.chunksRendered).toBe(0);
      expect(stats.chunksCulled).toBe(0);
    });

    it('precaches named post-processing shaders and exposes getPerformanceReport', () => {
      const rm = new RenderManager({ viewport: { width: 800, height: 600 } });
      rm.effectManager = {
        getEffectProgram: vi.fn(name => ({ name })),
      };

      const warmed = rm.precacheShaders(['bloom', 'vignette', 'focalShift']);
      expect(warmed).toEqual(['bloom', 'vignette', 'focalShift']);
      expect(rm.effectManager.getEffectProgram).toHaveBeenCalledTimes(3);

      rm.recordFrameTime(12.5);
      const perf = rm.getPerformanceReport();
      expect(perf.frameBudget.lastFrameMs).toBe(12.5);
      expect(perf.frameBudget.withinBudget).toBe(true);
    });
  });

  describe('End-to-end hydration & chunk bounds integration', () => {
    it('hydrates swayWeight, sortLayer, and biome/state layers on ModelObject and Sprite', () => {
      const fakeZone = {
        getHeight: () => 0,
        tileset: { runWhenDefinitionLoaded: vi.fn() },
      };
      const fakeEngine = {
        gl: { DYNAMIC_DRAW: 35048 },
        resourceManager: {
          objHelper: { initBuffers: vi.fn() },
          loadTexture: vi.fn(() => ({ runWhenLoaded: vi.fn() })),
        },
        renderManager: { createBuffer: vi.fn(() => ({})) },
      };

      const obj = new ModelObject(fakeEngine);
      obj.onLoad({
        id: 'sway_pine',
        zone: fakeZone,
        pos: { x: 2, y: 3, z: 0 },
        swayWeight: 0.85,
        sortLayer: 'foreground',
        layer: 'foliage',
        biomeLayer: 'autumn',
        mesh: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0] },
      });
      expect(obj.swayWeight).toBe(0.85);
      expect(obj.sortLayer).toBe('foreground');
      expect(obj.layer).toBe('foliage');
      expect(obj.biomeLayer).toBe('autumn');

      const sp = new Sprite(fakeEngine);
      sp.src = 'sprites/guard.png';
      sp.sheetSize = [64, 64];
      sp.tileSize = [16, 16];
      sp.frames = { S: [[0, 0]] };
      sp.onLoad({
        id: 'night_guard',
        zone: fakeZone,
        pos: { x: 4, y: 5, z: 0 },
        sortLayer: 'character',
        swayWeight: 0.2,
        layer: 'night_npcs',
        biomeLayer: 'dusk',
      });
      expect(sp.layer).toBe('night_npcs');
      expect(sp.biomeLayer).toBe('dusk');
      expect(sp.swayWeight).toBe(0.2);
    });

    it('populates world-space center and radius on built zone chunks for radial streaming', () => {
      const mockZone = {
        size: [4, 4],
        bounds: [10, 20],
        cells: Array.from({ length: 16 }, () => [0, 'grass', 0]),
        tileset: {
          sheetSize: [64, 64],
          tileSize: 16,
          textures: { grass: [0, 0] },
          getTileVertices: (_, [wx, wy, z]) => [wx, wy, z, wx + 1, wy, z, wx + 1, wy + 1, z],
          getTileTexCoords: () => [0, 0, 0.25, 0, 0.25, 0.25],
        },
        engine: {
          gl: { STATIC_DRAW: 35044 },
          renderManager: {
            createBuffer: vi.fn(arr => ({ numItems: arr.length / 3 })),
          },
        },
      };

      const chunks = buildZoneChunks(mockZone);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].center).toEqual([12, 22]);
      expect(chunks[0].radius).toBeCloseTo(Math.hypot(2, 2), 5);
    });
  });
});
