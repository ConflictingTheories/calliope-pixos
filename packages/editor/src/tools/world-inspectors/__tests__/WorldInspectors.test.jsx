/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ToastProvider } from '@pixospritz/ui';
import NetworkEditor from '../NetworkEditor.jsx';

describe('WorldInspectors — NetworkEditor', () => {
  it('renders embedded NetworkEditor with initial multiplayer config', () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { container } = render(
      <ToastProvider>
        <NetworkEditor
          embedded
          network={{ enabled: true, url: 'ws://localhost:8080', authority: 'server' }}
          onSave={onSave}
        />
      </ToastProvider>
    );
    expect(container.textContent).toContain('Multiplayer');
  });
});
