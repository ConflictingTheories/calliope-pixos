/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoFX (.pxfx) — Pixel VFX Assembly Sub-DSL Compiler & Runtime.
 *
 * The single unified pixel VFX runtime for PixoSpritz (the assembly companion
 * to PixoCut .pxc, PixoScript .pxs, and PixoShaderLang .pxsl). Compiles
 * deterministic, integer-snapped dual-buffer (color + additive light) effects
 * directly onto `PixelVfxBuffer`.
 */

import {
  bayerTest,
  createRng,
  drawPixelCircle,
  drawPixelLine,
  drawPixelRect,
  drawPixelRing,
  drawPixelSparkle,
  parseHexColor,
  plotPixel,
} from './PixelVfxBuffer.js';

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

function applyEase(t, ease = 'linear') {
  const c = Math.max(0, Math.min(1, t));
  if (ease === 'out' || ease === 'quadOut') return 1 - (1 - c) * (1 - c);
  if (ease === 'in' || ease === 'quadIn') return c * c;
  if (ease === 'io' || ease === 'smoothstep') return c * c * (3 - 2 * c);
  return c;
}

function parseValue(raw) {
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

function evalNum(val, p, fallback = 0) {
  if (val === undefined || val === null) return fallback;
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val.range) {
    return val.from + (val.to - val.from) * p;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function resolveColor(palette, colVal, p, alpha = 255) {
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

function drawFractalBranch(frame, x, y, len, angleDeg, depth, spreadDeg, rng, col, light, jitter) {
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

/**
 * Compiles PixoFX (`.pxfx`) source into a standard `PixelVfxLibrary` effect descriptor.
 * @param {string} source
 * @param {{ resolvePreset?: (id: string, opts?: object) => any }} [helpers]
 * @returns {{ id: string, category: string, label: string, description: string, defaultDuration: number, source: string, errors: Array, create: Function }}
 */
export function compilePxfx(source, helpers = {}) {
  const { ast, errors } = parsePxfx(source);
  const id = ast.id || 'custom_pxfx';
  const label = id
    .split(/[_-]+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  return {
    id,
    category: ast.category || 'custom',
    label: label || id,
    description: `PixoFX (.pxfx) assembly effect (${ast.phases.length} phase${ast.phases.length === 1 ? '' : 's'})`,
    defaultDuration: ast.duration,
    source: String(source || ''),
    errors,
    create(options = {}) {
      const origin = {
        x: Number.isFinite(options.x) ? options.x : 140,
        y: Number.isFinite(options.y) ? options.y : 55,
      };
      const scale = Number.isFinite(options.scale) ? Math.max(0.2, options.scale) : 1;
      const duration = Number.isFinite(options.duration)
        ? Math.max(0.05, options.duration)
        : ast.duration;
      const loop = typeof options.loop === 'boolean' ? options.loop : ast.loop;
      const seed = Number.isFinite(options.seed) ? options.seed : ast.seed;
      const palette =
        Array.isArray(options.palette) && options.palette.length > 0
          ? options.palette
          : ast.palette;

      let elapsed = 0;
      const subEffects = new Map();

      return {
        id,
        origin,
        duration,
        setPosition(nx, ny) {
          if (Number.isFinite(nx)) origin.x = nx;
          if (Number.isFinite(ny)) origin.y = ny;
          for (const sub of subEffects.values()) {
            sub?.setPosition?.(origin.x, origin.y);
          }
        },
        update(dt) {
          elapsed += Math.max(0, Number(dt) || 0);
          if (loop && duration > 0) elapsed %= duration;
          for (const sub of subEffects.values()) {
            sub?.update?.(dt);
          }
        },
        seek(t) {
          elapsed = Math.max(0, Number(t) || 0);
          if (loop && duration > 0) elapsed %= duration;
          for (const sub of subEffects.values()) {
            sub?.seek?.(elapsed);
          }
        },
        done() {
          return !loop && elapsed >= duration;
        },
        draw(frame, layer = 'front') {
          const normT = duration > 0 ? Math.max(0, Math.min(1, elapsed / duration)) : 1;
          const fw = frame.w ?? frame.width ?? 320;
          const fh = frame.h ?? frame.height ?? 180;

          for (let pi = 0; pi < ast.phases.length; pi++) {
            const phase = ast.phases[pi];
            if (phase.layer !== 'both' && phase.layer !== layer) continue;
            if (normT < phase.start || normT > phase.end) continue;
            const rawP = (normT - phase.start) / Math.max(0.0001, phase.end - phase.start);

            for (let oi = 0; oi < phase.ops.length; oi++) {
              const { op, args, positional } = phase.ops[oi];
              const p = applyEase(rawP, args.ease || 'linear');
              const alpha = Math.round(
                Math.max(0, Math.min(255, evalNum(args.alpha, p, 255 * (1 - rawP * 0.2))))
              );
              const col = resolveColor(palette, args.col ?? 0, p, alpha);
              const light =
                args.glow !== undefined && args.glow !== false
                  ? resolveColor(
                      palette,
                      args.glow === true ? (args.col ?? 0) : args.glow,
                      p,
                      Math.round(alpha * 0.8)
                    )
                  : 0;
              const isScreenSpace = args.space === 'screen' || ast.space === 'screen';
              const cx = origin.x;
              const cy = origin.y;
              const ox = cx + evalNum(args.x, p, 0) * scale;
              const oy = cy + evalNum(args.y, p, 0) * scale;
              const rng = createRng(seed + pi * 97 + oi * 31);

              switch (op) {
                case 'PIXEL':
                  plotPixel(frame, ox, oy, col, light);
                  break;
                case 'RECT': {
                  const rw = Math.max(1, evalNum(args.w, p, 4) * scale);
                  const rh = Math.max(1, evalNum(args.h, p, 4) * scale);
                  drawPixelRect(frame, ox - rw * 0.5, oy - rh * 0.5, rw, rh, col, light);
                  break;
                }
                case 'CIRCLE':
                case 'FLASH': {
                  const r = Math.max(0, evalNum(args.r, p, 8) * scale);
                  drawPixelCircle(frame, ox, oy, r, col, light);
                  break;
                }
                case 'RING': {
                  const rx = Math.max(1, evalNum(args.rx ?? args.r, p, 14) * scale);
                  const ry = Math.max(1, evalNum(args.ry, p, rx * 0.5) * scale);
                  const thick = Math.max(1, Math.round(evalNum(args.thick, p, 1) * scale));
                  drawPixelRing(frame, ox, oy, rx, ry, col, light, thick);
                  break;
                }
                case 'LINE':
                case 'BEAM': {
                  const x0 = cx + evalNum(args.x0 ?? args.x, p, 0) * scale;
                  const y0 = cy + evalNum(args.y0 ?? args.y, p, -28) * scale;
                  const x1 = cx + evalNum(args.x1, p, 0) * scale;
                  const y1 = cy + evalNum(args.y1, p, 0) * scale;
                  const w = Math.max(1, Math.round(evalNum(args.w ?? args.thick, p, 2) * scale));
                  drawPixelLine(frame, x0, y0, x1, y1, col, light, w);
                  break;
                }
                case 'ARC':
                case 'SLASH': {
                  const r = Math.max(2, evalNum(args.r, p, 24) * scale);
                  const a0 = (evalNum(args.a0, p, -120) * Math.PI) / 180;
                  const a1 = (evalNum(args.a1, p, 60) * Math.PI) / 180;
                  const tilt = (evalNum(args.tilt, p, -20) * Math.PI) / 180;
                  const squash = evalNum(args.squash, p, 0.65);
                  const head = args.sweep ? a0 + (a1 - a0) * Math.min(1, p * 1.45) : a1;
                  const tail = args.sweep ? a0 + (a1 - a0) * Math.max(0, (p - 0.18) / 0.82) : a0;
                  const maxThick = Math.max(1, evalNum(args.thick, p, 5) * scale);
                  const steps = Math.max(24, Math.ceil(r * 2.2));
                  for (let s = 0; s <= steps; s++) {
                    const u = s / steps;
                    const ang = tail + (head - tail) * u;
                    if (ang < Math.min(tail, head) || ang > Math.max(tail, head)) continue;
                    const px = ox + Math.cos(ang + tilt) * r;
                    const py = oy + Math.sin(ang + tilt) * r * squash;
                    const tRad = Math.max(
                      0,
                      Math.round(Math.sin(u * Math.PI) * maxThick * (1 - rawP * 0.45)) - 1
                    );
                    const sCol = resolveColor(
                      palette,
                      args.col ?? { range: true, from: 2, to: 0 },
                      u,
                      alpha
                    );
                    const sLight = u > 0.45 ? light : 0;
                    if (tRad <= 0) plotPixel(frame, px, py, sCol, sLight);
                    else drawPixelCircle(frame, px, py, tRad, sCol, sLight);
                  }
                  break;
                }
                case 'FIREBALL': {
                  const maxR = Math.max(2, evalNum(args.r, p, 18) * scale);
                  const curR = Math.max(0, Math.sin(Math.min(1, rawP * 1.25) * Math.PI) * maxR);
                  const rise = evalNum(args.rise, p, 6) * scale;
                  if (curR > 0.5) {
                    const ri = Math.ceil(curR);
                    for (let dy = -ri; dy <= ri; dy++) {
                      for (let dx = -ri; dx <= ri; dx++) {
                        const d = Math.hypot(dx, dy);
                        if (d > curR) continue;
                        const ratio = d / curR;
                        if (rawP > 0.55 && !bayerTest(ox + dx, oy + dy, 1 - (rawP - 0.55) / 0.45))
                          continue;
                        const palIdx =
                          rawP < 0.22 && ratio < 0.5
                            ? 0
                            : ratio < 0.45
                              ? 1
                              : ratio < 0.75
                                ? 2
                                : rawP > 0.5
                                  ? Math.min(palette.length - 1, 4)
                                  : Math.min(palette.length - 1, 3);
                        const fCol = resolveColor(palette, palIdx, rawP, 255);
                        plotPixel(
                          frame,
                          ox + dx,
                          oy + dy - rawP * rise,
                          fCol,
                          ratio < 0.6 && rawP < 0.55 ? light : 0
                        );
                      }
                    }
                  }
                  break;
                }
                case 'RAYS': {
                  const count = Math.max(2, Math.min(48, Math.round(evalNum(args.n, p, 14))));
                  const len = evalNum(args.len, p, 24) * scale;
                  const squash = evalNum(args.squash, p, 0.75);
                  const inward = Boolean(args.inward);
                  for (let k = 0; k < count; k++) {
                    const a = (k / count) * Math.PI * 2 + (rng() - 0.5) * 0.25;
                    const rLen = len * (0.65 + rng() * 0.65);
                    if (inward) {
                      const d = (1 - rawP) * rLen + 3 * scale;
                      plotPixel(
                        frame,
                        ox + Math.cos(a) * d,
                        oy + Math.sin(a) * d * squash,
                        col,
                        light
                      );
                    } else {
                      const d0 = rawP * rLen * 0.55;
                      const d1 = Math.min(rLen, rawP * rLen + 4 * scale * (1 - rawP * 0.5));
                      if (d1 > d0) {
                        drawPixelLine(
                          frame,
                          ox + Math.cos(a) * d0,
                          oy + Math.sin(a) * d0 * squash,
                          ox + Math.cos(a) * d1,
                          oy + Math.sin(a) * d1 * squash,
                          col,
                          light,
                          1
                        );
                      }
                    }
                  }
                  break;
                }
                case 'SIGIL': {
                  const pts = Math.max(3, Math.min(12, Math.round(evalNum(args.pts, p, 6))));
                  const step = Math.max(1, Math.round(evalNum(args.step, p, 2)));
                  const rx = Math.max(2, evalNum(args.rx ?? args.r, p, 30) * scale);
                  const ry = Math.max(2, evalNum(args.ry, p, rx * 0.42) * scale);
                  const rot = evalNum(args.rot, p, rawP * 3.2);
                  for (let i = 0; i < pts; i++) {
                    const a1 = rot + (i / pts) * Math.PI * 2;
                    const a2 = rot + (((i + step) % pts) / pts) * Math.PI * 2;
                    const sCol = resolveColor(
                      palette,
                      i % 2 === 0 ? (args.col ?? 1) : (args.col2 ?? 3),
                      p,
                      alpha
                    );
                    drawPixelLine(
                      frame,
                      ox + Math.cos(a1) * rx,
                      oy + Math.sin(a1) * ry,
                      ox + Math.cos(a2) * rx,
                      oy + Math.sin(a2) * ry,
                      sCol,
                      light,
                      1
                    );
                  }
                  break;
                }
                case 'COLUMN': {
                  const maxW = Math.max(2, evalNum(args.w, p, 20) * scale);
                  const pulse = Math.sin(Math.min(1, rawP * 1.15) * Math.PI);
                  const halfW = Math.max(1, Math.round(maxW * 0.5 * pulse));
                  const bottom = Math.min(fh - 1, Math.round(oy + 4));
                  for (let py = 0; py <= bottom; py++) {
                    for (let dx = -halfW; dx <= halfW; dx++) {
                      const ratio = Math.abs(dx) / Math.max(1, halfW);
                      if (rawP > 0.72 && !bayerTest(ox + dx, py, 1 - (rawP - 0.72) / 0.28))
                        continue;
                      const cIdx =
                        ratio < 0.35
                          ? 0
                          : ratio < 0.72
                            ? 1
                            : ratio < 0.9
                              ? 2
                              : Math.min(palette.length - 1, 3);
                      plotPixel(
                        frame,
                        ox + dx,
                        py,
                        resolveColor(palette, cIdx, rawP, 255),
                        ratio < 0.75 ? light : 0
                      );
                    }
                  }
                  const rings = Math.max(0, Math.round(evalNum(args.rings, p, 3)));
                  for (let r = 0; r < rings; r++) {
                    const ryPos = ((rawP * 140 + r * 28) % Math.max(24, bottom)) + 4;
                    drawPixelRing(
                      frame,
                      ox,
                      ryPos,
                      halfW + 7 * scale,
                      4 * scale,
                      resolveColor(palette, r === 0 ? 0 : 1, rawP, 255),
                      light,
                      1
                    );
                  }
                  break;
                }
                case 'CUTS': {
                  const count = Math.max(1, Math.min(10, Math.round(evalNum(args.n, p, 5))));
                  const baseLen = evalNum(args.len, p, 48) * scale;
                  for (let k = 0; k < count; k++) {
                    const angle = (k / count) * Math.PI + (rng() - 0.5) * 0.45;
                    const len = baseLen * (0.8 + rng() * 0.6);
                    const cox = (rng() - 0.5) * 28 * scale;
                    const coy = (rng() - 0.5) * 20 * scale;
                    const startT = (k / count) * 0.45;
                    const lt = (rawP - startT) / Math.max(0.18, 0.55 - startT * 0.3);
                    if (lt < 0 || lt > 1) continue;
                    const reach = Math.min(1, lt * 2.8);
                    const dx = Math.cos(angle) * len * reach;
                    const dy = Math.sin(angle) * len * reach;
                    const thick = lt < 0.35 ? 3 : lt < 0.7 ? 2 : 1;
                    const cLeft = resolveColor(palette, 2, lt, 255);
                    const cRight = resolveColor(palette, 1, lt, 255);
                    const cCore = resolveColor(
                      palette,
                      lt < 0.5 ? 0 : Math.min(palette.length - 1, 3),
                      lt,
                      255
                    );
                    drawPixelLine(
                      frame,
                      ox + cox - dx - 2,
                      oy + coy - dy - 1,
                      ox + cox + dx - 2,
                      oy + coy + dy - 1,
                      cLeft,
                      light,
                      1
                    );
                    drawPixelLine(
                      frame,
                      ox + cox - dx + 2,
                      oy + coy - dy + 1,
                      ox + cox + dx + 2,
                      oy + coy + dy + 1,
                      cRight,
                      light,
                      1
                    );
                    drawPixelLine(
                      frame,
                      ox + cox - dx,
                      oy + coy - dy,
                      ox + cox + dx,
                      oy + coy + dy,
                      cCore,
                      light,
                      thick
                    );
                  }
                  break;
                }
                case 'METEOR': {
                  const count = Math.max(1, Math.min(12, Math.round(evalNum(args.n, p, 6))));
                  for (let k = 0; k < count; k++) {
                    const tx = (rng() - 0.5) * 70 * scale;
                    const ty = (rng() - 0.5) * 20 * scale;
                    const delay = (k / count) * 0.5;
                    const rad = (3 + (k % 3)) * scale;
                    const lt = (rawP - delay) / 0.5;
                    if (lt < 0 || lt > 1) continue;
                    const ix = ox + tx;
                    const iy = oy + ty;
                    if (lt < 0.55) {
                      if (layer !== 'front') continue;
                      const fall = lt / 0.55;
                      const mx = ix - (1 - fall) * 44 * scale;
                      const my = iy - (1 - fall) * 74 * scale;
                      drawPixelLine(
                        frame,
                        mx,
                        my,
                        mx - 14 * scale,
                        my - 22 * scale,
                        resolveColor(palette, 2, fall, 255),
                        light,
                        2
                      );
                      drawPixelLine(
                        frame,
                        mx,
                        my,
                        mx - 8 * scale,
                        my - 13 * scale,
                        resolveColor(palette, 1, fall, 255),
                        light,
                        1
                      );
                      drawPixelCircle(
                        frame,
                        mx,
                        my,
                        rad,
                        resolveColor(palette, Math.min(palette.length - 1, 4), fall, 255)
                      );
                      drawPixelCircle(
                        frame,
                        mx + 1,
                        my + 1,
                        Math.max(1, rad - 1),
                        resolveColor(palette, 0, fall, 255),
                        light
                      );
                    } else {
                      const bt = (lt - 0.55) / 0.45;
                      if (layer === 'back') {
                        drawPixelRing(
                          frame,
                          ix,
                          iy,
                          (4 + bt * 24) * scale,
                          (4 + bt * 24) * 0.45 * scale,
                          resolveColor(palette, 3, bt, 255),
                          light,
                          2
                        );
                      } else {
                        const r = Math.max(0, Math.round(Math.sin(bt * Math.PI) * 11 * scale));
                        if (r > 0) {
                          drawPixelCircle(
                            frame,
                            ix,
                            iy - bt * 5 * scale,
                            r,
                            resolveColor(palette, bt < 0.35 ? 0 : bt < 0.7 ? 1 : 2, bt, 255),
                            light
                          );
                        }
                      }
                    }
                  }
                  break;
                }
                case 'VORTEX': {
                  const count = Math.max(2, Math.min(36, Math.round(evalNum(args.n, p, 16))));
                  const rx = evalNum(args.rx ?? args.r, p, 24) * scale;
                  const rise = evalNum(args.rise, p, 44) * scale;
                  const spin = evalNum(args.spin, p, 9.0);
                  const isBack = layer === 'back';
                  for (let i = 0; i < count; i++) {
                    const ph = (i / count) * Math.PI * 2 + rawP * spin;
                    const behind = Math.sin(ph) < 0;
                    if (phase.layer === 'both' && behind !== isBack) continue;
                    const hProg = (rawP + (i % 4) * 0.14) % 1;
                    const curRx = rx * (0.4 + hProg * 0.7);
                    const px = ox + Math.cos(ph) * curRx;
                    const py = oy - hProg * rise + Math.sin(ph) * 5 * scale;
                    const vCol = resolveColor(palette, i % palette.length, hProg, 255);
                    drawPixelCircle(frame, px, py, i % 3 === 0 ? 2 : 1, vCol, light);
                  }
                  break;
                }
                case 'SPIKES': {
                  const count = Math.max(1, Math.min(9, Math.round(evalNum(args.n, p, 5))));
                  const maxH = evalNum(args.h, p, 22) * scale;
                  const spread = evalNum(args.spread, p, 36) * scale;
                  const grow = Math.min(1, rawP * 2.6);
                  const fade = rawP > 0.65 ? 1 - (rawP - 0.65) / 0.35 : 1;
                  const midIdx = Math.floor(count / 2);
                  for (let i = 0; i < count; i++) {
                    const sx = ox + (count === 1 ? 0 : (i / (count - 1) - 0.5) * spread);
                    const hFactor = i === midIdx ? 1.0 : i % 2 === 0 ? 0.65 : 0.8;
                    const curH = Math.round(maxH * hFactor * grow);
                    for (let py = 0; py < curH; py++) {
                      const halfW = Math.max(
                        0,
                        Math.round((1 - py / Math.max(1, curH)) * 3 * scale)
                      );
                      for (let px = -halfW; px <= halfW; px++) {
                        if (!bayerTest(sx + px, oy - py, fade)) continue;
                        const cIdx = px === 0 ? 0 : px < 0 ? 1 : Math.min(palette.length - 1, 2);
                        plotPixel(
                          frame,
                          sx + px,
                          oy - py,
                          resolveColor(palette, cIdx, rawP, 255),
                          light
                        );
                      }
                    }
                  }
                  break;
                }
                case 'FLAME': {
                  const count = Math.max(4, Math.min(64, Math.round(evalNum(args.n, p, 28))));
                  const spread = evalNum(args.spread, p, 26) * scale;
                  const rise = evalNum(args.rise, p, 32) * scale;
                  const isBack = layer === 'back';
                  for (let i = 0; i < count; i++) {
                    const fOx = (rng() - 0.5) * spread;
                    const fOy = (rng() - 0.5) * 8 * scale;
                    const fRise = rise * (0.55 + rng() * 0.65);
                    const fPhase = rng() * Math.PI * 2;
                    const delay = rng() * 0.35;
                    const back = i % 3 === 0;
                    if (phase.layer === 'both' && back !== isBack) continue;
                    const lt = (rawP - delay) / (1 - delay);
                    if (lt < 0 || lt > 1) continue;
                    const fx = ox + fOx + Math.sin(lt * 10 + fPhase) * 3 * scale;
                    const fy = oy + fOy - lt * fRise;
                    const r = Math.max(0, Math.round((1 - lt) * 3.2 * scale));
                    const cIdx =
                      lt < 0.2
                        ? 0
                        : lt < 0.45
                          ? 1
                          : lt < 0.75
                            ? 2
                            : Math.min(palette.length - 1, 3);
                    drawPixelCircle(
                      frame,
                      fx,
                      fy,
                      r,
                      resolveColor(palette, cIdx, lt, 255),
                      lt < 0.65 ? light : 0
                    );
                  }
                  break;
                }
                case 'STREAKS': {
                  const count = Math.max(4, Math.min(64, Math.round(evalNum(args.n, p, 34))));
                  const vx = evalNum(args.vx, p, -26);
                  const vy = evalNum(args.vy, p, 95);
                  const dx = evalNum(args.dx, p, -2);
                  const dy = evalNum(args.dy, p, 5);
                  for (let k = 0; k < count; k++) {
                    const u = rng();
                    const v = rng();
                    const spd = 0.7 + rng() * 0.6;
                    const px = (((u * fw + rawP * vx * spd) % fw) + fw) % fw;
                    const py = (((v * fh + rawP * vy * spd) % fh) + fh) % fh;
                    if (dx === 0 && dy === 0) {
                      plotPixel(
                        frame,
                        px,
                        py,
                        resolveColor(palette, k % palette.length, rawP, 255),
                        light
                      );
                    } else {
                      drawPixelLine(frame, px, py, px + dx, py + dy, col, light, 1);
                      if (vy > 0 && py > fh - 16) {
                        plotPixel(frame, px + dx, py + dy, resolveColor(palette, 1, rawP, 255));
                      }
                    }
                  }
                  break;
                }
                case 'GHOSTS': {
                  const count = Math.max(2, Math.min(8, Math.round(evalNum(args.n, p, 4))));
                  const dx = evalNum(args.dx, p, 44) * scale;
                  for (let i = 0; i < count; i++) {
                    const gt = Math.max(0, rawP - i * 0.09);
                    if (gt <= 0 || gt > 0.7) continue;
                    const fade = 1 - gt / 0.7;
                    const gx = ox + dx * (i / count) - dx * 0.5;
                    const gCol = resolveColor(palette, i % 2, gt, 255);
                    for (let py = -14; py <= 0; py++) {
                      for (let px = -5; px <= 5; px++) {
                        if (bayerTest(gx + px, oy + py, fade * 0.85)) {
                          plotPixel(frame, gx + px, oy + py, gCol, light);
                        }
                      }
                    }
                  }
                  break;
                }
                case 'BOLT': {
                  const bx0 = cx + evalNum(args.x0 ?? args.x, p, 0) * scale;
                  const by0 = cy + evalNum(args.y0 ?? args.y, p, -68) * scale;
                  const bx1 = cx + evalNum(args.x1, p, 0) * scale;
                  const by1 = cy + evalNum(args.y1, p, 0) * scale;
                  const segs = Math.max(2, Math.min(24, Math.round(evalNum(args.segs, p, 9))));
                  const jitter = evalNum(args.jitter, p, 18) * scale;
                  const forks = Math.max(0, Math.min(6, Math.round(evalNum(args.forks, p, 2))));
                  const w = Math.max(1, Math.round(evalNum(args.w ?? args.thick, p, 2) * scale));
                  const flicker = evalNum(args.flicker, p, 24);
                  const flk = flicker > 0 ? Math.floor(rawP * flicker) % 2 === 0 : true;
                  const boltCol = resolveColor(
                    palette,
                    flk ? (args.col ?? 0) : (args.col2 ?? 1),
                    p,
                    alpha
                  );
                  const forkCol = resolveColor(palette, args.forkcol ?? args.col2 ?? 2, p, alpha);
                  const ddx = bx1 - bx0;
                  const ddy = by1 - by0;
                  const len = Math.max(1, Math.hypot(ddx, ddy));
                  const nx = -ddy / len;
                  const ny = ddx / len;
                  const ux = ddx / len;
                  const uy = ddy / len;
                  const pts = [];
                  for (let s = 0; s <= segs; s++) {
                    const u = s / segs;
                    const j = s === 0 || s === segs ? 0 : (rng() - 0.5) * jitter;
                    pts.push({
                      x: bx0 + ddx * u + nx * j,
                      y: by0 + ddy * u + ny * j,
                    });
                  }
                  for (let s = 0; s < segs; s++) {
                    drawPixelLine(
                      frame,
                      pts[s].x,
                      pts[s].y,
                      pts[s + 1].x,
                      pts[s + 1].y,
                      boltCol,
                      light,
                      w
                    );
                  }
                  for (let f = 0; f < forks; f++) {
                    const idx = Math.min(
                      segs - 1,
                      Math.max(1, Math.round(((f + 1) * segs) / (forks + 1) - 0.6))
                    );
                    const dir = f % 2 === 0 ? 1 : -1;
                    const perpLen = (14 + f) * scale * dir;
                    const fwdLen = 14 * scale;
                    const fx0 = pts[idx].x;
                    const fy0 = pts[idx].y;
                    const fx1 = fx0 + nx * perpLen + ux * fwdLen;
                    const fy1 = fy0 + ny * perpLen + uy * fwdLen;
                    drawPixelLine(frame, fx0, fy0, fx1, fy1, forkCol, light, 1);
                  }
                  break;
                }
                case 'TENDRILS': {
                  const count = Math.max(2, Math.min(16, Math.round(evalNum(args.n, p, 6))));
                  const spread = evalNum(args.spread, p, 35) * scale;
                  const maxH = evalNum(args.h, p, 34) * scale;
                  const sway = evalNum(args.sway, p, 3) * scale;
                  const isBack = layer === 'back';
                  const grow = Math.min(1, rawP * 2.2);
                  const fade = rawP > 0.65 ? 1 - (rawP - 0.65) / 0.35 : 1;
                  for (let i = 0; i < count; i++) {
                    const back = i % 2 === 0;
                    const tx = ox + (rng() - 0.5) * spread;
                    const th = Math.round(maxH * (0.72 + rng() * 0.62) * grow);
                    const ph = rng() * Math.PI * 2;
                    if (phase.layer === 'both' && back !== isBack) continue;
                    for (let py = 0; py < th; py++) {
                      if (!bayerTest(tx, oy - py, fade)) continue;
                      const sx = tx + Math.sin(py * 0.25 + rawP * 6 + ph) * sway;
                      const isTip = py > th - 3;
                      const cIdx = isTip
                        ? (args.tipcol ?? 2)
                        : py % 3 === 0
                          ? (args.col2 ?? 1)
                          : (args.col ?? 0);
                      plotPixel(
                        frame,
                        sx,
                        oy - py,
                        resolveColor(palette, cIdx, rawP, 255),
                        isTip ? light : 0
                      );
                      if (!isTip && py < th * 0.6) {
                        plotPixel(
                          frame,
                          sx + 1,
                          oy - py,
                          resolveColor(palette, args.col ?? 0, rawP, 255),
                          0
                        );
                      }
                    }
                  }
                  break;
                }
                case 'BURST': {
                  const count = Math.max(1, Math.min(96, Math.round(evalNum(args.n, p, 20))));
                  const grav = evalNum(args.grav, p, 20) * scale;
                  const sz = Math.max(1, Math.round(evalNum(args.size, p, 1) * scale));
                  for (let k = 0; k < count; k++) {
                    const ang = rng() * Math.PI * 2;
                    const spd =
                      (args.speed && typeof args.speed === 'object' && args.speed.range
                        ? args.speed.from + (args.speed.to - args.speed.from) * rng()
                        : evalNum(args.speed, p, 28)) * scale;
                    const pt = rawP;
                    let px;
                    let py;
                    if (isScreenSpace) {
                      const sx = rng() * fw;
                      const sy = rng() * fh;
                      px = (((sx + Math.cos(ang) * spd * pt) % fw) + fw) % fw;
                      py = (((sy + grav * pt * 1.4) % fh) + fh) % fh;
                    } else {
                      px = ox + Math.cos(ang) * spd * pt;
                      py = oy + Math.sin(ang) * spd * pt * 0.72 + 0.5 * grav * pt * pt;
                    }
                    const pAlpha = Math.round(
                      Math.max(0, 255 * (1 - pt * (isScreenSpace ? 0.25 : 0.85)))
                    );
                    const pCol = resolveColor(palette, args.col ?? 0, pt, pAlpha);
                    const pLight =
                      args.glow !== undefined && args.glow !== false
                        ? resolveColor(
                            palette,
                            args.glow === true ? 0 : args.glow,
                            pt,
                            Math.round(pAlpha * 0.7)
                          )
                        : 0;
                    if (sz <= 1) plotPixel(frame, px, py, pCol, pLight);
                    else drawPixelRect(frame, px, py, sz, sz, pCol, pLight);
                  }
                  break;
                }
                case 'SPARK': {
                  const count = Math.max(1, Math.min(48, Math.round(evalNum(args.n, p, 10))));
                  const rad = evalNum(args.r, p, 16) * scale;
                  const arm = Math.max(1, Math.round(evalNum(args.arm, p, 2) * scale));
                  for (let k = 0; k < count; k++) {
                    const ang = rng() * Math.PI * 2 + rawP * 1.4;
                    const dist = (0.3 + rng() * 0.7) * rad;
                    const px = ox + Math.cos(ang) * dist;
                    const py = oy + Math.sin(ang) * dist * 0.65;
                    drawPixelSparkle(frame, px, py, arm, col, light);
                  }
                  break;
                }
                case 'WAVE': {
                  const rad = Math.max(2, evalNum(args.r, p, 20) * scale);
                  const amp = evalNum(args.amp, p, 3) * scale;
                  const freq = evalNum(args.freq, p, 0.35);
                  const steps = Math.max(24, Math.ceil(rad * 4));
                  for (let s = 0; s < steps; s++) {
                    const ang = (s / steps) * Math.PI * 2;
                    const wobble = Math.sin(s * freq + rawP * 14) * amp;
                    const px = ox + Math.cos(ang) * (rad + wobble);
                    const py = oy + Math.sin(ang) * (rad + wobble) * 0.55;
                    plotPixel(frame, px, py, col, light);
                  }
                  break;
                }
                case 'FRACTAL': {
                  const kind = String(args.kind || 'branch').toLowerCase();
                  const depth = Math.max(1, Math.min(4, Math.round(evalNum(args.depth, p, 3))));
                  const len = Math.max(3, evalNum(args.len, p, 16) * scale);
                  const spread = evalNum(args.spread, p, 30);
                  const baseAngle = evalNum(args.angle, p, -90);
                  const frameRng = createRng(seed + Math.floor(rawP * 12) * 17 + oi);
                  if (kind === 'crystal' || kind === 'koch') {
                    const arms = kind === 'crystal' ? 6 : 4;
                    for (let a = 0; a < arms; a++) {
                      drawFractalBranch(
                        frame,
                        ox,
                        oy,
                        len * 0.55,
                        baseAngle + (360 / arms) * a + rawP * 35,
                        Math.min(3, depth),
                        spread,
                        frameRng,
                        col,
                        light,
                        0
                      );
                    }
                  } else {
                    drawFractalBranch(
                      frame,
                      ox,
                      oy,
                      len,
                      baseAngle,
                      depth,
                      spread,
                      frameRng,
                      col,
                      light,
                      kind === 'bolt' ? 24 : 8
                    );
                  }
                  break;
                }
                case 'SMOKE': {
                  const count = Math.max(1, Math.min(40, Math.round(evalNum(args.n, p, 12))));
                  const rise = evalNum(args.rise, p, 22) * scale;
                  const spread = evalNum(args.spread, p, 16) * scale;
                  const rad = Math.max(1, evalNum(args.r, p, 4) * scale);
                  for (let k = 0; k < count; k++) {
                    const phaseOffset = rng() * 0.4;
                    const lp = Math.max(0, Math.min(1, (rawP + phaseOffset) % 1));
                    const px = ox + (rng() - 0.5) * spread * (0.4 + lp);
                    const py = oy - lp * rise;
                    const pr = Math.max(1, Math.round(rad * (1 - lp * 0.6)));
                    const sCol = resolveColor(
                      palette,
                      args.col ?? 1,
                      lp,
                      Math.round(210 * (1 - lp))
                    );
                    for (let dy = -pr; dy <= pr; dy++) {
                      for (let dx = -pr; dx <= pr; dx++) {
                        if (
                          dx * dx + dy * dy <= pr * pr &&
                          bayerTest(Math.floor(px + dx), Math.floor(py + dy), 1 - lp * 0.7)
                        ) {
                          plotPixel(frame, px + dx, py + dy, sCol, 0);
                        }
                      }
                    }
                  }
                  break;
                }
                case 'DITHER': {
                  const r = Math.max(2, Math.round(evalNum(args.r, p, 14) * scale));
                  const density = Math.max(0, Math.min(1, evalNum(args.density, p, 1 - rawP)));
                  for (let dy = -r; dy <= r; dy++) {
                    for (let dx = -r; dx <= r; dx++) {
                      if (
                        dx * dx + dy * dy <= r * r &&
                        bayerTest(Math.floor(ox + dx), Math.floor(oy + dy), density)
                      ) {
                        plotPixel(frame, ox + dx, oy + dy, col, light);
                      }
                    }
                  }
                  break;
                }
                case 'CALL': {
                  const presetId = String(positional[0] || args.preset || args.id || '').trim();
                  if (presetId && typeof helpers.resolvePreset === 'function') {
                    const key = `${pi}:${oi}:${presetId}`;
                    let sub = subEffects.get(key);
                    if (!sub) {
                      sub = helpers.resolvePreset(presetId, {
                        x: ox,
                        y: oy,
                        scale: evalNum(args.scale, p, scale),
                        palette,
                        duration: (phase.end - phase.start) * duration,
                      });
                      if (sub) subEffects.set(key, sub);
                    }
                    sub?.seek?.(rawP * (phase.end - phase.start) * duration);
                    sub?.draw?.(frame, layer);
                  }
                  break;
                }
                default:
                  break;
              }
            }
          }
        },
      };
    },
  };
}
