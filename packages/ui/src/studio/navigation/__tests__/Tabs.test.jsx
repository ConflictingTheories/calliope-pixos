/** @vitest-environment jsdom */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Tabs } from '../../../index.jsx';

const tabs = [
  { key: 'one', label: 'One' },
  { key: 'two', label: 'Two', badge: 3 },
  { key: 'three', label: 'Three' },
];

describe('Tabs', () => {
  it('renders an accessible tablist with the active tab selected', () => {
    render(<Tabs tabs={tabs} activeKey="two" onChange={vi.fn()} ariaLabel="Sections" />);
    const list = screen.getByRole('tablist', { name: 'Sections' });
    expect(list).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Two/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Three/ })).toHaveAttribute('tabindex', '-1');
  });

  it('fires onChange on click', () => {
    const onChange = vi.fn();
    render(<Tabs tabs={tabs} activeKey="one" onChange={onChange} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Three' }));
    expect(onChange).toHaveBeenCalledWith('three');
  });

  it('moves between tabs with arrow keys', () => {
    const onChange = vi.fn();
    render(<Tabs tabs={tabs} activeKey="one" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'One' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('two');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'One' }), { key: 'End' });
    expect(onChange).toHaveBeenCalledWith('three');
  });
});
