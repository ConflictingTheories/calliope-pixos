import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import PropTypes from 'prop-types';
import { useProjectValidation } from '../useProjectValidation.js';
import { ExportDialog } from '../../../zip-manager/ExportDialog.jsx';
import { ToastProvider } from '../../components/Toast.jsx';

function makeArchive(entries) {
  return new Map(Object.entries(entries));
}

const EMPTY_DIRTY = [];

function Harness({ zip, manifestData = null, dirtyPaths = EMPTY_DIRTY, openExport = false }) {
  const { validationReport, validatePackage } = useProjectValidation({
    zip,
    manifestData,
    dirtyPaths,
  });
  return (
    <ToastProvider>
      <div data-testid="problems-errors">{validationReport?.errorCount ?? -1}</div>
      <div data-testid="problems-warnings">{validationReport?.warningCount ?? -1}</div>
      <ExportDialog
        open={openExport}
        onClose={() => {}}
        zip={zip}
        validationReport={validationReport}
        onRevalidate={validatePackage}
        errorCount={validationReport?.errorCount ?? 0}
        warningCount={validationReport?.warningCount ?? 0}
        onNavigateFile={vi.fn()}
      />
    </ToastProvider>
  );
}

Harness.propTypes = {
  zip: PropTypes.object,
  manifestData: PropTypes.object,
  dirtyPaths: PropTypes.arrayOf(PropTypes.string),
  openExport: PropTypes.bool,
};

describe('useProjectValidation + ExportDialog parity (ED-05)', () => {
  it('surfaces identical preflight errors in Problems and ExportDialog and refreshes on file save', async () => {
    const manifest = {
      title: 'Test World',
      version: '1.0.0',
      description: 'Validation parity test package',
      author: 'Test',
      format: 'spritz',
      formatVersion: '1.1.0',
      initialZones: ['town'],
      maps: ['town'],
      modes: ['explore'],
      tilesets: ['default'],
    };
    const archive = makeArchive({
      'manifest.json': JSON.stringify(manifest),
      'modes/explore/mode.json': JSON.stringify({ name: 'explore' }),
      'tilesets/default/tileset.json': JSON.stringify({ name: 'default' }),
      'maps/town/map.json': JSON.stringify({
        id: 'town',
        tileset: 'default',
        sprites: [{ id: 'hero', type: 'missing_hero' }],
      }),
      'maps/town/cells.json': JSON.stringify([['FLOOR']]),
    });

    render(<Harness zip={archive} manifestData={manifest} openExport />);

    await waitFor(() => {
      expect(Number(screen.getByTestId('problems-errors').textContent)).toBeGreaterThan(0);
    });

    const initialErrors = Number(screen.getByTestId('problems-errors').textContent);
    expect(
      screen.getAllByText(new RegExp(`${initialErrors} validation error\\(s\\)`)).length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/missing sprite "sprites\/missing_hero\.json"/i)).toBeTruthy();

    // Fixing the missing sprite and emitting px:package-file-saved updates both immediately
    archive.set('sprites/missing_hero.json', JSON.stringify({ id: 'missing_hero' }));
    await act(async () => {
      document.dispatchEvent(
        new CustomEvent('px:package-file-saved', {
          detail: { path: 'sprites/missing_hero.json' },
        })
      );
    });

    await waitFor(() => {
      expect(Number(screen.getByTestId('problems-errors').textContent)).toBe(initialErrors - 1);
    });
    expect(screen.queryByText(/missing sprite "sprites\/missing_hero\.json"/i)).toBeNull();
  });
});
