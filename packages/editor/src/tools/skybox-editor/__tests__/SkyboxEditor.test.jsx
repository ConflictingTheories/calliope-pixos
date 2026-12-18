/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ToastProvider } from '@pixospritz/ui';
import SkyboxEditor from '../SkyboxEditor.jsx';

describe('SkyboxEditor', () => {
  it('renders embedded skybox editor with preset selector and preview canvas', () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { container } = render(
      <ToastProvider>
        <SkyboxEditor
          embedded
          initialConfig={{ preset: 'cosmic' }}
          onSave={onSave}
        />
      </ToastProvider>
    );
    expect(container.querySelector('canvas')).not.toBeNull();
  });
});
