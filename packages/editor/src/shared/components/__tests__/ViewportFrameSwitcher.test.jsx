import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  VIEWPORT_FRAME_PRESETS,
  ViewportFrameSwitcher,
  computeLetterboxFrame,
} from '../ViewportFrameSwitcher.jsx';

describe('ViewportFrameSwitcher', () => {
  it('computes centered letterbox and pillarbox frames accurately', () => {
    // Wider container than 4:3 -> pillarboxed horizontally
    const pillar = computeLetterboxFrame(800, 400, 4 / 3);
    expect(pillar.height).toBe(400);
    expect(pillar.width).toBeCloseTo(400 * (4 / 3), 3);
    expect(pillar.x).toBeCloseTo((800 - pillar.width) / 2, 3);
    expect(pillar.y).toBe(0);

    // Taller container than 21:9 -> letterboxed vertically
    const letter = computeLetterboxFrame(1000, 1000, 21 / 9);
    expect(letter.width).toBe(1000);
    expect(letter.height).toBeCloseTo(1000 / (21 / 9), 3);
    expect(letter.x).toBe(0);
    expect(letter.y).toBeCloseTo((1000 - letter.height) / 2, 3);

    // Unconstrained fill
    expect(computeLetterboxFrame(640, 480, null)).toEqual({ x: 0, y: 0, width: 640, height: 480 });
  });

  it('renders presets and toggles safe-area guides', () => {
    const onChange = vi.fn();
    const onToggleSafe = vi.fn();
    render(
      <ViewportFrameSwitcher
        value="16:9"
        onChange={onChange}
        showSafeGuides={false}
        onToggleSafeGuides={onToggleSafe}
        includeFree
        compact
      />
    );

    expect(VIEWPORT_FRAME_PRESETS.map(p => p.id)).toEqual(['free', '16:9', '4:3', '9:16', '21:9']);
    fireEvent.click(screen.getByText('4:3 480p'));
    expect(onChange).toHaveBeenCalledWith('4:3');

    fireEvent.click(screen.getByText('9:16'));
    expect(onChange).toHaveBeenCalledWith('9:16');

    fireEvent.click(screen.getByText('Safe'));
    expect(onToggleSafe).toHaveBeenCalledWith(true);
  });
});
