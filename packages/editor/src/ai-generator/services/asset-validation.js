/**
 * ---------------------------------------------------------------
 *                AI Generator - Asset Validation
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Validates generated assets to ensure they are usable.
 * Includes image processing for proper formatting.
 */

import { SPRITESHEET_LAYOUTS, calculateFrameCoordinates } from './dsl-specifications.js';
import { ASSET_LAYOUTS } from 'pixospritz-specs/asset-layouts';
import { measureSpritesheetMetrics } from './image-postprocessor.js';

/**
 * Validate sprite configuration JSON
 * Fixes common issues and ensures frame coordinates are correct
 * @param {Object} config - Config.
 * @param {string} [layoutName] - Layout name.
 * @returns {Record<string, any>}
 */
export function validateSpriteConfig(config, layoutName = 'character4') {
  const errors = [];
  const warnings = [];
  const fixes = [];

  // Get expected layout
  const layout = SPRITESHEET_LAYOUTS[layoutName];
  if (!layout) {
    errors.push(`Unknown layout: ${layoutName}`);
    return { valid: false, errors, warnings, fixes, config };
  }

  // Clone config for modifications
  const fixed = { ...config };

  // Validate type
  if (!fixed.type) {
    fixed.type = 'sprite';
    fixes.push('Added missing type: sprite');
  }

  // Validate and fix sheetSize
  const expectedSheetSize = layout.sheetSize;
  if (!fixed.sheetSize || !Array.isArray(fixed.sheetSize) || fixed.sheetSize.length !== 2) {
    fixed.sheetSize = expectedSheetSize;
    fixes.push(`Set sheetSize to ${expectedSheetSize.join('x')}`);
  } else if (
    fixed.sheetSize[0] !== expectedSheetSize[0] ||
    fixed.sheetSize[1] !== expectedSheetSize[1]
  ) {
    warnings.push(
      `sheetSize ${fixed.sheetSize.join('x')} doesn't match expected ${expectedSheetSize.join('x')}`
    );
  }

  // Validate and fix tileSize
  if (!fixed.tileSize || !Array.isArray(fixed.tileSize) || fixed.tileSize.length !== 2) {
    fixed.tileSize = layout.tileSize;
    fixes.push(`Set tileSize to ${layout.tileSize.join('x')}`);
  }

  // CRITICAL: Recalculate frame coordinates to ensure correctness
  const correctFrames = calculateFrameCoordinates(layout);

  // Check if frames are correct
  let framesCorrect = true;
  if (!fixed.frames || typeof fixed.frames !== 'object') {
    framesCorrect = false;
  } else {
    for (const dir of layout.directions) {
      if (!fixed.frames[dir] || !Array.isArray(fixed.frames[dir])) {
        framesCorrect = false;
        break;
      }
      for (let i = 0; i < layout.framesPerDirection; i++) {
        const expected = correctFrames[dir][i];
        const actual = fixed.frames[dir][i];
        if (!actual || actual[0] !== expected[0] || actual[1] !== expected[1]) {
          framesCorrect = false;
          break;
        }
      }
      if (!framesCorrect) break;
    }
  }

  if (!framesCorrect) {
    fixed.frames = correctFrames;
    fixes.push('Recalculated frame coordinates based on layout');
  }

  // Validate drawOffset
  if (!fixed.drawOffset || typeof fixed.drawOffset !== 'object') {
    fixed.drawOffset = {};
    for (const dir of layout.directions) {
      fixed.drawOffset[dir] = [-0.15, -0.15, -1];
    }
    fixes.push('Generated default drawOffset');
  }

  // Validate hotspotOffset
  if (
    !fixed.hotspotOffset ||
    !Array.isArray(fixed.hotspotOffset) ||
    fixed.hotspotOffset.length !== 3
  ) {
    fixed.hotspotOffset = [0.5, 0.5, 0];
    fixes.push('Set default hotspotOffset');
  }

  // Validate src
  if (!fixed.src) {
    errors.push('Missing src (spritesheet image path)');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    fixes,
    config: fixed,
  };
}

/**
 * Pre-commit pixel validation gate for processed spritesheets.
 * Checks dimensions, corner transparency (alpha===0), per-frame opaque ratio (3%-85%),
 * and foot-baseline Y variance (<= 2px).
 * @param {[number, number, number, number]} rgba - RGBA.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @param {{ layout?: any, cols?: any, rows?: any, expectedWidth?: number, expectedHeight?: number }} [options] - Options.
 * @returns {{ valid: boolean, errors: Array<any>, warnings: Array<any>, metrics: any }}
 */
