#!/usr/bin/env node
/**
 * Warden sprite generator.
 *
 * Writes sprites/<id>.json descriptors for every cast member, reusing the
 * canonical 8-direction 96x128 HD-2D sheet layout. Art is sourced from the
 * showcase demos and copied into textures/sprites/<id>.png (see README).
 *
 * Run: node tools/gen_sprites.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];

const rows = () => Object.fromEntries(DIRS.map((d, i) => [d, [0, 1, 2, 3].map(f => [f * 96, i * 128])]));

const cast = {
  reed: { type: 'avatar', world: [1.15, 1.55] },
  rae: { type: 'npc', world: [1.15, 1.55] },
  tom: { type: 'npc', world: [1.15, 1.55] },
  sarah: { type: 'npc', world: [1.15, 1.55] },
  monroe: { type: 'npc', world: [1.2, 1.6] },
  bracton: { type: 'npc', world: [1.2, 1.6] },
  celenia: { type: 'npc', world: [1.15, 1.55] },
  nassit: { type: 'npc', world: [1.15, 1.55] },
  guard: { type: 'npc', world: [1.3, 1.7] },
  sentinel: { type: 'npc', world: [1.7, 2.1] },
  // Shared-art ambient variants: same sheets, different scale and identity.
  slum_child: { type: 'npc', world: [0.8, 1.0], art: 'rae' },
  slum_elder: { type: 'npc', world: [1.1, 1.45], art: 'tom' },
  slum_vendor: { type: 'npc', world: [1.15, 1.55], art: 'nassit' },
  recruit_a: { type: 'npc', world: [1.15, 1.55], art: 'reed' },
  recruit_b: { type: 'npc', world: [1.15, 1.55], art: 'sarah' },
};

mkdirSync(join(root, 'sprites'), { recursive: true });

for (const [id, cfg] of Object.entries(cast)) {
  const art = cfg.art || id;
  const doc = {
    type: cfg.type,
    src: `sprites/${art}.png`,
    portraitSrc: `portraits/${art}.png`,
    sheetSize: [384, 1024],
    tileSize: [96, 128],
    worldSize: cfg.world,
    defaultAnimation: 'idle',
    billboard: true,
    anchor: [0.5, 0.92],
    hotspotOffset: [0.5, 0.5, 0],
    drawOffset: { S: [0, 0, 0], W: [0, 0, 0], E: [0, 0, 0], N: [0, 0, 0] },
    directions: rows(),
    frames: rows(),
    animations: {
      idle: { frames: [0, 2], speed: 2, loop: true },
      walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
      run: { frames: [0, 1, 2, 3], speed: 12, loop: true },
      talk: { frames: [0, 2, 1, 2], speed: 5, loop: true },
      attack: { frames: [1, 2, 3, 0], speed: 12, loop: false },
      hit: { frames: [1, 2], speed: 8, loop: false },
      guard: { frames: [1, 2], speed: 3, loop: true },
      point: { frames: [2, 1], speed: 5, loop: false },
      slump: { frames: [2, 0], speed: 2, loop: true },
      celebrate: { frames: [3, 0], speed: 6, loop: true },
    },
    mirrorDiagonals: false,
    rigProfile: {
      id: 'hd2d_96x128_8dir',
      cellSize: [96, 128],
      directions: 8,
      framesPerClip: 4,
      anchor: [0.5, 0.92],
    },
  };
  writeFileSync(join(root, 'sprites', `${id}.json`), JSON.stringify(doc, null, 2) + '\n');
  console.log(`sprites/${id}.json`);
}
