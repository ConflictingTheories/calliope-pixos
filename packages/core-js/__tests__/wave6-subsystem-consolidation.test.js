import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';
import GLEngine from '../src/engine/core/index.js';
import EngineContext from '../src/engine/core/EngineContext.js';
import CutsceneManager from '../src/engine/core/cutscene/CutsceneManager.js';
import TrophyManager from '../src/engine/core/trophies/TrophyManager.js';
import MenuManager from '../src/engine/core/ui/MenuManager.js';
import Zone from '../src/engine/core/scene/Zone.js';
import { openWorldZone } from '../src/engine/core/scene/worldZoneStack.js';
import { rehydrateRenderManagerContext } from '../src/engine/core/render/RenderContextRecovery.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

function walkSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Wave 6 — Subsystem Dispatch Consolidation & Anti-Patchwork Guards', () => {
  it('exposes canonical zip, world, script, zone, and cutscene facades on EngineContext & GLEngine', async () => {
    const zip = { file: vi.fn() };
    const runScript = vi.fn(async () => 'ok');
    const openZone = vi.fn(async () => ({ id: 'plaza' }));
    const world = { spritz: { zip }, runScript, openZone };
    const ctx = new EngineContext({ spritz: { world, zip } });

    expect(ctx.zip).toBe(zip);
    expect(ctx.world).toBe(world);

    const play = vi.fn(async () => {});
    const fakeEngine = {
      context: ctx,
      cutsceneManager: { play },
      getWorld: GLEngine.prototype.getWorld,
      getPackageZip: GLEngine.prototype.getPackageZip,
      runScript: GLEngine.prototype.runScript,
      openZone: GLEngine.prototype.openZone,
      playCutscene: GLEngine.prototype.playCutscene,
      playVfx: GLEngine.prototype.playVfx,
    };

    expect(fakeEngine.getWorld()).toBe(world);
    expect(fakeEngine.getPackageZip()).toBe(zip);
    expect(await fakeEngine.runScript('scripts/heal.pxs', { amount: 10 })).toBe('ok');
    expect(runScript).toHaveBeenCalledWith('scripts/heal.pxs', { amount: 10 });
    expect(await fakeEngine.openZone('plaza', { skipCache: true })).toEqual({ id: 'plaza' });
    expect(openZone).toHaveBeenCalledWith('plaza', { skipCache: true });
    await fakeEngine.playCutscene('cutscenes/intro.pxc');
    await fakeEngine.playVfx({ id: 'burst', tracks: [] });
    expect(play).toHaveBeenCalledWith('cutscenes/intro.pxc', {});
    expect(play).toHaveBeenCalledWith({ id: 'burst', tracks: [] });
  });

  it('routes CutsceneManager.play, setAutoAdvance, and setSpeed cleanly', async () => {
    const cm = new CutsceneManager({});
    const playVfxTimeline = vi.spyOn(cm, 'playVfxTimeline').mockResolvedValue(undefined);
    const playPxcFile = vi.spyOn(cm, 'playPxcFile').mockResolvedValue(undefined);
    const playPxc = vi.spyOn(cm, 'playPxc').mockResolvedValue(undefined);
    const setAutoAdvance = vi.fn();
    const setSpeed = vi.fn();
    cm.player.setAutoAdvance = setAutoAdvance;
    cm.player.setSpeed = setSpeed;

    await cm.play({ id: 'fx', tracks: [] });
    await cm.play('cutscenes/intro.pxc');
    await cm.play('@wait 10\n@end');
    cm.setAutoAdvance(true, 1200);
    cm.setSpeed(20);

    expect(playVfxTimeline).toHaveBeenCalledTimes(1);
    expect(playPxcFile).toHaveBeenCalledWith('cutscenes/intro.pxc', {});
    expect(playPxc).toHaveBeenCalledWith('@wait 10\n@end', {});
    expect(setAutoAdvance).toHaveBeenCalledWith(true, 1200);
    expect(setSpeed).toHaveBeenCalledWith(20);
  });

  it('exposes TrophyManager.getUnlockedIds()', () => {
    const storageMap = new Map();
    const storage = {
      getItem: k => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, v),
      removeItem: k => storageMap.delete(k),
    };
    const tm = new TrophyManager(null, { storage });
    tm.loadFromManifest({
      id: 'wave6-test',
      trophies: [
        { id: 't1', title: 'One' },
        { id: 't2', title: 'Two' },
      ],
    });
    expect(tm.getUnlockedIds()).toEqual([]);
    tm.unlock('t2');
    expect(tm.getUnlockedIds()).toEqual(['t2']);
  });

  it('rebuilds Zone meshes and reports them in rehydrateRenderManagerContext', () => {
    const deleteBuffer = vi.fn();
    const deleteVertexArray = vi.fn();
    const gl = {
      isContextLost: () => false,
      deleteBuffer,
      deleteVertexArray,
    };
    const vaoCache = new Map([['main', {}]]);
    const zone = new Zone('rebuild_test', {
      id: 'w',
      engine: { gl, renderManager: {} },
    });
    zone.bounds = [0, 0, 2, 2];
    zone.size = [2, 2];
    zone.tileset = {
      getTile: () => null,
      getWalkability: () => 15,
      tileSize: 16,
      sheetSize: [16, 16],
    };
    zone.cells = [];
    zone.chunks = [{ vao: {}, _vaoCache: vaoCache, vPos: {}, vTex: {} }];
    zone.tileOverlay = { dirty: false };

    zone.rebuildMeshes();
    expect(deleteVertexArray).toHaveBeenCalled();
    expect(deleteBuffer).toHaveBeenCalled();
    expect(vaoCache.size).toBe(0);
    expect(zone.tileOverlay.dirty).toBe(true);

    const rm = {
      engine: {
        gl,
        spritz: { world: { zoneList: [zone], currentZone: zone } },
        resourceManager: { textureCache: new Map() },
      },
      init: vi.fn(),
    };
    const res = rehydrateRenderManagerContext(rm);
    expect(res.ok).toBe(true);
    expect(res.zonesRebuilt).toBe(1);
  });

  it('dispatches MenuManager.executeItem and openWorldZone via canonical entry points', async () => {
    const runScript = vi.fn(async () => {});
    const playPxcFile = vi.fn(async () => {});
    const openZone = vi.fn(async () => ({ id: 'town' }));
    const world = { openZone, runScript };
    const engine = {
      getWorld: () => world,
      runScript,
      cutsceneManager: { playPxcFile },
    };
    const mm = new MenuManager(engine);

    mm.executeItem({ id: 'm1', action: 'load_map:town' });
    mm.executeItem({ id: 'm2', action: 'script:scripts/start.pxs' });
    mm.executeItem({ id: 'm3', action: 'cutscene:cutscenes/opening.pxc' });

    expect(openZone).toHaveBeenCalledWith('town', { remotely: true });
    expect(runScript).toHaveBeenCalledWith('scripts/start.pxs');
    expect(playPxcFile).toHaveBeenCalledWith('cutscenes/opening.pxc');

    const zipWorld = { spritz: { zip: { file: vi.fn() } }, loadZoneFromZip: vi.fn(async () => {}) };
    const plainWorld = { loadZone: vi.fn(async () => {}) };
    await openWorldZone(zipWorld, 'a');
    await openWorldZone(plainWorld, 'b', { skipCache: false, transition: null });
    expect(zipWorld.loadZoneFromZip).toHaveBeenCalledWith('a', zipWorld.spritz.zip);
    expect(plainWorld.loadZone).toHaveBeenCalledWith('b', false, false, null);
  });

  it('static anti-patchwork guard: zero banned phantom subsystem APIs in core-js or console src', () => {
    const bannedPatterns = [
      { label: 'scriptInterpreter', re: /\bscriptInterpreter\b/ },
      { label: 'scriptEngine', re: /\bscriptEngine\b/ },
      { label: 'executeFile', re: /\bexecuteFile\b/ },
      { label: 'runScriptFile', re: /\brunScriptFile\b/ },
      { label: 'cutscenePlayer', re: /\bcutscenePlayer\b/ },
      { label: 'activePlayer', re: /\bactivePlayer\b/ },
      { label: 'spritz?.interpreter', re: /spritz\?\.interpreter\b/ },
      { label: 'spritz.interpreter', re: /spritz\.interpreter\b/ },
      { label: 'zone.buildChunks', re: /\bzone\.buildChunks\b/ },
    ];
    const files = [
      ...walkSourceFiles(path.join(REPO_ROOT, 'packages/core-js/src')),
      ...walkSourceFiles(path.join(REPO_ROOT, 'packages/console/src')),
    ];
    const hits = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const p of bannedPatterns) {
        if (p.re.test(content)) {
          hits.push(`${path.relative(REPO_ROOT, file)}: ${p.label}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
