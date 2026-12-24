import { describe, it, expect, vi } from 'vitest';
import {
  classifyHmrPath,
  notifyPlaytestHmr,
  applyPlaytestHmrPatch,
} from '../../playtest/playtestHmr.js';
import { setPlaytestActive } from '../../playtest/playtestState.js';
import { FolderFileSystem, sanitizeFolderRelPath } from '../project/folderFsAdapter.js';
import {
  normalizePrefab,
  instantiatePrefab,
  syncPrefabInstances,
} from '../prefabs/prefabRegistry.js';
import {
  TIMELINE_LANES,
  buildCutsceneTimeline,
  findEventIndexAtTime,
} from '../../tools/cutscene-tool/model/cutsceneTimelineModel.js';
import { SaveCoordinator } from '../project/saveCoordinator.js';

function createMockDirectoryHandle(name = 'demo-project', initialTree = {}) {
  const entries = new Map();
  for (const [k, v] of Object.entries(initialTree)) {
    if (typeof v === 'string' || v instanceof Uint8Array) {
      const bytes = typeof v === 'string' ? new TextEncoder().encode(v) : v;
      entries.set(k, {
        kind: 'file',
        name: k,
        async getFile() {
          return {
            async arrayBuffer() {
              return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            },
          };
        },
        async createWritable() {
          return {
            async write(data) {
              const next =
                typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
              entries.set(k, {
                kind: 'file',
                name: k,
                async getFile() {
                  return {
                    async arrayBuffer() {
                      return next.buffer.slice(next.byteOffset, next.byteOffset + next.byteLength);
                    },
                  };
                },
                createWritable: this.createWritable,
              });
            },
            async close() {},
          };
        },
      });
    } else if (v && typeof v === 'object') {
      entries.set(k, createMockDirectoryHandle(k, v));
    }
  }

  return {
    kind: 'directory',
    name,
    entries: async function* () {
      for (const pair of entries.entries()) yield pair;
    },
    async getDirectoryHandle(subName, { create = false } = {}) {
      if (!entries.has(subName)) {
        if (!create) throw new Error(`Directory not found: ${subName}`);
        entries.set(subName, createMockDirectoryHandle(subName, {}));
      }
      return entries.get(subName);
    },
    async getFileHandle(fileName, { create = false } = {}) {
      if (!entries.has(fileName)) {
        if (!create) throw new Error(`File not found: ${fileName}`);
        let stored = new Uint8Array(0);
        entries.set(fileName, {
          kind: 'file',
          name: fileName,
          async getFile() {
            return {
              async arrayBuffer() {
                return stored.buffer.slice(
                  stored.byteOffset,
                  stored.byteOffset + stored.byteLength
                );
              },
            };
          },
          async createWritable() {
            return {
              async write(data) {
                stored =
                  typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
              },
              async close() {},
            };
          },
        });
      }
      return entries.get(fileName);
    },
    async removeEntry(entryName) {
      entries.delete(entryName);
    },
  };
}

