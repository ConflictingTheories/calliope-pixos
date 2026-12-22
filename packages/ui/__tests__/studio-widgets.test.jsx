/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  CollapsibleSection,
  ColorPicker,
  ScrubNumber,
  SegmentedControl,
  Slider,
  Vec2Input,
  Vec3Input,
} from '../src/index.jsx';

function dispatchPointer(target, type, init = {}) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  if (init.pointerId !== undefined) ev.pointerId = init.pointerId;
  fireEvent(target, ev);
}

describe('@pixospritz/ui Studio widgets', () => {
  it('ScrubNumber supports scrubbing with modifiers and double-click reset', () => {
    const onChange = vi.fn();
    render(
      <ScrubNumber
        label="X"
        value={10}
        defaultValue={5}
        step={1}
        min={0}
        max={100}
        onChange={onChange}
      />
    );
    const label = screen.getByText('X');
    dispatchPointer(label, 'pointerdown', { button: 0, clientX: 100 });
    dispatchPointer(window, 'pointermove', { clientX: 120 }); // +20px / 4 = +5
    dispatchPointer(window, 'pointerup');
    expect(onChange).toHaveBeenCalledWith(15);

    dispatchPointer(label, 'pointerdown', { button: 0, clientX: 100 });
    dispatchPointer(window, 'pointermove', { clientX: 120, altKey: true }); // +5 * 10 = +50
    dispatchPointer(window, 'pointerup');
    expect(onChange).toHaveBeenCalledWith(60);

    fireEvent.doubleClick(label);
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it('Slider renders fill percentage and resets on double-click', () => {
    const onChange = vi.fn();
    const { container } = render(
      <Slider label="Speed" min={1} max={31} defaultValue={11} value={16} onChange={onChange} />
    );
    const root = container.querySelector('.ps-slider');
    expect(root.style.getPropertyValue('--ps-slider-pct')).toBe('50%');

    const input = screen.getByRole('slider', { name: 'Speed' });
    fireEvent.change(input, { target: { value: '20' } });
    expect(onChange).toHaveBeenCalledWith(20);

    fireEvent.doubleClick(input);
    expect(onChange).toHaveBeenCalledWith(11);
  });

  it('Vec2Input and Vec3Input preserve array vs object shapes', () => {
    const onChangeArr = vi.fn();
    render(<Vec2Input ariaLabel="Pos" value={[1, 2]} onChange={onChangeArr} />);
    fireEvent.change(screen.getByLabelText('Pos X'), { target: { value: '7' } });
    expect(onChangeArr).toHaveBeenCalledWith([7, 2]);

    const onChangeObj = vi.fn();
    render(<Vec3Input ariaLabel="Scale" value={{ x: 1, y: 2, z: 3 }} onChange={onChangeObj} />);
    fireEvent.change(screen.getByLabelText('Scale Z'), { target: { value: '9' } });
    expect(onChangeObj).toHaveBeenCalledWith({ x: 1, y: 2, z: 9 });
  });

  it('ColorPicker normalizes hex input and selects presets', () => {
    const onChange = vi.fn();
    render(
      <ColorPicker
        label="Tint"
        value="#ff0000"
        presets={['#00ff00', '#0000ff']}
        onChange={onChange}
      />
    );
    const hexInput = screen.getByLabelText('Tint hex');
    fireEvent.change(hexInput, { target: { value: '#0af' } });
    expect(onChange).toHaveBeenCalledWith('#00aaff');

    fireEvent.click(screen.getByRole('button', { name: 'Select color #0000ff' }));
    expect(onChange).toHaveBeenCalledWith('#0000ff');
  });

  it('CollapsibleSection toggles aria-expanded and content visibility', () => {
    render(
      <CollapsibleSection title="Advanced" defaultOpen={false} badge={2}>
        <span>Hidden content</span>
      </CollapsibleSection>
    );
    const trigger = screen.getByRole('button', { name: /Advanced/ });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Hidden content')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Hidden content')).toBeInTheDocument();
  });

  it('SegmentedControl navigates options via ArrowLeft/ArrowRight', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        ariaLabel="Mode"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta', disabled: true },
          { value: 'c', label: 'Gamma' },
        ]}
      />
    );
    const alpha = screen.getByRole('radio', { name: 'Alpha' });
    fireEvent.keyDown(alpha, { key: 'ArrowRight' });
    // Skips disabled 'b'
    expect(onChange).toHaveBeenCalledWith('c');
  });
});