export function validateSpritesheetPixels(rgba, width, height, options = {}) {
  const layout = options.layout || ASSET_LAYOUTS.tacticalUnitSprite;
  const cols = options.cols ?? layout.cols ?? 4;
  const rows = options.rows ?? layout.views?.length ?? layout.rows ?? 2;
  const expectedWidth =
    options.expectedWidth ?? (layout.frameWidth ? layout.frameWidth * cols : width);
  const expectedHeight =
    options.expectedHeight ?? (layout.frameHeight ? layout.frameHeight * rows : height);
  const rules = layout.validation || {
    minOpaqueRatio: 0.03,
    maxOpaqueRatio: 0.85,
    maxFootYVariancePx: 2,
    requireTransparentCorners: true,
  };

  const errors = [];
  const warnings = [];

  if (width !== expectedWidth || height !== expectedHeight) {
    errors.push(
      `Expected spritesheet dimensions ${expectedWidth}x${expectedHeight}, got ${width}x${height}`
    );
  }

  const metrics = measureSpritesheetMetrics(rgba, width, height, { cols, rows });

  if (rules.requireTransparentCorners && !metrics.cornersTransparent) {
    errors.push('Spritesheet corners are not transparent (alpha must equal 0)');
  }

  for (const frame of metrics.frames) {
    if (frame.opaqueRatio < rules.minOpaqueRatio) {
      errors.push(
        `Frame [${frame.row},${frame.col}] opaque ratio ${(frame.opaqueRatio * 100).toFixed(1)}% is below minimum ${(rules.minOpaqueRatio * 100).toFixed(0)}%`
      );
    } else if (frame.opaqueRatio > rules.maxOpaqueRatio) {
      errors.push(
        `Frame [${frame.row},${frame.col}] opaque ratio ${(frame.opaqueRatio * 100).toFixed(1)}% exceeds maximum ${(rules.maxOpaqueRatio * 100).toFixed(0)}%`
      );
    }
  }

  if (metrics.footYVariance > rules.maxFootYVariancePx) {
    errors.push(
      `Foot baseline Y variance is ${metrics.footYVariance}px (maximum allowed: ${rules.maxFootYVariancePx}px)`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    metrics,
  };
}

/**
 * Validate cutscene script content (SpritzCut 2.0 + VN & Live 3D Stage Mode).
 * @param {React.ReactNode} content - Content.
 * @returns {{ valid: boolean, errors: Array<any>, warnings: Array<any>, content: any }}
 */
export function validateCutscene(content) {
  const errors = [];
  const warnings = [];
  const lines = content.split('\n');

  let hasBackdrop = false;
  let hasStageMode = false;
  let hasCharacters = false;
  let hasDialogue = false;
  let hasAction = false;
  let hasEnd = false;
  let parallelDepth = 0;
  let ifDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

    if (trimmed.startsWith('@backdrop')) hasBackdrop = true;
    if (trimmed.startsWith('@stagemode') || trimmed.startsWith('@live3d')) hasStageMode = true;
    if (trimmed.startsWith('@char')) hasCharacters = true;
    if (trimmed.match(/^[A-Za-z_][A-Za-z0-9_]*:/)) hasDialogue = true;
    if (
      trimmed.startsWith('@camera') ||
      trimmed.startsWith('@sprite') ||
      trimmed.startsWith('@vfx') ||
      trimmed.startsWith('@effect') ||
      trimmed.startsWith('@hitstop') ||
      trimmed.startsWith('@timescale') ||
      trimmed.startsWith('@damage') ||
      trimmed.startsWith('@do ')
    ) {
      hasAction = true;
    }
    if (trimmed === '@parallel') parallelDepth++;
    if (trimmed === '@endparallel') {
      parallelDepth--;
      if (parallelDepth < 0) errors.push(`Line ${i + 1}: unmatched @endparallel`);
    }
    if (trimmed.startsWith('@if ')) ifDepth++;
    if (trimmed === '@endif') {
      ifDepth--;
      if (ifDepth < 0) errors.push(`Line ${i + 1}: unmatched @endif`);
    }
    if (trimmed === '@end') hasEnd = true;

    if (trimmed.startsWith('@do ') && !trimmed.includes('[name=')) {
      if (trimmed.includes('playBgm') || trimmed.includes('playSfx')) {
        warnings.push(`Audio command may be missing [name=] parameter: ${trimmed}`);
      }
    }
  }

  if (parallelDepth > 0) errors.push('Unclosed @parallel block (missing @endparallel)');
  if (ifDepth > 0) errors.push('Unclosed @if block (missing @endif)');
  if (!hasBackdrop && !hasStageMode) {
    warnings.push('Missing @backdrop (running in Live 3D Stage Mode)');
  }
  if (!hasCharacters && !hasStageMode) warnings.push('No @char definitions found');
  if (!hasDialogue && !hasAction)
    errors.push('No dialogue or stage actions found - cutscene appears empty');
  if (!hasEnd) {
    errors.push('Missing @end command');
    content += '\n\n@end';
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    content,
  };
}

