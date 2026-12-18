import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  Button,
  Input,
  Modal,
  Field,
  EmptyState,
  Badge,
  Spinner,
  ProgressBar,
  Panel,
  Tooltip,
  ToolInspectorLayout,
} from '../src/index.jsx';

describe('@pixospritz/ui primitives', () => {
  it('renders Button with variant and size classes', () => {
    const onClick = vi.fn();
    render(
      <Button variant="secondary" size="small" onClick={onClick}>
        Save
      </Button>
    );
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn.className).toContain('ps-btn-secondary');
    expect(btn.className).toContain('ps-btn-small');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders Field with Input, hint, required marker, and error', () => {
    render(
      <Field label="Title" hint="Visible in launcher" error="Required" required>
        <Input error aria-label="Title" />
      </Field>
    );
    expect(screen.getByText('Title')).toBeTruthy();
    expect(screen.getByText('Visible in launcher')).toBeTruthy();
    expect(screen.getByText('Required')).toBeTruthy();
    expect(screen.getByLabelText('Title').className).toContain('ps-input-error');
  });

  it('renders Modal and closes via close button or overlay click', () => {
    const onClose = vi.fn();
    const { container } = render(
      <Modal title="Export Cartridge" onClose={onClose} footer={<Button>OK</Button>} wide>
        <p>Ready to export</p>
      </Modal>
    );
    expect(screen.getByText('Export Cartridge')).toBeTruthy();
    expect(screen.getByText('Ready to export')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector('.ps-modal-overlay'));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('supports embedded Modal mode without overlay dialog role', () => {
    const { container } = render(
      <Modal
        title="History"
        eyebrow="SYSTEM"
        eyebrowClassName="ps-custom-eyebrow"
        modalClassName="ps-custom-modal"
        embedded
      >
        <p>Log</p>
      </Modal>
    );
    expect(container.querySelector('.ps-tab-embed')).toBeTruthy();
    expect(container.querySelector('.ps-custom-modal')).toBeTruthy();
    expect(container.querySelector('.ps-custom-eyebrow')?.textContent).toBe('SYSTEM');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders EmptyState, Badge, accessible Spinner, and accessible ProgressBar', () => {
    const { container } = render(
      <div>
        <EmptyState title="No Assets" message="Import a sprite or map" />
        <Badge variant="info">v1.1.0</Badge>
        <Spinner size="large" label="Loading map" />
        <ProgressBar progress={0.65} ariaLabel="Export progress" />
      </div>
    );
    expect(screen.getByText('No Assets')).toBeTruthy();
    expect(screen.getByText('v1.1.0').className).toContain('ps-badge-info');
    expect(screen.getByRole('status', { name: 'Loading map' })).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'Export progress' });
    expect(bar.getAttribute('aria-valuenow')).toBe('65');
    expect(container.querySelector('.ps-progress-fill').style.width).toBe('65%');
  });

  it('renders keyboard-accessible collapsible Panel and Tooltip with shortcut keycap', () => {
    render(
      <div>
        <Panel title="Layers" collapsible>
          <p>Layer body</p>
        </Panel>
        <Tooltip text="Test Zone" shortcut="Ctrl+T">
          <button type="button">Play</button>
        </Tooltip>
      </div>
    );
    const toggle = screen.getByRole('button', { name: /Layers/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Layer body')).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Layer body')).toBeNull();

    const playBtn = screen.getByRole('button', { name: 'Play' });
    fireEvent.focus(playBtn);
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('Test Zone');
    expect(tip.textContent).toContain('Ctrl+T');
    fireEvent.blur(playBtn);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('renders ToolInspectorLayout with header, stage, inspector, and footer slots', () => {
    render(
      <ToolInspectorLayout
        header={<h2>Shader Studio</h2>}
        stage={<div>Canvas</div>}
        inspector={<div>Properties</div>}
        footer={<button type="button">Save</button>}
      />
    );
    expect(screen.getByText('Shader Studio')).toBeTruthy();
    expect(screen.getByText('Canvas')).toBeTruthy();
    expect(screen.getByText('Properties')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });
});
