/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TOOLS_WITH_OWN_INSPECTOR } from '../perspectives.js';
import { MapToolbar } from '../../tools/map-editor/panels/MapToolbar.jsx';
import { CharacterRolePanel } from '../../tools/character-builder/CharacterRolePanel.jsx';

describe('Wave 3 Studio upgrades', () => {
  it('enforces the unified Shell Right Inspector slot across all Studio tools', () => {
    expect(TOOLS_WITH_OWN_INSPECTOR.size).toBe(0);
    expect(TOOLS_WITH_OWN_INSPECTOR.has('map-editor')).toBe(false);
    expect(TOOLS_WITH_OWN_INSPECTOR.has('tileset-editor')).toBe(false);
  });

  it('MapToolbar renders Lucide SVG icons instead of raw emoji glyphs', () => {
    const { container } = render(
      <MapToolbar
        editorMode="tiles"
        currentTool="paint"
        onSelectTool={vi.fn()}
        selectedTile="GRASS"
        onSelectTile={vi.fn()}
        currentHeight={0}
        onHeightChange={vi.fn()}
        tiles={{ GRASS: ['FLAT', 'TEX', 0] }}
        tileset={{ tileSize: 16, textures: { TEX: [0, 0] } }}
        atlas={null}
      />
    );
    expect(container.textContent).not.toContain('💧');
    expect(container.querySelectorAll('.map-segmented__glyph svg').length).toBeGreaterThanOrEqual(
      8
    );
  });

  it('CharacterRolePanel renders class dropdown when data/classes.json entries exist and preserves custom ids', () => {
    const onMutateChar = vi.fn();
    render(
      <CharacterRolePanel
        charData={{ id: 'hero', name: 'Hero', classId: 'secret_job', role: 'protagonist' }}
        playerConfig={{}}
        linkedMaps={[]}
        availableClasses={[
          { id: 'vanguard', name: 'Vanguard' },
          { id: 'mage', name: 'Mage' },
        ]}
        onMutateChar={onMutateChar}
        onUpdatePlayerConfig={vi.fn()}
      />
    );
    const select = screen.getByLabelText('Character class');
    expect(select).toHaveValue('secret_job');
    expect(screen.getByRole('option', { name: 'secret_job (custom)' })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'mage' } });
    expect(onMutateChar).toHaveBeenCalledWith({ classId: 'mage' });
  });
});