/**
 * Validate PixosScript (Lua) content with block-balance & syntax verification.
 * @param {React.ReactNode} content - Content.
 * @returns {{ valid: boolean, errors: Array<any>, warnings: Array<any>, content: any }}
 */
export function validateScript(content) {
  const errors = [];
  const warnings = [];

  // Strip single-line comments and string literals before checking block balance
  const stripped = content
    .replace(/--[^\n]*/g, '')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');

  let blockDepth = 0;
  let repeatDepth = 0;
  const tokens = stripped.match(/\b(function|if|for|while|repeat|until|end)\b/g) || [];
  for (const tok of tokens) {
    if (tok === 'function' || tok === 'if' || tok === 'for' || tok === 'while') {
      blockDepth++;
    } else if (tok === 'repeat') {
      repeatDepth++;
    } else if (tok === 'until') {
      repeatDepth--;
      if (repeatDepth < 0) errors.push('Syntax error: unmatched "until"');
    } else if (tok === 'end') {
      blockDepth--;
      if (blockDepth < 0) errors.push('Syntax error: unexpected "end"');
    }
  }
  if (blockDepth > 0) errors.push(`Syntax error: ${blockDepth} unclosed block(s) missing "end"`);
  if (repeatDepth > 0)
    errors.push(`Syntax error: ${repeatDepth} unclosed "repeat" block(s) missing "until"`);

  // Check balanced parentheses
  let parens = 0;
  for (const ch of stripped) {
    if (ch === '(') parens++;
    else if (ch === ')') parens--;
    if (parens < 0) {
      errors.push('Syntax error: unmatched ")"');
      break;
    }
  }
  if (parens > 0) errors.push('Syntax error: unclosed "("');

  // Check for common API usage
  const hasLocalVars = content.includes('local ');
  const usesPixosApi = content.includes('pixos.');
  const hasReturn = content.includes('return');

  if (!hasLocalVars) {
    warnings.push('No local variables found - may pollute global scope');
  }

  if (!usesPixosApi) {
    warnings.push('No pixos API calls found - script may not interact with game');
  }

  if (content.includes('pixos.play_pxc_cutscene') || content.includes('pixos.sprite_dialogue')) {
    if (!content.includes('pixos.sync')) {
      warnings.push('Async operations detected without pixos.sync() - may cause timing issues');
    }
  }

  if (content.includes('triggers/') || content.includes('trigger')) {
    if (!hasReturn) {
      warnings.push('Trigger scripts should end with "return nil"');
      content += '\n\nreturn nil';
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    content,
  };
}

/**
 * Validate manifest.json
 * @param {Record<string, any>} manifest - Manifest.
 * @returns {{ valid: boolean, errors: Array<any>, warnings: Array<any>, manifest: Record<string, any> }}
 */
export function validateManifest(manifest) {
  const errors = [];
  const warnings = [];

  if (
    !manifest.initialZones ||
    !Array.isArray(manifest.initialZones) ||
    manifest.initialZones.length === 0
  ) {
    errors.push('initialZones is required and must contain at least one zone');
  }

  // Check that referenced assets exist in declarations
  if (manifest.initialZones && manifest.maps) {
    for (const zone of manifest.initialZones) {
      if (!manifest.maps.includes(zone)) {
        warnings.push(`initialZone "${zone}" not listed in maps array`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    manifest,
  };
}

/**
 * Post-process portrait image to ensure clean result
 * - Center crop to square
 * - Remove any extra elements outside the portrait area
 * @param {*} base64 - Base64.
 * @param {number} [targetSize] - Target size.
 * @returns {Promise<Promise>}
 */
export async function processPortraitImage(base64, targetSize = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;

      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;

      // Calculate center crop
      const srcSize = Math.min(img.width, img.height);
      const srcX = (img.width - srcSize) / 2;
      const srcY = (img.height - srcSize) / 2;

      // For portraits, we want to focus on the upper portion (face area)
      // Adjust srcY to capture more of the top
      const adjustedSrcY = Math.max(0, srcY * 0.3);

      ctx.drawImage(img, srcX, adjustedSrcY, srcSize, srcSize, 0, 0, targetSize, targetSize);

      const result = canvas.toDataURL('image/png').split(',')[1];
      resolve(result);
    };
    img.onerror = () => reject(new Error('Failed to load portrait image'));
    img.src = `data:image/png;base64,${base64}`;
  });
}

/**
 * Process spritesheet to ensure proper grid alignment
 * - Resize to exact expected dimensions
 * - Apply pixel-perfect scaling
 */
/**
 * Removes solid or checkerboard background from an AI-generated spritesheet
 * and packs each cell cleanly into exact grid-aligned target cells.
 * @param {*} base64 - Base64.
 * @param {*} layout - Layout.
 * @returns {Promise<Promise>}
 */
export async function processSpritesheetImage(base64, layout) {
  const { sheetSize, tileSize, directions, framesPerDirection } = layout;
  const [expectedWidth, expectedHeight] = sheetSize;
  const cols = framesPerDirection || Math.max(1, Math.floor(expectedWidth / (tileSize?.[0] || 24)));
  const rows =
    (Array.isArray(directions) ? directions.length : directions) ||
    Math.max(1, Math.floor(expectedHeight / (tileSize?.[1] || 32)));
  const cellW = tileSize?.[0] || Math.floor(expectedWidth / cols);
  const cellH = tileSize?.[1] || Math.floor(expectedHeight / rows);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      // Step 1: Draw source onto temp canvas & key out opaque background if needed
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = img.width;
      srcCanvas.height = img.height;
      const sctx = srcCanvas.getContext('2d');
      sctx.drawImage(img, 0, 0);

      const imgData = sctx.getImageData(0, 0, img.width, img.height);
      const d = imgData.data;
      const cornerAlpha = d[3];
      if (cornerAlpha > 240) {
        const bgR = d[0];
        const bgG = d[1];
        const bgB = d[2];
        const tol = 28;
        for (let i = 0; i < d.length; i += 4) {
          const dr = Math.abs(d[i] - bgR);
          const dg = Math.abs(d[i + 1] - bgG);
          const db = Math.abs(d[i + 2] - bgB);
          if (dr < tol && dg < tol && db < tol) {
            d[i + 3] = 0;
          }
        }
        sctx.putImageData(imgData, 0, 0);
      }

      // Step 2: Slice source grid & pack each cell centered with aspect-preserving nearest-neighbor
      const outCanvas = document.createElement('canvas');
      outCanvas.width = expectedWidth;
      outCanvas.height = expectedHeight;
      const octx = outCanvas.getContext('2d');
      octx.imageSmoothingEnabled = false;

      const srcCellW = img.width / cols;
      const srcCellH = img.height / rows;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const sx = Math.floor(c * srcCellW);
          const sy = Math.floor(r * srcCellH);
          const sw = Math.floor(srcCellW);
          const sh = Math.floor(srcCellH);
          const scale = Math.min(cellW / sw, cellH / sh);
          const dw = Math.max(1, Math.round(sw * scale));
          const dh = Math.max(1, Math.round(sh * scale));
          const dx = c * cellW + Math.floor((cellW - dw) / 2);
          const dy = r * cellH + (cellH - dh); // bottom-align feet
          octx.drawImage(srcCanvas, sx, sy, sw, sh, dx, dy, dw, dh);
        }
      }

      const result = outCanvas.toDataURL('image/png').split(',')[1];
      resolve(result);
    };
    img.onerror = () => reject(new Error('Failed to load spritesheet image'));
    img.src = `data:image/png;base64,${base64}`;
  });
}

