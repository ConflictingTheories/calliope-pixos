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
  plotPixel,
} from './PixelVfxBuffer.js';

import { PXFX_OPCODES, applyEase, evalNum, resolveColor, parsePxfx } from './pxfxParser.js';
import { executeAdvancedPxfxOp } from './pxfxAdvancedOps.js';

export { PXFX_OPCODES, parsePxfx };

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
                default:
                  executeAdvancedPxfxOp({
                    op,
                    args,
                    positional,
                    frame,
                    fw,
                    fh,
                    layer,
                    phase,
                    pi,
                    oi,
                    rawP,
                    p,
                    alpha,
                    col,
                    light,
                    isScreenSpace,
                    cx,
                    cy,
                    ox,
                    oy,
                    scale,
                    seed,
                    palette,
                    duration,
                    rng,
                    helpers,
                    subEffects,
                  });
                  break;
              }
            }
          }
        },
      };
    },
  };
}
