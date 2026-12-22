#!/usr/bin/env node
/**
 * Generates all 13 flagship genre showcase demos under `packages/demos/<id>/`
 * using genuine 1024x512 / 512x512 hand-painted HD-2D tilesets, 384x1024 8-dir (96x128)
 * painterly sprites, 160x160 illustrated portraits, Kenney CC0 3D models & 2D ships,
 * OGG audio, custom `.pxfx` VFX, and SpritzCut 2.0 `.pxc` cutscenes.
 *
 * Usage: node scripts/generate-genre-demos.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFlagshipDemoPackage } from './lib/genreDemoScaffold.mjs';
import { MEDIA_NARRATIVE_DEMOS } from './lib/mediaNarrativeDemos.mjs';
import { ACTION_FRONTIER_DEMOS } from './lib/actionFrontierDemos.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const ALL_DEMOS = [...MEDIA_NARRATIVE_DEMOS, ...ACTION_FRONTIER_DEMOS];

for (const spec of ALL_DEMOS) {
  const res = writeFlagshipDemoPackage(REPO_ROOT, spec);
  console.log(
    `[generate-genre-demos] Built ${res.id} ("${res.title}") — ${res.zones} zone(s), ${res.sprites} flagship sprite(s), ${res.models} 3D model(s), ${res.audio} audio track(s)`
  );
}
console.log(`[generate-genre-demos] OK (${ALL_DEMOS.length} A-grade flagship genre demos generated & validated)`);
