import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import ProjectSettings from '../ProjectSettings.jsx';
import { SKYBOX_PRESETS } from '../../tools/map-editor/render/mapWebGLRenderer.js';
import { validateManifest } from 'pixospritz-specs';

const BASE_MANIFEST = {
  format: 'spritz',
  formatVersion: '1.2.0',
  title: 'Parity Quest',
  version: '1.0.0',
  initialZones: ['town'],
  modes: ['explore'],
};

describe('ProjectSettings parity', () => {
  it('edits focalShift, colorGrade, filmGrain and saves schema-valid manifest', () => {
    const onSave = vi.fn();
    const { getByText, getByLabelText } = render(
      <ProjectSettings
        manifest={BASE_MANIFEST}
        initialSection="effects"
        onSave={onSave}
        onClose={() => {}}
      />
    );

    fireEvent.click(getByLabelText(/Tilt-Shift \/ Focal Depth of Field/i));
    fireEvent.click(getByLabelText(/Color Grading/i));
    fireEvent.click(getByLabelText(/Film Grain/i));
    fireEvent.click(getByText('Save'));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.postProcessing.focalShift.enabled).toBe(true);
    expect(saved.postProcessing.colorGrade.enabled).toBe(true);
    expect(saved.postProcessing.filmGrain.enabled).toBe(true);

    const validation = validateManifest(saved);
    expect(validation.valid).toBe(true);
  });

  it('edits trophies, defaultLocale, and permissions in publishing tab', () => {
    const onSave = vi.fn();
    const { getByText, getByLabelText, getAllByText } = render(
      <ProjectSettings
        manifest={BASE_MANIFEST}
        initialSection="publishing"
        onSave={onSave}
        onClose={() => {}}
      />
    );

    fireEvent.change(getByLabelText('Default Locale'), { target: { value: 'fr' } });
    fireEvent.change(getByLabelText('Package Visibility'), { target: { value: 'unlisted' } });
    fireEvent.change(getByLabelText('Trophy ID'), { target: { value: 'first_clear' } });
    fireEvent.change(getByLabelText('Trophy Title'), { target: { value: 'First Clear' } });
    fireEvent.change(getByLabelText('Trophy Rarity'), { target: { value: 'epic' } });
    const addButtons = getAllByText('Add');
    fireEvent.click(addButtons[addButtons.length - 1]);

    fireEvent.click(getByText('Save'));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.defaultLocale).toBe('fr');
    expect(saved.permissions.visibility).toBe('unlisted');
    expect(saved.trophies).toEqual([{ id: 'first_clear', title: 'First Clear', rarity: 'epic' }]);

    const validation = validateManifest(saved);
    expect(validation.valid).toBe(true);
  });

  it('keeps canonical SKYBOX_PRESETS complete with descriptions and gradients', () => {
    expect(SKYBOX_PRESETS.map(p => p.id)).toEqual([
      'cosmic',
      'morning',
      'sky',
      'sunset',
      'matrix',
      'neon',
    ]);
    for (const preset of SKYBOX_PRESETS) {
      expect(typeof preset.description).toBe('string');
      expect(preset.description.length).toBeGreaterThan(0);
      expect(typeof preset.bg).toBe('string');
      expect(preset.bg.length).toBeGreaterThan(0);
    }
  });

  it('edits genre, tags, and aspectRatio and saves a schema-valid manifest', () => {
    const onSave = vi.fn();
    const { getByText, getByLabelText, getByPlaceholderText } = render(
      <ProjectSettings
        manifest={BASE_MANIFEST}
        initialSection="general"
        onSave={onSave}
        onClose={() => {}}
      />
    );

    fireEvent.change(getByPlaceholderText('e.g. RPG, Tactics, Adventure'), {
      target: { value: 'Tactical RPG' },
    });
    fireEvent.click(getByText('Display, Audio & Game Saves'));
    fireEvent.change(getByLabelText('Aspect Ratio'), { target: { value: '16:9' } });
    fireEvent.click(getByText('Save'));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.genre).toBe('Tactical RPG');
    expect(saved.settings.aspectRatio).toBe('16:9');
    expect(validateManifest(saved).valid).toBe(true);
  });
});
