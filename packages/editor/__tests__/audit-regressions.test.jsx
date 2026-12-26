/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Toggle, InputNumber } from '@pixospritz/ui/studio';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange, options }) => (
    <textarea
      aria-label={options?.ariaLabel || 'Mock code editor'}
      value={value}
      onChange={e => onChange?.(e.target.value)}
    />
  ),
  loader: { config: vi.fn() },
}));

vi.mock('../src/monacoSetup.js', () => ({
  monaco: {
    languages: {
      register: vi.fn(),
      setMonarchTokensProvider: vi.fn(),
      setLanguageConfiguration: vi.fn(),
      registerCompletionItemProvider: vi.fn(),
      registerHoverProvider: vi.fn(),
      getLanguages: vi.fn(() => []),
    },
    editor: { defineTheme: vi.fn(), setTheme: vi.fn(), setModelMarkers: vi.fn() },
    MarkerSeverity: { Error: 8, Warning: 4, Info: 2, Hint: 1 },
  },
}));

import CharacterBuilderTool from '../src/tools/character-builder/CharacterBuilderTool.jsx';
import { buildAssetCatalog } from '../src/shell/useAssetCatalog.js';
import VFXSkillEditor from '../src/tools/vfx-skill-editor/VFXSkillEditor.jsx';
import GameDatabaseEditor from '../src/tools/game-database/GameDatabaseEditor.jsx';
import ModeEditor from '../src/tools/mode-editor/ModeEditor.jsx';
import { generateProceduralMap } from '../src/tools/ai-generator/services/proceduralGenerators.js';
import { resolveExtends } from '../src/shared/extendsUtils.js';

