/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { validateCharacter, validateManifest } from 'pixospritz-specs/validator';
import { validateSemantics } from 'pixospritz-specs/semantic';
import { validatePackPlugin } from 'pixospritz-specs/pack';
import { validatePocketProfile } from 'pixospritz-specs';
import { ALL_KNOWN_TRANSITIONS } from 'pixospritz-core/engine/core/render/effects/TransitionManager.js';

export const ARM_MAX_TEXTURE_DIM = 1024;
export const ARM_MAX_PACKAGE_BYTES = 64 * 1024 * 1024; // 64 MB

/**
 * Reads width & height from PNG IHDR header bytes (offset 16..24) without DOM dependencies.
 * @param {Uint8Array} bytes
 * @returns {{ width: number, height: number }|null}
 */
export function readPngDimensions(bytes) {
  if (!bytes || bytes.length < 24) return null;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

/**
 * Reads ZIP JS entry.
 * @param {{ getText?: string, getUint8Array?: any, data?: any }} entry - Entry.
 * @param {boolean} asText - As text.
 * @returns {Promise<null>}
 */
async function readZipJsEntry(entry, asText) {
  if (!entry) return null;
  if (asText && typeof entry.getText === 'function') {
    return entry.getText();
  }
  if (!asText && typeof entry.getUint8Array === 'function') {
    return entry.getUint8Array();
  }
  if (entry.data?.getData) {
    const stream = new TransformStream();
    const promise = asText
      ? new Response(stream.readable).text()
      : new Response(stream.readable).arrayBuffer().then(b => new Uint8Array(b));
    await entry.data.getData(stream.writable);
    return promise;
  }
  return null;
}

/**
 * Normalizes JSZip, @zip.js/zip.js fs.FS, or plain Map<string, string|Uint8Array> archive into a uniform reader.
 * @param {string} source - Source.
 * @returns {Object|null}
 */
function createArchiveReader(source) {
  if (source && typeof source.file === 'function' && source.files) {
    const filePaths = Object.keys(source.files).filter(p => !source.files[p].dir);
    return {
      list: () => filePaths,
      has: p => Boolean(source.file(p)),
      readText: async p => {
        const entry = source.file(p);
        return entry && typeof entry.async === 'function' ? entry.async('string') : null;
      },
      readBytes: async p => {
        const entry = source.file(p);
        return entry && typeof entry.async === 'function' ? entry.async('uint8array') : null;
      },
    };
  }
  if (source && !(source instanceof Map) && (source.root || typeof source.entries === 'function')) {
    const entryMap = new Map();
    if (typeof source.entries === 'function') {
      for (const e of source.entries()) {
        if (e && !e.directory) {
          const p = String(e.fullName || e.name || '').replace(/^\/+/, '');
          if (p && !p.includes('__MACOSX')) entryMap.set(p, e);
        }
      }
    } else if (source.root) {
      const walk = (node, prefix = '') => {
        for (const child of node?.children || []) {
          const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
          const fullPath = child.fullName?.includes('/') ? child.fullName : parentPath;
          const cleanPath = String(fullPath || '').replace(/^\/+/, '');
          if (cleanPath.includes('__MACOSX') || child.name?.startsWith('._')) continue;
          if (child.directory) {
            walk(child, parentPath);
          } else if (cleanPath) {
            entryMap.set(cleanPath, child);
          }
        }
      };
      walk(source.root);
    }
    const filePaths = Array.from(entryMap.keys());
    return {
      list: () => filePaths,
      has: p => entryMap.has(p),
      readText: async p => readZipJsEntry(entryMap.get(p), true),
      readBytes: async p => readZipJsEntry(entryMap.get(p), false),
    };
  }
  if (source instanceof Map || (source && typeof source === 'object')) {
    const map = source instanceof Map ? source : new Map(Object.entries(source));
    return {
      list: () => Array.from(map.keys()),
      has: p => map.has(p),
      readText: async p => {
        const val = map.get(p);
        if (val == null) return null;
        if (typeof val === 'string') return val;
        if (val instanceof Uint8Array) return new TextDecoder().decode(val);
        return JSON.stringify(val);
      },
      readBytes: async p => {
        const val = map.get(p);
        if (val == null) return null;
        if (val instanceof Uint8Array) return val;
        if (typeof val === 'string') return new TextEncoder().encode(val);
        return new TextEncoder().encode(JSON.stringify(val));
      },
    };
  }
  return null;
}

/**
 * Runs automated pre-flight validation on a PixoSpritz project/archive:
 * 1. Manifest schema validation (`pixospritz-specs`)
 * 2. Semantic + asset-graph checks (`validateSemantics`)
 * 3. Map asset & portal target integrity checks
 * 4. ARM handheld texture-atlas (<= 1024x1024) and memory budget checks
 *
 * Every issue carries `filePath` so Studio can jump straight to the offending file.
 * @param {object} zipOrFiles - JSZip instance or Map/Record of path -> content
 * @returns {Promise<{ valid: boolean, errors: number, warnings: number, issues: Array<object>, stats: object }>}
 */
export async function runPreflightValidation(zipOrFiles) {
  const reader = createArchiveReader(zipOrFiles);
  if (!reader) {
    return {
      valid: false,
      errors: 1,
      warnings: 0,
      issues: [
        {
          code: 'no-archive',
          severity: 'error',
          filePath: 'manifest.json',
          message: 'No project archive loaded.',
        },
      ],
      stats: { fileCount: 0, totalBytes: 0, oversizedTextures: 0 },
    };
  }

  const issues = [];
  const files = reader.list();
  const fileSet = new Set(files);

  // 1. Manifest schema & semantic validation
  const manifestText = await reader.readText('manifest.json');
  let manifest = null;
  if (!manifestText) {
    issues.push({
      code: 'missing-manifest',
      severity: 'error',
      filePath: 'manifest.json',
      message: 'Package is missing root manifest.json',
    });
  } else {
    try {
      manifest = JSON.parse(manifestText);
      const schemaRes = validateManifest(manifest, { reportUnknownFields: false });
      for (const i of schemaRes.issues) {
        issues.push({ ...i, filePath: 'manifest.json' });
      }
      const semRes = validateSemantics(manifest, { archiveFiles: files });
      for (const i of semRes.issues) {
        issues.push({ ...i, filePath: 'manifest.json' });
      }
    } catch (err) {
      issues.push({
        code: 'invalid-manifest-json',
        severity: 'error',
        filePath: 'manifest.json',
        message: `manifest.json is not valid JSON: ${err.message}`,
      });
    }
  }

  // 2. Map & Portal Graph Integrity
  const mapIds = new Set(
    (manifest?.maps || []).map(m => (typeof m === 'string' ? m : m?.id || m?.name)).filter(Boolean)
  );
  const portalsByMap = new Map();
  const mapDocs = new Map();

  for (const mapId of mapIds) {
    const mapPath = `maps/${mapId}/map.json`;
    const cellsPath = `maps/${mapId}/cells.json`;
    if (!fileSet.has(mapPath)) {
      issues.push({
        code: 'missing-map-json',
        severity: 'error',
        filePath: 'manifest.json',
        message: `Declared map "${mapId}" is missing ${mapPath}`,
      });
      continue;
    }
    if (!fileSet.has(cellsPath)) {
      issues.push({
        code: 'missing-cells-json',
        severity: 'error',
        filePath: mapPath,
        message: `Map "${mapId}" is missing ${cellsPath}`,
      });
    }
    try {
      const mapDoc = JSON.parse(await reader.readText(mapPath));
      mapDocs.set(mapId, mapDoc);
      const spritePortals = (mapDoc.sprites || []).filter(
        sp =>
          sp && ((Array.isArray(sp.zones) && sp.zones.length > 0) || sp.type === 'furniture/portal')
      );
      const explicitPortals = Array.isArray(mapDoc.portals) ? mapDoc.portals : [];
      portalsByMap.set(mapId, [...explicitPortals, ...spritePortals]);

      // Check tileset reference
      if (mapDoc.tileset && !fileSet.has(`tilesets/${mapDoc.tileset}/tileset.json`)) {
        issues.push({
          code: 'missing-tileset',
          severity: 'error',
          filePath: mapPath,
          message: `Map "${mapId}" references missing tileset "${mapDoc.tileset}"`,
        });
      }

      // Check sprite references & out-of-bounds entities (Pre-Flight Cartridge Doctor)
      const bounds =
        Array.isArray(mapDoc.bounds) && mapDoc.bounds.length === 4 ? mapDoc.bounds : null;
      const checkBounds = (pos, kind, id) => {
        if (!bounds || !Array.isArray(pos) || pos.length < 2) return;
        const [minX, minY, maxX, maxY] = bounds;
        const [px, py] = pos;
        if (px < minX || py < minY || px >= maxX || py >= maxY) {
          issues.push({
            code: 'entity-out-of-bounds',
            severity: 'warning',
            filePath: mapPath,
            fixHint: `Move ${kind} "${id}" inside map bounds [${minX}, ${minY}, ${maxX}, ${maxY}]`,
            message: `Map "${mapId}" ${kind} "${id}" at [${px}, ${py}] is outside bounds [${minX}, ${minY}, ${maxX}, ${maxY}]`,
          });
        }
      };
      for (const sp of mapDoc.sprites || []) {
        const type = sp?.type || sp?.sprite;
        if (type && !fileSet.has(`sprites/${type}.json`)) {
          issues.push({
            code: 'missing-sprite-ref',
            severity: 'error',
            filePath: mapPath,
            fixHint: `Create sprites/${type}.json or update sprite type on "${sp.id || type}"`,
            message: `Map "${mapId}" references missing sprite "sprites/${type}.json"`,
          });
        }
        checkBounds(sp?.pos, 'sprite', sp?.id || type || 'unknown');
      }
      for (const obj of mapDoc.objects || []) {
        checkBounds(obj?.pos, 'object', obj?.id || obj?.type || 'object');
      }
      for (const portal of explicitPortals) {
        checkBounds(portal?.pos, 'portal', portal?.id || 'portal');
      }

      // Check trigger script paths
      const checkScriptRef = (scriptPath, label) => {
        if (!scriptPath || typeof scriptPath !== 'string') return;
        const clean = scriptPath.replace(/^\/+/, '');
        const candidates = [
          clean,
          `triggers/${clean}`,
          `triggers/${clean}.pxs`,
          `scripts/${clean}`,
          `scripts/${clean}.pxs`,
        ];
        if (!candidates.some(c => fileSet.has(c))) {
          issues.push({
            code: 'missing-script-ref',
            severity: 'warning',
            filePath: mapPath,
            message: `Map "${mapId}" ${label} references missing script "${scriptPath}"`,
          });
        }
      };
      if (mapDoc.selectTrigger) checkScriptRef(mapDoc.selectTrigger, 'selectTrigger');
      for (const sp of mapDoc.sprites || []) {
        if (sp?.scripts) {
          for (const [hook, ref] of Object.entries(sp.scripts)) {
            checkScriptRef(ref, `sprite "${sp.id || sp.type}" ${hook}`);
          }
        }
      }
    } catch (err) {
      issues.push({
        code: 'invalid-map-json',
        severity: 'error',
        filePath: mapPath,
        message: `${mapPath} is not valid JSON: ${err.message}`,
      });
    }
  }

  // Validate portal targets across all loaded maps
  for (const [mapId, portals] of portalsByMap.entries()) {
    const mapPath = `maps/${mapId}/map.json`;
    for (const portal of portals) {
      if (portal.targetUri) {
        if (!/^pxz:\/\/[^/#?]+\/[^/#?]+(?:#[^/?]+)?$/i.test(String(portal.targetUri).trim())) {
          issues.push({
            code: 'invalid-portal-uri',
            severity: 'error',
            filePath: mapPath,
            portalId: portal.id,
            message: `Portal "${portal.id}" in "${mapId}" has invalid federated URI "${portal.targetUri}"`,
          });
        }
        continue;
      }
      const targetMap = portal.targetMap || portal.targetZone || portal.zones?.[0];
      if (!targetMap) {
        issues.push({
          code: 'broken-portal-target',
          severity: 'error',
          filePath: mapPath,
          portalId: portal.id,
          message: `Portal "${portal.id}" in "${mapId}" is missing a targetMap`,
        });
      } else if (!mapIds.has(targetMap)) {
        issues.push({
          code: 'broken-portal-target',
          severity: 'error',
          filePath: mapPath,
          portalId: portal.id,
          message: `Portal "${portal.id}" in "${mapId}" targets undeclared map "${targetMap}"`,
        });
      } else if (portal.targetPortal) {
        const destPortals = portalsByMap.get(targetMap) || [];
        if (!destPortals.some(p => p.id === portal.targetPortal)) {
          issues.push({
            code: 'broken-portal-target',
            severity: 'warning',
            filePath: mapPath,
            portalId: portal.id,
            message: `Portal "${portal.id}" in "${mapId}" targets missing portal "${portal.targetPortal}" in "${targetMap}"`,
          });
        }
      }
    }
  }

  // 2b. Mode Script Contract Checks (canonical pixos.register_mode + return function)
  for (const path of files) {
    const setupMatch = path.match(/^modes\/([^/]+)\/setup\.pxs$/);
    if (setupMatch) {
      const modeId = setupMatch[1];
      const text = (await reader.readText(path)) || '';
      if (!text.includes('pixos.register_mode')) {
        issues.push({
          code: 'legacy-mode-contract',
          severity: 'error',
          filePath: path,
          message: `Mode "${modeId}" uses a legacy setup pattern; migrate to pixos.register_mode('${modeId}', { setup = ..., teardown = ... })`,
        });
      }
    }
    const updateMatch = path.match(/^modes\/([^/]+)\/update\.pxs$/);
    if (updateMatch) {
      const modeId = updateMatch[1];
      const text = (await reader.readText(path)) || '';
      if (
        /\bfunction\s+(?:onUpdate|update)\s*\(/.test(text) &&
        !/\breturn\s+function\b/.test(text)
      ) {
        issues.push({
          code: 'legacy-mode-contract',
          severity: 'error',
          filePath: path,
          message: `Mode "${modeId}" update.pxs defines a named update function without returning a frame callback (return function(time, params) ... end)`,
        });
      }
    }
  }

  // 2c. SpritzCut (.pxc) Static Directive Validation (@transition & @camera)
  const VALID_PXC_TRANSITIONS = new Set([
    ...ALL_KNOWN_TRANSITIONS.map(n => n.toLowerCase()),
    'fadeoutbackdrop',
  ]);
  const VALID_PXC_CAMERA_CMDS = new Set([
    'shake',
    'zoom',
    'pan',
    'move',
    'roll',
    'pitch',
    'yaw',
    'orbit',
    'tilt',
    'rotate',
    'pop',
    'bind',
    'follow',
    'unbind',
    'focus',
    'reset',
    'target',
    'spline',
    'rail',
  ]);
  for (const path of files) {
    if (!path.toLowerCase().endsWith('.pxc')) continue;
    const text = (await reader.readText(path)) || '';
    const lines = text.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      const transMatch = trimmed.match(/^@transition\s+([a-z0-9_-]+)/i);
      if (transMatch && !VALID_PXC_TRANSITIONS.has(transMatch[1].toLowerCase())) {
        issues.push({
          code: 'unknown-pxc-transition',
          severity: 'warning',
          filePath: path,
          message: `Line ${idx + 1}: Unknown @transition "${transMatch[1]}" will silently fall back to "fade" at runtime.`,
        });
      }
      const camMatch = trimmed.match(/^@camera\s+([a-z0-9_-]+)/i);
      if (camMatch && !VALID_PXC_CAMERA_CMDS.has(camMatch[1].toLowerCase())) {
        issues.push({
          code: 'unknown-pxc-camera',
          severity: 'warning',
          filePath: path,
          message: `Line ${idx + 1}: Unknown @camera subcommand "${camMatch[1]}" is ignored by core-js PxcPlayer.`,
        });
      }
    });
  }

  // 2d. Spec-Backed Character, Sprite & Tileset Asset Integrity Checks
  const resolveAssetExists = ref => {
    if (!ref || typeof ref !== 'string') return true;
    const clean = ref.replace(/^\/+/, '');
    if (/^(?:https?:|data:)/i.test(clean)) return true;
    return (
      fileSet.has(clean) ||
      fileSet.has(`textures/${clean}`) ||
      fileSet.has(`sprites/${clean}`) ||
      fileSet.has(`images/${clean}`)
    );
  };

  for (const path of files) {
    if (/^characters\/[^/]+\.json$/i.test(path)) {
      try {
        const charDoc = JSON.parse((await reader.readText(path)) || '{}');
        const charRes = validateCharacter(charDoc, { reportUnknownFields: false });
        for (const i of charRes.issues) {
          issues.push({ ...i, filePath: path });
        }
        const spriteRef = charDoc.sprite || charDoc.baseSprite;
        if (spriteRef && typeof spriteRef === 'string') {
          const cleanSp = spriteRef.replace(/^\/+/, '').replace(/\.json$/i, '');
          const candidates = [
            `${cleanSp}.json`,
            `sprites/${cleanSp}.json`,
            cleanSp.startsWith('sprites/') ? `${cleanSp}.json` : `sprites/${cleanSp}.json`,
          ];
          if (!candidates.some(c => fileSet.has(c))) {
            issues.push({
              code: 'missing-character-sprite',
              severity: 'warning',
              filePath: path,
              message: `Character "${charDoc.id || path}" references missing sprite "${spriteRef}"`,
            });
          }
        }
      } catch (err) {
        issues.push({
          code: 'invalid-character-json',
          severity: 'error',
          filePath: path,
          message: `${path} is not valid JSON: ${err.message}`,
        });
      }
    } else if (/^sprites\/.+\.json$/i.test(path)) {
      try {
        const spDoc = JSON.parse((await reader.readText(path)) || '{}');
        if (spDoc.src && !resolveAssetExists(spDoc.src)) {
          issues.push({
            code: 'missing-sprite-sheet',
            severity: 'warning',
            filePath: path,
            message: `Sprite "${path}" references missing sheet image "${spDoc.src}"`,
          });
        }
      } catch (err) {
        issues.push({
          code: 'invalid-sprite-json',
          severity: 'error',
          filePath: path,
          message: `${path} is not valid JSON: ${err.message}`,
        });
      }
    } else if (/^tilesets\/[^/]+\/tileset\.json$/i.test(path)) {
      try {
        const tsDoc = JSON.parse((await reader.readText(path)) || '{}');
        const texRef = tsDoc.image || tsDoc.src || tsDoc.texture;
        if (texRef && !resolveAssetExists(texRef)) {
          issues.push({
            code: 'missing-tileset-texture',
            severity: 'warning',
            filePath: path,
            message: `Tileset "${path}" references missing texture "${texRef}"`,
          });
        }
      } catch (err) {
        issues.push({
          code: 'invalid-tileset-json',
          severity: 'error',
          filePath: path,
          message: `${path} is not valid JSON: ${err.message}`,
        });
      }
    }
  }

  // 2e. Pre-Flight Cartridge Doctor: PixoScript (.pxs) syntax balance check
  for (const p of files) {
    if (p.toLowerCase().endsWith('.pxs')) {
      const code = (await reader.readText(p)) || '';
      const stripped = code
        .replace(/--\[\[[\s\S]*?\]\]/g, '')
        .replace(/--[^\n]*/g, '')
        .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
      let parenDepth = 0;
      let bracketDepth = 0;
      let braceDepth = 0;
      for (const ch of stripped) {
        if (ch === '(') parenDepth += 1;
        else if (ch === ')') parenDepth -= 1;
        else if (ch === '[') bracketDepth += 1;
        else if (ch === ']') bracketDepth -= 1;
        else if (ch === '{') braceDepth += 1;
        else if (ch === '}') braceDepth -= 1;
        if (parenDepth < 0 || bracketDepth < 0 || braceDepth < 0) break;
      }
      if (parenDepth !== 0 || bracketDepth !== 0 || braceDepth !== 0) {
        const mismatch =
          parenDepth !== 0
            ? 'unbalanced parentheses'
            : bracketDepth !== 0
              ? 'unbalanced square brackets'
              : 'unbalanced curly braces';
        issues.push({
          code: 'pixoscript-syntax-error',
          severity: 'error',
          filePath: p,
          fixHint: `Fix ${mismatch} in ${p}`,
          message: `PixoScript parse error in "${p}": ${mismatch}`,
        });
      }
    }
  }

  // 2f. PixoPack 1.1 Plugin & Library Integrity
  const declaredPacks = Array.isArray(manifest?.packs) ? manifest.packs : [];
  for (const entry of declaredPacks) {
    const ref = typeof entry === 'string' ? { id: entry, enabled: true } : entry;
    if (!ref?.id || ref.enabled === false) continue;
    const hasArchive = fileSet.has(`packs/${ref.id}.pxpack`);
    const folderManifestPath = `packs/${ref.id}/pack.json`;
    const hasFolder = fileSet.has(folderManifestPath);
    if (!hasArchive && !hasFolder) {
      issues.push({
        code: 'missing-declared-pack',
        severity: 'warning',
        filePath: 'manifest.json',
        fixHint: `Embed packs/${ref.id}.pxpack or run npm run build:demos to bundle declared packs`,
        message: `Declared pack "${ref.id}" is not embedded in packs/ (will only load if installed externally)`,
      });
    } else if (hasFolder) {
      try {
        const packDoc = JSON.parse((await reader.readText(folderManifestPath)) || '{}');
        if (packDoc.plugin) {
          const pluginRes = validatePackPlugin(packDoc.plugin);
          const pluginIssues = Array.isArray(pluginRes) ? pluginRes : pluginRes?.issues || [];
          for (const iss of pluginIssues) {
            issues.push({ ...iss, filePath: folderManifestPath });
          }
        }
      } catch (err) {
        issues.push({
          code: 'invalid-pack-json',
          severity: 'error',
          filePath: folderManifestPath,
          message: `${folderManifestPath} is not valid JSON: ${err.message}`,
        });
      }
    }
  }

  // 3. ARM Handheld (Anbernic RG353V / core-c) Texture, 0 KB Audio, Memory & Pocket Profile Checks
  let totalBytes = 0;
  let oversizedTextures = 0;
  let customShaders = 0;
  const pocketFileMap = {};
  if (manifest) pocketFileMap['manifest.json'] = manifest;
  for (const path of files) {
    const lowerPath = path.toLowerCase();
    if (/\.(pxsl|glsl|frag|vert)$/.test(lowerPath)) {
      customShaders += 1;
    }
    const bytes = await reader.readBytes(path);
    if (!bytes) continue;
    totalBytes += bytes.byteLength;
    if (/\.(wav|ogg|mp3|flac)$/i.test(lowerPath) && bytes.byteLength === 0) {
      issues.push({
        code: 'empty-audio-file',
        severity: 'error',
        filePath: path,
        fixHint: `Replace or remove empty 0 KB audio asset "${path}"`,
        message: `Audio file "${path}" is 0 KB (empty/corrupt audio asset)`,
      });
    }
    if (
      lowerPath.endsWith('.pxs') ||
      lowerPath.endsWith('.glsl') ||
      lowerPath.endsWith('.frag') ||
      lowerPath.endsWith('.vert')
    ) {
      pocketFileMap[path] = (await reader.readText(path)) || '';
    } else if (path !== 'manifest.json') {
      pocketFileMap[path] = bytes;
    }
    if (lowerPath.endsWith('.png')) {
      const dims = readPngDimensions(bytes);
      if (dims && (dims.width > ARM_MAX_TEXTURE_DIM || dims.height > ARM_MAX_TEXTURE_DIM)) {
        oversizedTextures += 1;
        issues.push({
          code: 'arm-texture-budget',
          severity: 'warning',
          filePath: path,
          fixHint: `Resize texture "${path}" to <= ${ARM_MAX_TEXTURE_DIM}×${ARM_MAX_TEXTURE_DIM}`,
          message: `Texture "${path}" is ${dims.width}×${dims.height} (exceeds ${ARM_MAX_TEXTURE_DIM}×${ARM_MAX_TEXTURE_DIM} ARM handheld atlas budget)`,
        });
      }
    }
  }

  const pocketProfile = validatePocketProfile(pocketFileMap, { totalArchiveBytes: totalBytes });

  const packageWithinBudget = totalBytes <= ARM_MAX_PACKAGE_BYTES;
  if (!packageWithinBudget) {
    issues.push({
      code: 'arm-memory-budget',
      severity: 'warning',
      filePath: 'manifest.json',
      message: `Uncompressed package size (${(totalBytes / (1024 * 1024)).toFixed(1)} MB) exceeds 64 MB ARM handheld budget`,
    });
  }

  const byocEnabled = Boolean(manifest?.byoc?.enabled);
  const armNotes = [];
  if (!packageWithinBudget) {
    armNotes.push('Package exceeds 64 MB RG353V cartridge RAM budget.');
  }
  if (oversizedTextures > 0) {
    armNotes.push(
      `${oversizedTextures} texture(s) exceed ${ARM_MAX_TEXTURE_DIM}×${ARM_MAX_TEXTURE_DIM} Mali-G52 atlas limit.`
    );
  }
  if (customShaders > 0) {
    armNotes.push(
      `${customShaders} custom .pxsl/GLSL shader(s) will fall back to built-in OpenGL ES shaders on core-c.`
    );
  }
  if (byocEnabled) {
    armNotes.push('BYOC (.pxa) avatars are web/desktop v1.0; core-c uses the default hero sprite.');
  }

  const errors = issues.filter(i => i.severity === 'error').length;
  const warnings = issues.filter(i => i.severity === 'warning').length;

  return {
    valid: errors === 0,
    errors,
    warnings,
    issues,
    stats: {
      fileCount: files.length,
      totalBytes,
      oversizedTextures,
      pocketProfile,
      armCompat: {
        compatible: packageWithinBudget && oversizedTextures === 0 && pocketProfile.ready,
        packageWithinBudget,
        oversizedTextures,
        customShaders,
        byocEnabled,
        notes: armNotes,
      },
    },
  };
}

export default {
  runPreflightValidation,
  readPngDimensions,
  ARM_MAX_TEXTURE_DIM,
  ARM_MAX_PACKAGE_BYTES,
};
