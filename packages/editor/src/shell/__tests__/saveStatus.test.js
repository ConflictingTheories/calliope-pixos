import { describe, it, expect, afterEach } from 'vitest';
import { render, act, screen } from '@testing-library/react';
import React from 'react';
import {
  reportSaveOk,
  reportSaveError,
  reportSaveProgress,
  useSaveStatus,
  getLastSaveStatus,
} from '../saveStatus.js';

function StatusDisplay() {
  const status = useSaveStatus();
  return React.createElement(
    'div',
    { 'data-testid': 'save-status' },
    React.createElement('span', { 'data-testid': 'kind' }, status.kind),
    React.createElement('span', { 'data-testid': 'path' }, String(status.path)),
    React.createElement('span', { 'data-testid': 'message' }, status.message)
  );
}

describe('saveStatus bus', () => {
  afterEach(() => {
    // Leave the bus in a known state so tests don't leak into each other.
    reportSaveOk('__reset__', '');
  });

  it('reportSaveOk sets kind to saved with message', () => {
    reportSaveOk('map.json', 'Map saved!');
    const status = getLastSaveStatus();
    expect(status.kind).toBe('saved');
    expect(status.path).toBe('map.json');
    expect(status.message).toBe('Map saved!');
    expect(typeof status.at).toBe('number');
  });

  it('reportSaveError sets kind to error', () => {
    const err = new Error('disk full');
    reportSaveError('sprite.png', err);
    const status = getLastSaveStatus();
    expect(status.kind).toBe('error');
    expect(status.path).toBe('sprite.png');
    expect(status.message).toContain('disk full');
  });

  it('reportSaveProgress sets kind to the stage', () => {
    reportSaveProgress('data.json', 'validating', 'Checking schema…');
    let status = getLastSaveStatus();
    expect(status.kind).toBe('validating');
    expect(status.path).toBe('data.json');
    expect(status.message).toBe('Checking schema…');

    reportSaveProgress('data.json', 'writing', 'Writing bytes…');
    status = getLastSaveStatus();
    expect(status.kind).toBe('writing');
    expect(status.message).toBe('Writing bytes…');

    reportSaveProgress('data.json', 'retrying', 'Retry attempt 2');
    status = getLastSaveStatus();
    expect(status.kind).toBe('retrying');
  });

  it('default message is generated when none provided', () => {
    reportSaveOk('level.json');
    expect(getLastSaveStatus().message).toBe('Saved level.json');

    reportSaveProgress('level.json', 'writing');
    expect(getLastSaveStatus().message).toBe('writing: level.json');
  });

  it('error message is prefixed', () => {
    reportSaveError('x.json', new Error('boom'));
    expect(getLastSaveStatus().message).toBe('Save failed: boom');
  });

  it('useSaveStatus reflects bus updates in rendered output', () => {
    render(React.createElement(StatusDisplay));
    expect(screen.getByTestId('kind').textContent).toBe('saved'); // after reset in afterEach of prior test

    act(() => {
      reportSaveOk('a.json', 'ok');
    });
    expect(screen.getByTestId('kind').textContent).toBe('saved');
    expect(screen.getByTestId('message').textContent).toBe('ok');

    act(() => {
      reportSaveError('b.json', new Error('nope'));
    });
    expect(screen.getByTestId('kind').textContent).toBe('error');
    expect(screen.getByTestId('message').textContent).toBe('Save failed: nope');
  });
});
