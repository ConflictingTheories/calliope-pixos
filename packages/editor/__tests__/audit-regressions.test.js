/** @vitest-environment jsdom */

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Toggle } from '../src/ui/inputs/Toggle.jsx';
import { InputNumber } from '../src/ui/inputs/InputNumber.jsx';
import CharacterBuilderTool from '../src/character-builder/CharacterBuilderTool.jsx';
import { generateProceduralMap } from '../src/ai-generator/services/procedural-generators.js';
import { resolveExtends } from '../src/shared/extends-utils.js';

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
});