/**
 * Analyze generated spritesheet for quality issues
 * @param {*} base64 - Base64.
 * @param {*} layout - Layout.
 * @returns {Promise<Promise>}
 */
export async function analyzeSpritesheet(base64, layout) {
  const issues = [];

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const { tileSize, directions, framesPerDirection } = layout;
      const [tileWidth, tileHeight] = tileSize;

      // Check each frame for content
      for (let row = 0; row < directions.length; row++) {
        for (let col = 0; col < framesPerDirection; col++) {
          const x = col * tileWidth;
          const y = row * tileHeight;

          try {
            const frameData = ctx.getImageData(x, y, tileWidth, tileHeight);
            const pixels = frameData.data;

            // Check if frame has any content (non-transparent pixels)
            let hasContent = false;
            for (let i = 3; i < pixels.length; i += 4) {
              if (pixels[i] > 10) {
                // Alpha > 10
                hasContent = true;
                break;
              }
            }

            if (!hasContent) {
              issues.push(`Frame [${col}, ${row}] (${directions[row]}) appears empty`);
            }
          } catch (e) {
            issues.push(`Cannot analyze frame [${col}, ${row}]: ${e.message}`);
          }
        }
      }

      resolve({
        width: img.width,
        height: img.height,
        expectedWidth: layout.sheetSize[0],
        expectedHeight: layout.sheetSize[1],
        sizeMatch: img.width === layout.sheetSize[0] && img.height === layout.sheetSize[1],
        issues,
      });
    };
    img.onerror = () => reject(new Error('Failed to load image for analysis'));
    img.src = `data:image/png;base64,${base64}`;
  });
}

export default {
  validateSpriteConfig,
  validateCutscene,
  validateScript,
  validateManifest,
  processPortraitImage,
  processSpritesheetImage,
  analyzeSpritesheet,
};
