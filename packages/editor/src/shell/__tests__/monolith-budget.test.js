import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EDITOR_SRC = path.resolve(__dirname, '../..');

function readEditorFile(relPath) {
  return fs.readFileSync(path.join(EDITOR_SRC, relPath), 'utf8');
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
    const src = readEditorFile('map-editor/UnifiedMapEditor.jsx');
    const lines = src.trimEnd().split('\n').length;

    expect(lines).toBeLessThanOrEqual(950);
    expect(src).toContain('useMapHistory');
    expect(src).not.toMatch(/\bhistoryRef\b/);
    expect(src).not.toMatch(/\bhistoryIndexRef\b/);

    for (const mod of [
      'mapWebGLRenderer',
      'useMapPackageAssets',
      'useMapBrushTools',
      'useMapEntities',
      'MapLayerInspector',
      'MapEntityInspector',
    ]) {
      expect(src).toContain(mod);
    }
  });
});
