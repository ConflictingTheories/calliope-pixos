/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FirstTimeWizard from '../FirstTimeWizard.jsx';

describe('FirstTimeWizard', () => {
  it('provides a visible Skip guide action and restores focus to its opener', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open guide';
    document.body.append(opener);
    opener.focus();
    const onClose = vi.fn();
    const { unmount } = render(<FirstTimeWizard onClose={onClose} />);

    expect(
      screen.getByRole('dialog', { name: 'Welcome to PixoSpritz Studio' })
    ).toBeInTheDocument();
    const skip = screen.getByRole('button', { name: 'Skip guide' });
    expect(skip).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    fireEvent.click(skip);
    expect(onClose).toHaveBeenCalledOnce();

    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('closes on Escape and traps keyboard focus inside the guide', () => {
    const onClose = vi.fn();
    render(<FirstTimeWizard onClose={onClose} />);

    const next = screen.getByRole('button', { name: 'Next' });
    next.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(
      screen.getByRole('button', { name: 'Step 1: Welcome to PixoSpritz Studio' })
    ).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
