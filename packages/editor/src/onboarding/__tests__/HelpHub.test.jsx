import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import HelpHub from '../HelpHub.jsx';

describe('HelpHub', () => {
  it('renders the concept primer and routes the footer actions', () => {
    const onOpenTour = vi.fn();
    const onOpenShortcuts = vi.fn();
    const onClose = vi.fn();
    render(
      <HelpHub open onClose={onClose} onOpenTour={onOpenTour} onOpenShortcuts={onOpenShortcuts} />
    );

    expect(screen.getByRole('heading', { name: 'The core concepts' })).toBeInTheDocument();
    expect(screen.getByText(/One portable file for 2\.5HD games/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Take the welcome tour' }));
    expect(onOpenTour).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    expect(onOpenShortcuts).toHaveBeenCalledOnce();
  });

  it('renders nothing when closed', () => {
    const { container } = render(<HelpHub open={false} onClose={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
