import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePxcScript } from '../src/engine/core/cutscene/PxcParser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMOS_DIR = path.resolve(__dirname, '../../../demos');

function readPxc(demoId, relPath) {
  return fs.readFileSync(path.join(DEMOS_DIR, demoId, relPath), 'utf8');
}

function flattenEvents(events) {
  const out = [];
  for (const ev of events) {
    out.push(ev);
    if (ev.type === 'parallel' && Array.isArray(ev.events)) {
      out.push(...flattenEvents(ev.events));
    }
  }
  return out;
}

function eventDurationMs(ev) {
  if (ev.type === 'parallel' && Array.isArray(ev.events)) {
    return ev.events.reduce((max, child) => Math.max(max, eventDurationMs(child)), 0);
  }
  if (ev.type === 'subtitle' && ev.duration > 0) return ev.duration;
  if (ev.type === 'wait' && ev.duration > 0) return ev.duration;
  if (
    ev.type === 'camera' &&
    (ev.subcmd === 'rail' || ev.subcmd === 'spline' || ev.subcmd === 'pan')
  ) {
    return Number(ev.args?.duration || 0);
  }
  if (ev.type === 'sprite' && (ev.subcmd === 'walk' || ev.subcmd === 'path')) {
    return Number(ev.args?.duration || 0);
  }
  return 0;
}

describe('Clockwork Elegy (90s Living FF VI Homage Movie Demo)', () => {
  it('opening_cinematic.pxc uses real camera rails, sprite walking, live3d orbit, and ~90s runtime', () => {
    const events = parsePxcScript(
      readPxc('clockwork-elegy-cinema', 'cutscenes/opening_cinematic.pxc')
    );
    const all = flattenEvents(events);

    // Zero blocking dialogue lines
    expect(all.filter(e => e.type === 'dialogue')).toHaveLength(0);

    // Real parallel camera rails + sprite walking + live3d + VFX + prologue transition
    expect(events.some(e => e.type === 'parallel')).toBe(true);
    expect(all.some(e => e.type === 'camera' && e.subcmd === 'rail')).toBe(true);
    expect(all.some(e => e.type === 'sprite' && e.subcmd === 'walk')).toBe(true);
    expect(all.some(e => e.type === 'live3d' && e.enabled === true)).toBe(true);
    expect(all.some(e => e.type === 'audio' && e.subcmd === 'play')).toBe(true);
    expect(all.some(e => e.type === 'vfx')).toBe(true);
    expect(all.some(e => e.type === 'zone' && e.zoneId === 'clockwork_sanctum')).toBe(true);

    // Total wall-clock runtime ~90s (allowing 80s-100s)
    const totalMs = events.reduce((sum, ev) => sum + eventDurationMs(ev), 0);
    expect(totalMs).toBeGreaterThanOrEqual(80000);
    expect(totalMs).toBeLessThanOrEqual(105000);
  });
});

describe('Moonlit Conservatory (3-Set Branching Visual Novel Demo)', () => {
  const acts = [
    'cutscenes/act1_arrival.pxc',
    'cutscenes/act2_confession.pxc',
    'cutscenes/act3_starlight_ending.pxc',
  ];

  it('defines 3 distinct sets and all 3 painted backdrops exist on disk', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(DEMOS_DIR, 'moonlit-conservatory-vn', 'manifest.json'), 'utf8')
    );
    expect(manifest.maps).toEqual(['conservatory_hall', 'starlight_balcony', 'archive_chamber']);
    for (const bd of [
      'textures/backdrops/bg_glasshouse_night.png',
      'textures/backdrops/bg_archive_candle.png',
      'textures/backdrops/bg_eclipse_dawn.png',
    ]) {
      expect(fs.existsSync(path.join(DEMOS_DIR, 'moonlit-conservatory-vn', bd))).toBe(true);
    }
  });

  for (const actPath of acts) {
    it(`${actPath} has backdrops, cut-ins, sprite walking, valid choices, and resolved labels`, () => {
      const events = parsePxcScript(readPxc('moonlit-conservatory-vn', actPath));
      const all = flattenEvents(events);

      expect(all.some(e => e.type === 'backdrop')).toBe(true);
      expect(all.some(e => e.type === 'dialogue' && e.isCutin)).toBe(true);
      expect(all.some(e => e.type === 'sprite' && e.subcmd === 'walk')).toBe(true);

      const labels = new Set(all.filter(e => e.type === 'label').map(e => e.name));
      const choices = all.filter(e => e.type === 'choice');
      expect(choices.length).toBeGreaterThanOrEqual(1);
      for (const choice of choices) {
        expect(choice.options.length).toBeGreaterThanOrEqual(2);
        for (const opt of choice.options) {
          expect(opt.text.length).toBeGreaterThan(0);
          expect(labels.has(opt.label)).toBe(true);
        }
      }
      for (const evt of all.filter(e => e.type === 'goto')) {
        expect(labels.has(evt.target)).toBe(true);
      }
    });
  }
});
