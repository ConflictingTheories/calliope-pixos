import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import VFXSkillEditor from '../VFXSkillEditor.jsx';

describe('VFXSkillEditor tracks[] hydration & engine lane parity', () => {
  beforeEach(() => {
    // Minimal canvas 2D mock for JSDOM
    HTMLCanvasElement.prototype.getContext = () => ({
      clearRect: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      ellipse: () => {},
      fillText: () => {},
      putImageData: () => {},
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      drawImage: () => {},
    });
  });

  it('hydrates tracks from initialMetadata.tracks without falling back to DEFAULT_TRACKS', () => {
    const metadata = {
      id: 'eco_surge',
      name: 'Eco Surge',
      tracks: [
        { id: 't1', timeMs: 0, command: '@camera', args: 'zoom [distance=10] [duration=250]' },
        { id: 't2', timeMs: 180, command: '@vfx', args: 'fire [x=4] [y=4] [count=40]' },
      ],
    };

    render(<VFXSkillEditor initialMetadata={metadata} />);

    // Should display the hydrated skill name and NOT the default Crimson Flame @damage 9999 track
    expect(screen.getByLabelText('Skill name').value).toBe('Eco Surge');
    expect(screen.queryByText(/9999/)).toBeNull();
    // Should expose newly added engine commands inside the 5 grouped beat menus
    expect(screen.getByRole('option', { name: '@timescale' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '@atmosphere' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '@bloom' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '@focal' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '@light' })).toBeTruthy();
    expect(screen.getByRole('option', { name: '@skybox' })).toBeTruthy();
  });
});
