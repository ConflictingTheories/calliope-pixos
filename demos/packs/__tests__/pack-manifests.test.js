import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePackManifest } from '../../../packages/editor/src/core/packs/packManifest.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('shipped asset packs', () => {
  for (const id of [
    'quest-journal',
    'turn-battle',
    'world-clock',
    'space-opera-station',
    'medieval-twilight-citadel',
    'jungle-mana-overworld',
    'ancient-colossus-ruins',
    'magitek-precursor-foundry',
    'celestial-sanctuary',
    'rpg-props-interactables',
  ]) {
    it(`${id} has a valid pack.json whose listed files exist`, () => {
      const dir = path.join(root, id);
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'));
      expect(validatePackManifest(manifest)).toMatchObject({ valid: true, errors: [] });
      for (const entries of Object.values(manifest.contents)) {
        for (const entry of entries) {
          for (const file of entry.files) {
            expect(fs.existsSync(path.join(dir, file))).toBe(true);
          }
        }
      }
    });
  }
});
