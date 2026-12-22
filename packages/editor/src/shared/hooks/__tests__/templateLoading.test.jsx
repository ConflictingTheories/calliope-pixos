// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../components/Toast.jsx';
import App from '../../../app.jsx';

describe('Full App Studio template opening E2E', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!window.ResizeObserver) {
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    window.matchMedia = vi.fn().mockImplementation(() => ({
      matches: false,
      media: '',
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
  });

  it('clicks Start from a Template, clicks a template card, closes WelcomeEmptyState, and opens its map tab', async () => {
    render(
      <ToastProvider>
        <App />
      </ToastProvider>
    );

    const startBtn = await screen.findByText('Start from a Template');
    fireEvent.click(startBtn);

    const matches = await screen.findAllByText('Point-n-Click Adventure');
    fireEvent.click(matches[0].closest('button'));

    await waitFor(
      () => {
        const state = window.__PIXO_EDITOR__?.getState?.();
        expect(state?.loaded).toBe(true);
        expect(state?.openTabs?.length).toBeGreaterThanOrEqual(1);
        expect(state?.openTabs?.[0]?.id).toMatch(/^maps\/.*\/map\.json$/);
      },
      { timeout: 5000 }
    );

    expect(screen.queryByText('Start with a Spritz.')).toBeNull();
  });
});
