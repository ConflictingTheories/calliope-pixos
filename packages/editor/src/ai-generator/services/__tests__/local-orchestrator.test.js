import { describe, it, expect } from 'vitest';
import { Readable } from 'node:stream';
import {
  MODEL_CATALOG,
  TASK_DOMAINS,
  getModelsForTask,
  recommendSpecialistSuite,
} from '../model-catalog.js';
import { LocalModelManager } from '../local-model-manager.js';
import { runTool } from '../ai-tools.js';
import { AssetOrchestrator } from '../asset-orchestrator.js';
import {
  LocalRamGuard,
  createLocalAiServer,
} from '../../../../../../tools/local-ai/local-ai-server.mjs';

describe('<=16GB Local Specialist Model Catalog & RAM Manager', () => {
  it('recommends a full 13-domain suite whose peak active RAM stays well below 16 GB', () => {
    const suite = recommendSpecialistSuite({ ramGB: 16 }, 16);
    expect(suite.ramBudgetGB).toBe(16);
    expect(suite.peakActiveRamGB).toBeLessThanOrEqual(6.5);
    for (const domain of TASK_DOMAINS) {
      expect(suite.byTask[domain.id]).toBeDefined();
    }
    expect(getModelsForTask('code', 6).length).toBeGreaterThan(0);
    expect(MODEL_CATALOG.length).toBeGreaterThanOrEqual(20);
  });

  it('selects installed specialists and auto-unloads previous models over RAM budget', async () => {
    const mgr = new LocalModelManager({ ramBudgetGB: 12, autoUnload: true });
    const pick = mgr.selectModelForTask('story', {
      installedOllama: ['gemma3:4b', 'qwen2.5:3b'],
      ramBudgetGB: 12,
    });
    expect(pick.model).toBe('gemma3:4b');
    expect(pick.fallback).toBe(false);

    const unloaded = [];
    mgr.unloadOllamaModel = async tag => {
      unloaded.push(tag);
      return { ok: true };
    };

    await mgr.prepareForModel('llama3.1:8b', 'ollama');
    await mgr.prepareForModel('sdxl-turbo', 'sidecar');
    expect(unloaded).toContain('llama3.1:8b');
  });
});

describe('Offline Specialist AI Tools & AssetOrchestrator', () => {
  it('executes all new specialist tools offline without requiring network or API keys', async () => {
    const story = await runTool('generate_story_arc', {
      prompt: 'Fallen sky citadel',
      chapters: 2,
    });
    expect(story.ok).toBe(true);
    expect(story.result.story.chapters).toHaveLength(2);

    const dlg = await runTool('generate_dialogue', {
      prompt: 'Guarding the gate',
      speakers: ['Knight', 'Scout'],
      linesCount: 4,
    });
    expect(dlg.ok).toBe(true);
    expect(dlg.result.dialogue.lines).toHaveLength(4);

    const map = await runTool('generate_map_level', {
      description: 'mossy ancient dungeon',
      width: 12,
      height: 12,
    });
    expect(map.ok).toBe(true);
    expect(map.result.map.bounds).toEqual([12, 12]);

    const obj3d = await runTool('generate_3d_object', {
      description: 'crystal staff',
      kind: 'staff',
      name: 'crystal_staff',
    });
    expect(obj3d.ok).toBe(true);
    expect(obj3d.result.glbBytes).toBeInstanceOf(Uint8Array);
    expect(obj3d.result.modelPath).toBe('models/crystal_staff.glb');

    const overlay = await runTool('generate_overlay_sheet', {
      slot: 'hair',
      id: 'azure_bob',
      primaryColor: '#3b82f6',
    });
    expect(overlay.ok).toBe(true);
    expect(overlay.result.config.layerSlot).toBe('hair');

    const charBuild = await runTool('generate_character_build', {
      description: 'paladin protector',
      id: 'paladin_01',
      name: 'Seraphina',
    });
    expect(charBuild.ok).toBe(true);
    expect(charBuild.result.character.id).toBe('paladin_01');

    const sfx = await runTool('generate_sfx', { description: 'sword slash' });
    expect(sfx.ok).toBe(true);
    expect(sfx.result.wav.byteLength).toBeGreaterThan(44);

    const music = await runTool('generate_music', { description: 'town hub theme', bars: 2 });
    expect(music.ok).toBe(true);
    expect(music.result.wav.byteLength).toBeGreaterThan(44);

    const net = await runTool('generate_network_config', { description: 'coop RPG zones' });
    expect(net.ok).toBe(true);
    expect(net.result.config.syncChannels).toContain('sprite_appearance');

    const cfg = await runTool('generate_game_config', {
      kind: 'character-schema',
      preset: 'tactical-rpg',
    });
    expect(cfg.ok).toBe(true);
    expect(cfg.result.data.preset).toBe('tactical-rpg');
  });

  it('orchestrates generateForModality end-to-end offline', async () => {
    const orch = new AssetOrchestrator({});
    const mapRes = await orch.generateForModality('map', 'desert temple');
    expect(mapRes.success).toBe(true);
    expect(mapRes.assets[0].path).toMatch(/^maps\/.*\/map\.json$/);

    const sfxRes = await orch.generateForModality('sfx', 'critical hit');
    expect(sfxRes.success).toBe(true);
    expect(sfxRes.assets[0].type).toBe('audio');
  });
});

describe('Local AI Sidecar Server & LocalRamGuard', () => {
  it('enforces <=16GB RAM guard swaps and serves health/models/unload endpoints', async () => {
    const guard = new LocalRamGuard(16);
    expect(guard.canFit('qwen2.5:7b')).toBe(true);
    expect(guard.canFit('qwen2.5:14b')).toBe(false);
    guard.markActive('llama3.1:8b', 'ollama');
    expect(guard.needsSwap('sdxl-turbo')).toBe(true);

    const { requestHandler } = createLocalAiServer({
      maxRamGB: 16,
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({ models: [{ name: 'qwen2.5:3b' }] }),
      }),
    });

    const invoke = async (url, method = 'GET', body = null) => {
      const req = Readable.from(body ? [Buffer.from(body)] : []);
      req.method = method;
      req.url = url;
      req.headers = body ? { 'content-type': 'application/json' } : {};
      let status = 200;
      const chunks = [];
      const res = {
        writeHead(code) {
          status = code;
        },
        end(data) {
          if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
        },
      };
      await requestHandler(req, res);
      return {
        status,
        json: JSON.parse(Buffer.concat(chunks).toString('utf8')),
      };
    };

    const hRes = await invoke('/health');
    expect(hRes.status).toBe(200);
    expect(hRes.json.ramBudgetGB).toBe(16);

    const mRes = await invoke('/models');
    expect(mRes.status).toBe(200);
    expect(mRes.json.models.some(m => m.id === 'qwen2.5:3b' && m.installed)).toBe(true);

    const uRes = await invoke('/models/unload', 'POST', '{}');
    expect(uRes.status).toBe(200);
  });
});
