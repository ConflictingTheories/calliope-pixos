/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  bayerTest,
  createRng,
  drawPixelCircle,
  drawPixelLine,
  drawPixelRect,
  drawPixelRing,
  drawPixelSparkle,
  plotPixel,
} from './PixelVfxBuffer.js';
import { evalNum, resolveColor, drawFractalBranch } from './pxfxParser.js';

/**
 * Executes extended PixoFX opcodes (METEOR through CALL).
 */
export function executeAdvancedPxfxOp({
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
}) {
  switch (op) {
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
          const halfW = Math.max(0, Math.round((1 - py / Math.max(1, curH)) * 3 * scale));
          for (let px = -halfW; px <= halfW; px++) {
            if (!bayerTest(sx + px, oy - py, fade)) continue;
            const cIdx = px === 0 ? 0 : px < 0 ? 1 : Math.min(palette.length - 1, 2);
            plotPixel(frame, sx + px, oy - py, resolveColor(palette, cIdx, rawP, 255), light);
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
        const cIdx = lt < 0.2 ? 0 : lt < 0.45 ? 1 : lt < 0.75 ? 2 : Math.min(palette.length - 1, 3);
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
          plotPixel(frame, px, py, resolveColor(palette, k % palette.length, rawP, 255), light);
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
      const boltCol = resolveColor(palette, flk ? (args.col ?? 0) : (args.col2 ?? 1), p, alpha);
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
        drawPixelLine(frame, pts[s].x, pts[s].y, pts[s + 1].x, pts[s + 1].y, boltCol, light, w);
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
          plotPixel(frame, sx, oy - py, resolveColor(palette, cIdx, rawP, 255), isTip ? light : 0);
          if (!isTip && py < th * 0.6) {
            plotPixel(frame, sx + 1, oy - py, resolveColor(palette, args.col ?? 0, rawP, 255), 0);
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
        const pAlpha = Math.round(Math.max(0, 255 * (1 - pt * (isScreenSpace ? 0.25 : 0.85))));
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
        const sCol = resolveColor(palette, args.col ?? 1, lp, Math.round(210 * (1 - lp)));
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
