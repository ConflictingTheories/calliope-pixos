// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const demosDir = path.join(repoRoot, 'packages', 'demos');

const ARCHIVE_OVERRIDES = {
  'example-spritz': 'elemental-trials.pxz',
};

function demoDirs() {
  return fs
    .readdirSync(demosDir, { withFileTypes: true })
    .filter(
      entry =>
        entry.isDirectory() &&
        !['packs', 'avatars', '__tests__', 'node_modules'].includes(entry.name)
    )
    .map(entry => entry.name)
    .sort();
}

function archiveNameFor(id) {
  return ARCHIVE_OVERRIDES[id] || id + '.pxz';
}

describe('ECO-01 · Demo archive parity (manifest ↔ .pxz)', () => {
  it('every demo with a manifest.json has a matching .pxz archive', () => {
    const missing = [];
    for (const id of demoDirs()) {
      const manifestPath = path.join(demosDir, id, 'manifest.json');
      if (!fs.existsSync(manifestPath)) continue;
      const archivePath = path.join(demosDir, id, archiveNameFor(id));
      if (!fs.existsSync(archivePath)) {
        missing.push(id + ': expected ' + archiveNameFor(id));
      }
    }
    expect(missing).toEqual([]);
  });

  it('every .pxz archive corresponds to a demo with a manifest.json', () => {
    const orphaned = [];
    for (const id of demoDirs()) {
      const archivePath = path.join(demosDir, id, archiveNameFor(id));
      if (!fs.existsSync(archivePath)) continue;
      const manifestPath = path.join(demosDir, id, 'manifest.json');
      if (!fs.existsSync(manifestPath)) {
        orphaned.push(id + '/' + archiveNameFor(id));
      }
    }
    expect(orphaned).toEqual([]);
  });

  it('lists the expected demo archives', () => {
    const expected = demoDirs().filter(id =>
      fs.existsSync(path.join(demosDir, id, 'manifest.json'))
    );
    expect(expected.length).toBeGreaterThan(0);
    for (const id of expected) {
      expect(
        fs.existsSync(path.join(demosDir, id, archiveNameFor(id)))
      ).toBe(true);
    }
  });
});
