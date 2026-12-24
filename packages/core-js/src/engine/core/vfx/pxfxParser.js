/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { drawPixelLine, parseHexColor } from './PixelVfxBuffer.js';

export const PXFX_OPCODES = Object.freeze([
  'PIXEL',
  'RECT',
  'CIRCLE',
  'FLASH',
  'RING',
  'LINE',
  'BEAM',
  'ARC',
  'SLASH',
  'BURST',
  'SPARK',
  'WAVE',
  'FRACTAL',
  'SMOKE',
  'DITHER',
  'FIREBALL',
  'RAYS',
  'SIGIL',
  'COLUMN',
  'CUTS',
  'METEOR',
  'VORTEX',
  'SPIKES',
  'FLAME',
  'STREAKS',
  'GHOSTS',
  'BOLT',
  'TENDRILS',
  'CALL',
]);

export function applyEase(t, ease = 'linear') {
  const c = Math.max(0, Math.min(1, t));
  if (ease === 'out' || ease === 'quadOut') return 1 - (1 - c) * (1 - c);
  if (ease === 'in' || ease === 'quadIn') return c * c;
  if (ease === 'io' || ease === 'smoothstep') return c * c * (3 - 2 * c);
  return c;
}

export function parseValue(raw) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (s.includes('..')) {
    const [aStr, bStr] = s.split('..');
    const a = Number(aStr);
    const b = Number(bStr);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return { range: true, from: a, to: b };
    }
  }
  const num = Number(s);
  if (s !== '' && Number.isFinite(num)) return num;
  if (s === 'true') return true;
  if (s === 'false') return false;
  return s.replace(/^["']|["']$/g, '');
}

export function evalNum(val, p, fallback = 0) {
  if (val === undefined || val === null) return fallback;
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val.range) {
    return val.from + (val.to - val.from) * p;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function resolveColor(palette, colVal, p, alpha = 255) {
  if (!palette.length) return parseHexColor('#ffffff', alpha);
  if (typeof colVal === 'string' && colVal.startsWith('#')) {
    return parseHexColor(colVal, alpha);
  }
  const rawIdx = evalNum(colVal, p, 0);
  const idx = Math.max(0, Math.min(palette.length - 1, Math.round(rawIdx)));
  return parseHexColor(palette[idx], alpha);
}

/**
 * Parses PixoFX (`.pxfx`) source text into an AST + diagnostics list.
 * @param {string} source
 * @returns {{ ast: object, errors: Array<{ line: number, message: string }> }}
 */
export function parsePxfx(source) {
  const ast = {
    id: 'custom_pxfx',
    category: 'custom',
    duration: 0.75,
    seed: 1337,
    loop: false,
    space: 'world',
    palette: ['#ffffff', '#38bdf8', '#a855f7', '#1e1b4b'],
    phases: [],
  };
  const errors = [];
  const lines = String(source || '').split(/\r?\n/);
  let currentPhase = null;

  const ensurePhase = () => {
    if (!currentPhase) {
      currentPhase = { start: 0, end: 1, layer: 'front', ops: [] };
      ast.phases.push(currentPhase);
    }
    return currentPhase;
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const stripped = lines[i].replace(/(?:;|\/\/|#(?![0-9a-fA-F]{3,6}\b)).*$/, '').trim();
    if (!stripped) continue;

    const tokens = stripped.match(/"[^"]*"|'[^']*'|[^\s]+/g) || [];
    if (!tokens.length) continue;
    const head = tokens[0].toUpperCase();

    if (head === 'FX' || head === 'NAME') {
      ast.id = String(tokens[1] || 'custom_pxfx')
        .replace(/^["']|["']$/g, '')
        .trim()
        .toLowerCase();
      continue;
    }
    if (head === 'CATEGORY') {
      ast.category = String(tokens[1] || 'custom').toLowerCase();
      continue;
    }
    if (head === 'DURATION') {
      const d = Number(tokens[1]);
      if (Number.isFinite(d) && d > 0) ast.duration = Math.max(0.05, Math.min(15, d));
      else errors.push({ line: lineNum, message: `Invalid DURATION value "${tokens[1]}"` });
      continue;
    }
    if (head === 'SEED') {
      const s = Number(tokens[1]);
      if (Number.isFinite(s)) ast.seed = Math.floor(s);
      continue;
    }
    if (head === 'LOOP') {
      ast.loop = String(tokens[1] || '').toLowerCase() === 'true';
      continue;
    }
    if (head === 'SPACE') {
      ast.space = String(tokens[1] || 'world').toLowerCase() === 'screen' ? 'screen' : 'world';
      continue;
    }
    if (head === 'PALETTE') {
      const cols = tokens.slice(1).filter(t => /^#[0-9a-fA-F]{3,6}$/.test(t));
      if (cols.length > 0) ast.palette = cols;
      else
        errors.push({
          line: lineNum,
          message: 'PALETTE expects hex colors (e.g. #ffffff #fb923c)',
        });
      continue;
    }
    if (head === 'PHASE') {
      const t0 = Math.max(0, Math.min(1, Number(tokens[1]) || 0));
      const t1 = Math.max(t0 + 0.01, Math.min(1, Number(tokens[2]) || 1));
      const rawLayer = String(tokens[3] || 'front').toLowerCase();
      const layer = rawLayer === 'back' ? 'back' : rawLayer === 'both' ? 'both' : 'front';
      currentPhase = { start: t0, end: t1, layer, ops: [] };
      ast.phases.push(currentPhase);
      continue;
    }

    if (!PXFX_OPCODES.includes(head)) {
      errors.push({ line: lineNum, message: `Unknown PixoFX opcode "${tokens[0]}"` });
      continue;
    }

    const args = {};
    const positional = [];
    for (let t = 1; t < tokens.length; t++) {
      const tok = tokens[t];
      const eq = tok.indexOf('=');
      if (eq > 0) {
        const k = tok.slice(0, eq).toLowerCase();
        const v = tok.slice(eq + 1);
        args[k] = parseValue(v);
      } else {
        positional.push(parseValue(tok));
      }
    }
    ensurePhase().ops.push({ op: head, args, positional, line: lineNum });
  }

  return { ast, errors };
}

export function drawFractalBranch(
  frame,
  x,
  y,
  len,
  angleDeg,
  depth,
  spreadDeg,
  rng,
  col,
  light,
  jitter
) {
  if (depth <= 0 || len < 1.5) return;
  const rad = (angleDeg * Math.PI) / 180;
  const nx = x + Math.cos(rad) * len;
  const ny = y + Math.sin(rad) * len;
  drawPixelLine(frame, x, y, nx, ny, col, light, depth >= 3 ? 2 : 1);
  const subLen = len * (0.64 + rng() * 0.14);
  const j = jitter ? (rng() - 0.5) * jitter : 0;
  drawFractalBranch(
    frame,
    nx,
    ny,
    subLen,
    angleDeg - spreadDeg + j,
    depth - 1,
    spreadDeg * 0.85,
    rng,
    col,
    light,
    jitter
  );
  drawFractalBranch(
    frame,
    nx,
    ny,
    subLen,
    angleDeg + spreadDeg + j,
    depth - 1,
    spreadDeg * 0.85,
    rng,
    col,
    light,
    jitter
  );
}
