/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
// eslint-disable-next-line no-unused-vars
import HudEditorTool from '../HudEditorTool.jsx';

const sampleManifest = {
  title: 'Sample Game',
  version: '1.0.0',
  initialZones: ['zone_01'],
  maps: ['zone_01', 'zone_02'],
  modes: ['main'],
  theme: { preset: 'cobalt-filigree' },
  hud: {
    scale: 1,
    actionMenu: { position: 'top-left' },
  },
};

describe('HudEditorTool', () => {
  it('renders TacticalHudOverlay with independent generic widget preview toggles', () => {
    render(<HudEditorTool manifest={sampleManifest} onSaveManifest={vi.fn()} />);

    const stage = screen.getByTestId('hud-stage-viewport');
    expect(stage.querySelector('.pixos-hud-overlay')).toBeInTheDocument();
    expect(stage.querySelector('.pixos-hud-action-menu')).toBeInTheDocument();
    expect(stage.querySelector('.pixos-hud-unit-card')).toBeInTheDocument();
    expect(stage.querySelector('.pixos-hud-turn-ribbon')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Queue Ribbon' }));
    expect(stage.querySelector('.pixos-hud-turn-ribbon')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dialogue' }));
    expect(screen.getByText('Speaker Name')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Choice' }));
    expect(screen.getByText('Choose an Action')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Summary Card' }));
    expect(screen.getByText('Stage Complete')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Timer' }));
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });

  it('edits preset, toggles widget visibility, updates layout anchors, and saves clean manifest config', () => {
    const onSaveManifest = vi.fn().mockResolvedValue(undefined);
    render(<HudEditorTool manifest={sampleManifest} onSaveManifest={onSaveManifest} />);

    fireEvent.click(screen.getByRole('button', { name: /Illuminated Parchment/ }));
    fireEvent.click(screen.getByRole('tab', { name: /HUD Layout/ }));

    fireEvent.change(screen.getByLabelText('Action Menu Position'), {
      target: { value: 'top-right' },
    });
    fireEvent.click(screen.getByLabelText('Compact Unit Cards'));
    fireEvent.click(screen.getByLabelText('Enable Status Cards'));

    const stage = screen.getByTestId('hud-stage-viewport');
    const overlay = stage.querySelector('.pixos-hud-overlay');
    expect(overlay.getAttribute('data-pos-menu')).toBe('top-right');
    expect(overlay.getAttribute('data-units-compact')).toBe('true');
    expect(stage.querySelector('.pixos-hud-unit-card')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save HUD & Theme' }));
    expect(onSaveManifest).toHaveBeenCalledOnce();

    const saved = onSaveManifest.mock.calls[0][0];
    expect(saved.theme.preset).toBe('illuminated-parchment');
    expect(saved.theme).not.toHaveProperty('id');
    expect(saved.theme).not.toHaveProperty('name');
    expect(saved.theme).not.toHaveProperty('subtitle');
    expect(saved.hud.actionMenu.position).toBe('top-right');
    expect(saved.hud.unitCards.compact).toBe(true);
    expect(saved.hud.unitCards.enabled).toBe(false);
  });
});
