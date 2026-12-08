/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
// eslint-disable-next-line no-unused-vars
import HudEditorTool from '../HudEditorTool.jsx';

const sampleManifest = {
  title: 'Balamb Garden',
  version: '1.0.0',
  initialZones: ['balamb_garden'],
  maps: ['balamb_garden', 'fire_cavern'],
  modes: ['explore', 'battle'],
  theme: { preset: 'cobalt-filigree' },
  hud: {
    scale: 1,
    actionMenu: { position: 'top-left' },
  },
};

describe('HudEditorTool', () => {
  it('renders the canonical TacticalHudOverlay inside the live 16:9 stage and switches scenarios', () => {
    render(<HudEditorTool manifest={sampleManifest} onSaveManifest={vi.fn()} />);

    const stage = screen.getByTestId('hud-stage-viewport');
    expect(stage.querySelector('.pixos-hud-overlay')).toBeInTheDocument();
    expect(stage.querySelector('.pixos-hud-action-menu')).toBeInTheDocument();
    expect(stage.querySelector('.pixos-hud-unit-card')).toBeInTheDocument();
    expect(stage.querySelector('.pixos-hud-turn-ribbon')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Dialogue' }));
    expect(screen.getByText('Selphie Tilmitt')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Choice' }));
    expect(screen.getByText('Choose an Action')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Victory & Timer' }));
    expect(screen.getByText('GF Ifrit Subdued')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });

  it('edits theme preset + HUD layout anchors and saves clean theme and hud blocks to manifest', async () => {
    const onSaveManifest = vi.fn().mockResolvedValue(undefined);
    render(<HudEditorTool manifest={sampleManifest} onSaveManifest={onSaveManifest} />);

    fireEvent.click(screen.getByRole('button', { name: /Illuminated Parchment/ }));
    fireEvent.click(screen.getByRole('tab', { name: /HUD Layout/ }));

    fireEvent.change(screen.getByLabelText('Action Menu Position'), {
      target: { value: 'top-right' },
    });
    fireEvent.click(screen.getByLabelText('Compact Unit Cards'));

    const overlay = screen.getByTestId('hud-stage-viewport').querySelector('.pixos-hud-overlay');
    expect(overlay.getAttribute('data-pos-menu')).toBe('top-right');
    expect(overlay.getAttribute('data-units-compact')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Save HUD & Theme' }));
    expect(onSaveManifest).toHaveBeenCalledOnce();

    const saved = onSaveManifest.mock.calls[0][0];
    expect(saved.theme.preset).toBe('illuminated-parchment');
    expect(saved.theme).not.toHaveProperty('id');
    expect(saved.theme).not.toHaveProperty('name');
    expect(saved.theme).not.toHaveProperty('subtitle');
    expect(saved.hud.actionMenu.position).toBe('top-right');
    expect(saved.hud.unitCards.compact).toBe(true);
  });
});
