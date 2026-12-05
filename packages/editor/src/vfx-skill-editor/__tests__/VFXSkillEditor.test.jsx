/** @vitest-environment jsdom */

import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import VFXSkillEditor from '../VFXSkillEditor.jsx';

describe('VFXSkillEditor', () => {
  it('tracks dirty state, typed parameter edits, and undo/redo', () => {
    const onSave = vi.fn();
    const dirtyEvents = [];
    const listener = e => dirtyEvents.push(e.detail);
    document.addEventListener('px:tool-dirty', listener);

    try {
      render(
        <VFXSkillEditor
          documentPath="vfx/test.vfx.json"
          initialSkillName="Flame"
          onSave={onSave}
        />
      );

      const undoBtn = screen.getByRole('button', { name: 'Undo' });
      const redoBtn = screen.getByRole('button', { name: 'Redo' });
      expect(undoBtn).toBeDisabled();
      expect(redoBtn).toBeDisabled();

      const nameInput = screen.getByRole('textbox', { name: 'Skill name' });
      fireEvent.change(nameInput, { target: { value: 'Super Flame' } });

      expect(dirtyEvents.at(-1)).toEqual({ path: 'vfx/test.vfx.json', dirty: true });
      expect(undoBtn).not.toBeDisabled();

      fireEvent.click(undoBtn);
      expect(nameInput).toHaveValue('Flame');
      expect(redoBtn).not.toBeDisabled();

      fireEvent.click(redoBtn);
      expect(nameInput).toHaveValue('Super Flame');

      fireEvent.click(screen.getByRole('button', { name: 'Save .vfx.json*' }));
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'Super Flame', tracks: expect.any(Array) })
      );
    } finally {
      document.removeEventListener('px:tool-dirty', listener);
    }
  });
});