describe('Editor audit regression suite', () => {
  it('renders Toggle children label alongside switch control', () => {
    render(
      <Toggle checked onChange={() => {}}>
        Enable Shadows
      </Toggle>
    );
    expect(screen.getByText('Enable Shadows')).toBeTruthy();
    expect(screen.getByRole('checkbox')).toBeChecked();
  });

  it('handles non-numeric or undefined values gracefully in InputNumber', () => {
    const onChange = vi.fn();
    render(<InputNumber value={undefined} step={2} onChange={onChange} aria-label="Amount" />);
    const input = screen.getByRole('spinbutton', { name: 'Amount' });
    fireEvent.click(screen.getByRole('button', { name: '+' }));
    expect(onChange).toHaveBeenCalledWith(2);
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(0, expect.anything());
  });

  it('loads character data from @zip.js/zip.js FS directory tree in CharacterBuilderTool', async () => {
    const charJson = JSON.stringify({ id: 'aria', name: 'Aria', classId: 'mage', level: 3 });
    const fakeZipFs = {
      root: {
        children: [
          {
            name: 'characters',
            directory: true,
            children: [
              {
                name: 'aria.json',
                directory: false,
                getText: async () => charJson,
              },
            ],
          },
        ],
      },
    };

    render(<CharacterBuilderTool zip={fakeZipFs} filePath="characters/aria.json" />);
    await waitFor(() => {
      expect(screen.getByDisplayValue('Aria')).toBeTruthy();
    });
  });

  it('emits valid PixoSpritz cells, heights, default tileset, and bounds from generateProceduralMap', () => {
    const map = generateProceduralMap({ id: 'test_zone', width: 10, height: 10, theme: 'dungeon' });
    expect(map.bounds).toEqual([10, 10]);
    expect(map.tileset).toBe('default');
    expect(Array.isArray(map.cells)).toBe(true);
    expect(map.cells).toHaveLength(10);
    expect(map.cells[0]).toHaveLength(10);
    expect(map.heights).toHaveLength(10);
    expect(['WALL', 'FLOOR', 'WATER', 'CLIFF']).toContain(map.cells[0][0]);
  });

  it('resolves extends child-over-parent and skips circular extends safely', async () => {
    const configs = {
      base: { extends: ['child'], speed: 1, label: 'Parent', hp: 50 },
      child: { extends: ['base'], speed: 4, label: 'Child' },
    };
    const resolved = await resolveExtends(configs.child, async name => configs[name]);
    expect(resolved.speed).toBe(4);
    expect(resolved.label).toBe('Child');
    expect(resolved.hp).toBe(50);
    expect(resolved.extends).toBeUndefined();
  });

  it('organizes modes, characters, database tables, and vfx assets with cross-reference links in buildAssetCatalog', () => {
    const zipTree = {
      children: [
        { name: 'manifest.json', directory: false },
        {
          name: 'modes',
          directory: true,
          children: [
            {
              name: 'explore',
              directory: true,
              children: [
                { name: 'mode.json', directory: false },
                { name: 'setup.pxs', directory: false },
                { name: 'update.pxs', directory: false },
              ],
            },
          ],
        },
        {
          name: 'characters',
          directory: true,
          children: [{ name: 'squall.json', directory: false }],
        },
        {
          name: 'sprites',
          directory: true,
          children: [{ name: 'squall.json', directory: false }],
        },
        {
          name: 'data',
          directory: true,
          children: [{ name: 'skills.json', directory: false }],
        },
        {
          name: 'vfx',
          directory: true,
          children: [{ name: 'renzokuken.vfx.json', directory: false }],
        },
        {
          name: 'maps',
          directory: true,
          children: [
            {
              name: 'balamb_garden',
              directory: true,
              children: [{ name: 'map.json', directory: false }],
            },
          ],
        },
      ],
    };
    const { categories } = buildAssetCatalog(zipTree, {
      maps: ['balamb_garden'],
      modes: ['explore'],
    });
    const cats = new Map(categories.map(c => [c.key, c.items]));
    expect(cats.get('modes').some(i => i.path === 'modes/explore/mode.json')).toBe(true);
    expect(cats.get('characters').some(i => i.path === 'characters/squall.json')).toBe(true);
    expect(cats.get('database').some(i => i.path === 'data/skills.json')).toBe(true);
    expect(cats.get('vfx').some(i => i.path === 'vfx/renzokuken.vfx.json')).toBe(true);

    const exploreMode = cats.get('modes').find(i => i.path === 'modes/explore/mode.json');
    expect(exploreMode.managedBy.some(m => m.path === 'modes/explore/setup.pxs')).toBe(true);
    const skillsDb = cats.get('database').find(i => i.path === 'data/skills.json');
    expect(skillsDb.links.some(l => l.target === 'vfx/renzokuken.vfx.json')).toBe(true);
  });

  it('supports VFX file switching and Sprite cross-links in VFXSkillEditor', () => {
    const onOpenAsset = vi.fn();
    const onSelectVfxFile = vi.fn();
    render(
      <VFXSkillEditor
        documentPath="vfx/renzokuken.vfx.json"
        packageFiles={[
          'vfx/renzokuken.vfx.json',
          'vfx/hellfire.vfx.json',
          'sprites/squall.json',
          'data/skills.json',
        ]}
        onOpenAsset={onOpenAsset}
        onSelectVfxFile={onSelectVfxFile}
      />
    );
    fireEvent.change(screen.getByLabelText('Switch VFX file'), {
      target: { value: 'vfx/hellfire.vfx.json' },
    });
    expect(onSelectVfxFile).toHaveBeenCalledWith('vfx/hellfire.vfx.json');

    fireEvent.click(screen.getByRole('tab', { name: /Wiring & \.pxc/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /Skills DB/i })[0]);
    expect(onOpenAsset).toHaveBeenCalledWith('data/skills.json');
  });

  it('provides cross-reference datalist suggestions and Create & Open in GameDatabaseEditor', () => {
    const onCreateAsset = vi.fn();
    render(
      <GameDatabaseEditor
        filePath="data/skills.json"
        content={JSON.stringify([
          { id: 'renzokuken', name: 'Renzokuken', cutawayScript: 'cutscenes/missing.pxc' },
        ])}
        packageFiles={[
          'maps/balamb_garden/map.json',
          'vfx/renzokuken.vfx.json',
          'sprites/squall.json',
        ]}
        onCreateAsset={onCreateAsset}
      />
    );
    expect(
      document.getElementById('gamedb-list-mapId')?.querySelectorAll('option').length
    ).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create & Open' }));
    expect(onCreateAsset).toHaveBeenCalledWith(
      'cutscenes/missing.pxc',
      expect.objectContaining({ id: 'renzokuken' })
    );
  });

  it('switches modes and jumps to Script Editor from ModeEditor', () => {
    const onOpenInScriptEditor = vi.fn();
    const onOpenAsset = vi.fn();
    render(
      <ModeEditor
        embedded
        isOpen
        mode={{
          name: 'explore',
          setupPath: 'modes/explore/setup.pxs',
          updatePath: 'modes/explore/update.pxs',
        }}
        modes={[
          {
            name: 'explore',
            setupPath: 'modes/explore/setup.pxs',
            updatePath: 'modes/explore/update.pxs',
          },
          {
            name: 'battle',
            setupPath: 'modes/battle/setup.pxs',
            updatePath: 'modes/battle/update.pxs',
          },
        ]}
        readScript={async () => '-- script'}
        manifestMaps={['balamb_garden']}
        packageFiles={['triggers/sprite/quistis_brief.pxs']}
        onOpenInScriptEditor={onOpenInScriptEditor}
        onOpenAsset={onOpenAsset}
      />
    );
    const openBtns = screen.getAllByRole('button', { name: 'Open in Script Editor' });
    fireEvent.click(openBtns[0]);
    expect(onOpenInScriptEditor).toHaveBeenCalledWith('modes/explore/setup.pxs');

    fireEvent.click(screen.getByRole('button', { name: /balamb_garden/i }));
    expect(onOpenAsset).toHaveBeenCalledWith('maps/balamb_garden/map.json');
  });
});
