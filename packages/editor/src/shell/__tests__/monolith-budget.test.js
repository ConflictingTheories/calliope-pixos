import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EDITOR_SRC = path.resolve(__dirname, '../..');
const CORE_JS_SRC = path.resolve(__dirname, '../../../../core-js/src');

function readEditorFile(relPath) {
  return fs.readFileSync(path.join(EDITOR_SRC, relPath), 'utf8');
}

function readCoreJsFile(relPath) {
  return fs.readFileSync(path.join(CORE_JS_SRC, relPath), 'utf8');
}

describe('Editor monolith size & state-count regression budgets (ED-01 & ED-02)', () => {
  it('keeps app.jsx under the ED-01 line and useState budget and delegates to the five controller hooks', () => {
    const src = readEditorFile('app.jsx');
    const lines = src.split('\n').length;
    const useStateCount = (src.match(/\buseState\s*\(/g) || []).length;

    expect(lines).toBeLessThan(900);
    expect(useStateCount).toBeLessThanOrEqual(10);

    for (const hook of [
      'useProjectLifecycle',
      'useWorkspaceTabs',
      'useModalManager',
      'usePlaytestSession',
      'useExportPipeline',
    ]) {
      expect(src).toContain(hook);
    }
  });

  it('keeps UnifiedMapEditor.jsx under the ED-02 line budget with single-source history and extracted modules', () => {
    const src = readEditorFile('tools/map-editor/UnifiedMapEditor.jsx');
    const docStateSrc = readEditorFile('tools/map-editor/hooks/useMapDocumentState.js');
    const rendererHookSrc = readEditorFile('tools/map-editor/hooks/useMapWebGLRenderer.js');
    const lines = src.trimEnd().split('\n').length;

    expect(lines).toBeLessThanOrEqual(800);
    expect(src).toContain('useMapDocumentState');
    expect(src).toContain('useMapWebGLRenderer');
    expect(docStateSrc).toContain('useMapHistory');
    expect(rendererHookSrc).toContain('mapWebGLRenderer');
    expect(src).not.toMatch(/\bhistoryRef\b/);
    expect(src).not.toMatch(/\bhistoryIndexRef\b/);
    expect(docStateSrc).not.toMatch(/\bhistoryRef\b/);
    expect(docStateSrc).not.toMatch(/\bhistoryIndexRef\b/);

    for (const mod of [
      'useMapDocumentState',
      'useMapWebGLRenderer',
      'useMapPackageAssets',
      'useMapBrushTools',
      'useMapEntities',
      'MapLayerInspector',
      'MapEntityInspector',
    ]) {
      expect(src).toContain(mod);
    }
  });

  it('enforces non-growing line budgets on legacy editor and core-js monoliths', () => {
    const budgets = [
      {
        label: 'useToolOpeners.jsx',
        read: () => readEditorFile('shell/useToolOpeners.jsx'),
        max: 1680,
      },
      {
        label: 'TilesetStudio.jsx',
        read: () => readEditorFile('tools/tileset-studio/TilesetStudio.jsx'),
        max: 900,
      },
      { label: 'zone.js', read: () => readCoreJsFile('engine/core/scene/Zone.js'), max: 1200 },
      {
        label: 'PxcPlayer.js',
        read: () => readCoreJsFile('engine/core/cutscene/PxcPlayer.js'),
        max: 1100,
      },
      {
        label: 'PixelVfxLibrary.js',
        read: () => readCoreJsFile('engine/core/vfx/PixelVfxLibrary.js'),
        max: 2290,
      },
    ];
    for (const b of budgets) {
      const lines = b.read().trimEnd().split('\n').length;
      expect(
        lines,
        `${b.label} exceeded monolith budget (${lines} > ${b.max})`
      ).toBeLessThanOrEqual(b.max);
    }
  });

  it('keeps extracted opener, cutscene handler, and zone modules compact (<= 600 lines)', () => {
    const modularFiles = [
      'cutscene/handlers/audioHandlers.js',
      'cutscene/handlers/cameraAtmosphereHandlers.js',
      'cutscene/handlers/dialogueHandlers.js',
      'cutscene/handlers/stageFlowHandlers.js',
      'scene/zone/ZoneData.js',
      'scene/zone/ZoneEntityManager.js',
      'scene/zone/ZoneRenderer.js',
    ].map(p => ({ label: p, src: readCoreJsFile(`engine/core/${p}`) }));

    for (const rel of [
      'shell/openers/cutsceneOpener.jsx',
      'shell/openers/mapOpener.jsx',
      'shell/openers/mediaOpeners.jsx',
      'shell/openers/modelPreviewOpener.jsx',
      'shell/openers/tilesetOpeners.jsx',
      'shell/openers/workspaceOpeners.jsx',
    ]) {
      modularFiles.push({ label: rel, src: readEditorFile(rel) });
    }

    for (const m of modularFiles) {
      const lines = m.src.trimEnd().split('\n').length;
      expect(lines, `${m.label} exceeded 600-line modular cap (${lines})`).toBeLessThanOrEqual(600);
    }
  });

  it('wires EngineContext into GLEngine for explicit service resolution', () => {
    const engineSrc = readCoreJsFile('engine/core/index.js');
    expect(engineSrc).toContain('new EngineContext(this)');
    expect(engineSrc).toContain('getContext()');
    const ctxSrc = readCoreJsFile('engine/core/EngineContext.js');
    expect(ctxSrc).toContain('export class EngineContext');
  });
});
