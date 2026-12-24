/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../App.jsx';

describe('Console root <App /> boot', () => {
  beforeEach(() => {
    localStorage.clear();
    globalThis.fetch = vi.fn(async url => {
      const s = String(url);
      if (s.includes('catalog.json')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 'emberfall-haven',
              title: 'Emberfall Haven',
              genre: 'Fantasy RPG',
              origin: 'official_demo',
              showcaseTier: 'flagship',
              featured: true,
              pxzUrl: '../demos/emberfall-haven/emberfall-haven.pxz',
            },
          ],
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mounts cleanly without TDZ errors and toggles Local / Self-Hosted mode', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: /PixoSpritz Console/i })).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'Cloud' });
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Local / Self-Hosted' })).toBeTruthy();
    expect(screen.getByText(/100% Local \/ Self-Hosted mode/i)).toBeTruthy();
  });
});
