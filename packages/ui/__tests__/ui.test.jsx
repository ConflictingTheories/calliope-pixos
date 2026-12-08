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

  it('renders EmptyState, Badge, Spinner, and ProgressBar', () => {
    const { container } = render(
      <div>
        <EmptyState title="No Assets" message="Import a sprite or map" />
        <Badge variant="info">v1.1.0</Badge>
        <Spinner size="large" />
        <ProgressBar progress={0.65} />
      </div>
    );
    expect(screen.getByText('No Assets')).toBeTruthy();
    expect(screen.getByText('v1.1.0').className).toContain('ps-badge-info');
    expect(container.querySelector('.ps-spinner-large')).toBeTruthy();
    expect(container.querySelector('.ps-progress-fill').style.width).toBe('65%');
  });
});