describe('Studio Editor AAA Improvements', () => {
  describe('1. Live Playtest HMR Bridge', () => {
    it('classifies scripts, shaders, cutscenes, maps, and data files accurately', () => {
      expect(classifyHmrPath('scripts/ai.pxs')).toBe('script');
      expect(classifyHmrPath('shaders/water.pxsl')).toBe('shader');
      expect(classifyHmrPath('cutscenes/intro.pxc')).toBe('cutscene');
      expect(classifyHmrPath('maps/town/map.json')).toBe('map');
      expect(classifyHmrPath('data/items.json')).toBe('data');
    });

    it('hot-patches scripts, shaders, and map atmosphere into a live engine without reset', async () => {
      const files = new Map();
      const rtZip = { file: (p, c) => files.set(p, c) };
      const registerScript = vi.fn();
      const loadScripts = vi.fn();
      const registerCustomShader = vi.fn();
      const applyAtmosphere = vi.fn();
      const emit = vi.fn();

      const engine = {
        _callbackManager: { emit },
        spritz: {
          interpreter: { registerScript },
          world: { currentZone: { id: 'town', loadScripts, applyAtmosphere } },
        },
        renderManager: {
          effectManager: { registerCustomShader },
        },
      };

      const sRes = await applyPlaytestHmrPatch(engine, rtZip, 'scripts/hero.pxs', 'return 42');
      expect(sRes.ok).toBe(true);
      expect(registerScript).toHaveBeenCalledWith('scripts/hero.pxs', 'return 42');
      expect(loadScripts).toHaveBeenCalledWith(true);

      const shRes = await applyPlaytestHmrPatch(
        engine,
        rtZip,
        'shaders/glow.pxsl',
        'void main(){}'
      );
      expect(shRes.ok).toBe(true);
      expect(registerCustomShader).toHaveBeenCalledWith('glow', 'void main(){}');

      const mapRes = await applyPlaytestHmrPatch(
        engine,
        rtZip,
        'maps/town/map.json',
        JSON.stringify({ atmosphere: { preset: 'dusk' } })
      );
      expect(mapRes.ok).toBe(true);
      expect(applyAtmosphere).toHaveBeenCalledWith({ preset: 'dusk' });
    });

    it('dispatches pixos:hot-reload-file only while playtest is active', () => {
      const listener = vi.fn();
      window.addEventListener('pixos:hot-reload-file', listener);
      setPlaytestActive(false);
      expect(notifyPlaytestHmr('scripts/a.pxs', 'return 1')).toBe(false);
      setPlaytestActive(true);
      expect(notifyPlaytestHmr('scripts/a.pxs', 'return 1')).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      setPlaytestActive(false);
      window.removeEventListener('pixos:hot-reload-file', listener);
    });
  });

  describe('2. Exploded Folder Project Backend (Git-Ready)', () => {
    it('rejects path traversal segments', () => {
      expect(() => sanitizeFolderRelPath('../secrets.txt')).toThrow();
      expect(sanitizeFolderRelPath('/maps/town/map.json')).toBe('maps/town/map.json');
    });

    it('imports, edits, deletes, and packs a deterministic .pxz from a directory handle', async () => {
      const dir = createMockDirectoryHandle('my-rpg', {
        '.git': { HEAD: 'ref: refs/heads/main' },
        'manifest.json': JSON.stringify({ name: 'My RPG', version: '1.0.0' }),
        maps: { town: { 'map.json': '{"id":"town"}' } },
      });

      const ffs = new FolderFileSystem();
      await ffs.importFromDirectoryHandle(dir);
      expect(ffs.find('.git/HEAD')).toBeNull(); // ignores .git
      expect(ffs.find('manifest.json')).not.toBeNull();
      expect(await ffs.find('maps/town/map.json').getText()).toBe('{"id":"town"}');

      await ffs.writeFileToDisk('scripts/init.pxs', 'return true');
      expect(await ffs.find('scripts/init.pxs').getText()).toBe('return true');

      const pxzBytes = await ffs.exportUint8Array();
      expect(pxzBytes[0]).toBe(0x50); // ZIP 'PK'
      expect(pxzBytes[1]).toBe(0x4b);

      await ffs.deleteFileFromDisk('scripts/init.pxs');
      expect(ffs.find('scripts/init.pxs')).toBeNull();
    });
  });

  describe('3. Reusable Entity Prefab / Blueprint Registry', () => {
    it('instantiates a multi-component prefab and propagates updates while preserving overrides', () => {
      const torchV1 = normalizePrefab({
        id: 'torch_sconce',
        name: 'Torch Sconce',
        version: 1,
        sprite: { type: 'props/torch', scale: 1.0 },
        light: { color: [1, 0.7, 0.3], density: 0.4, offset: [0.5, 0.5, 0.9] },
        emitter: { preset: 'fire', rate: 6 },
        scripts: { onInteract: 'triggers/toggle_torch.pxs' },
      });

      const inst = instantiatePrefab(torchV1, {
        instanceId: 'torch_gate',
        x: 4,
        y: 6,
        z: 1,
        overrides: { sprite: { scale: 1.5 } },
      });
      expect(inst.sprite.pos).toEqual([4, 6, 1]);
      expect(inst.sprite.scale).toBe(1.5);
      expect(inst.light.position).toEqual([4.5, 6.5, 1.9]);
      expect(inst.emitter.id).toBe('torch_gate_emitter');

      const mapDoc = {
        sprites: [inst.sprite],
        lights: [inst.light],
        emitters: [inst.emitter],
      };

      const torchV2 = {
        ...torchV1,
        version: 2,
        sprite: { type: 'props/torch_hd', scale: 1.0 },
        light: { color: [1, 0.85, 0.4], density: 0.65, offset: [0.5, 0.5, 0.9] },
      };

      const { mapDoc: synced, updatedCount } = syncPrefabInstances(mapDoc, [torchV2]);
      expect(updatedCount).toBe(3);
      expect(synced.sprites[0].type).toBe('props/torch_hd');
      expect(synced.sprites[0].scale).toBe(1.5); // instance override preserved!
      expect(synced.sprites[0].prefabVersion).toBe(2);
      expect(synced.lights[0].density).toBe(0.65);
    });
  });

  describe('4. SpritzCut Multi-Track Timeline Model', () => {
    it('maps AST events into synchronized lanes and scrubs by timestamp', () => {
      const events = [
        { type: 'camera', subcmd: 'pan', duration: 400 },
        { type: 'vfx', preset: 'spark' },
        { type: 'dialogue', actor: 'Aria', text: 'The crystal awakens!' },
        { type: 'transition', effect: 'bayer_fade', options: { duration: 500 } },
      ];
      const timeline = buildCutsceneTimeline(events);
      expect(TIMELINE_LANES.length).toBe(6);
      expect(timeline.lanes.camera.length).toBe(1);
      expect(timeline.lanes.vfx.length).toBe(1);
      expect(timeline.lanes.dialogue.length).toBe(1);
      expect(timeline.totalMs).toBeGreaterThan(1000);

      expect(findEventIndexAtTime(timeline, 0)).toBe(0);
      expect(findEventIndexAtTime(timeline, timeline.clips[2].startMs + 50)).toBe(2);
      expect(findEventIndexAtTime(timeline, timeline.totalMs)).toBe(3);
    });
  });

  describe('5. SaveCoordinator writeDirect Validation Parity', () => {
    it('rejects invalid JSON on writeDirect when registry tracks the document kind', async () => {
      const store = {
        getDocument: () => null,
        markSaveError: vi.fn(),
        markConflict: vi.fn(),
        revisionCounter: 1,
      };
      const repository = { write: vi.fn() };
      const registry = {
        resolveKind: opts => {
          const p = typeof opts === 'string' ? opts : opts?.path || '';
          return p.endsWith('.json') ? 'map' : null;
        },
        validateDocument: () => [],
      };
      const coord = new SaveCoordinator({ store, repository, registry });
      const res = await coord.writeDirect('maps/town/map.json', '{ invalid json');
      expect(res.ok).toBe(false);
      expect(repository.write).not.toHaveBeenCalled();
    });
  });
});
