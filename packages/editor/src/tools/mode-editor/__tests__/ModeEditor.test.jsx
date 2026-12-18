/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { ToastProvider } from '@pixospritz/ui';
import ModeEditor from '../ModeEditor.jsx';

describe('ModeEditor', () => {
  it('renders embedded mode editor with mode list and controls', () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const { container } = render(
      <ToastProvider>
        <ModeEditor
          embedded
          modes={[{ name: 'explore', setup: 'modes/explore/setup.pxs' }]}
          initialMode={{ name: 'explore', setup: 'modes/explore/setup.pxs' }}
          onSave={onSave}
        />
      </ToastProvider>
    );
    expect(container.textContent).toContain('explore');
  });
});
