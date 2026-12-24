/**
 * Pixospritz Pocket Profile (RG353V / PortMaster / ArkOS ARM64)
 *
 * Defines the strict hardware & runtime subset required for a `.pxz` cartridge
 * to earn the Studio "Pocket Ready ✓" badge and run natively on `core-c` v1.2+.
 */

export const POCKET_PROFILE_SPEC = Object.freeze({
  profileId: 'pixospritz-pocket-v1',
  version: '1.0.0',
  targetHardware: ['Anbernic RG353V', 'PortMaster ARM64', 'ArkOS Linux'],
  display: {
    width: 640,
    height: 480,
    aspectRatio: '4:3',
    integerScaling: true,
  },
  memoryBudgetMb: 128,
  maxCartridgeBytes: 16 * 1024 * 1024,
  maxTextureDimension: 1024,
  shaderSubset: 'gles-3.0',
  inputMode: 'gamepad-only',
  preferredTextureFormats: ['ktx2', 'etc2'],
  allowedTextureExtensions: ['.ktx2', '.etc2', '.png'],
  scriptingRuntime: 'pixoscript-lua-5.4',
  allowCustomJsEscapes: false,
});

const JS_ESCAPE_PATTERNS = [
  /\bwindow\./,
  /\bdocument\./,
  /\beval\s*\(/,
  /\bnew\s+Function\s*\(/,
  /\bimport\s*\(/,
  /\brequire\s*\(/,
];

const UNSUPPORTED_SHADER_PATTERNS = [
  /#version\s+3[1-9]0/,
  /#version\s+4\d\d/,
  /\bgl_FragData\b/,
  /\bimageStore\b/,
];

function estimateEntryBytes(val) {
  if (val == null) return 0;
  if (typeof val === 'string') {
    if (val.startsWith('data:')) {
      const comma = val.indexOf(',');
      const b64 = comma >= 0 ? val.slice(comma + 1) : val;
      return Math.floor((b64.length * 3) / 4);
    }
    return val.length;
  }
  if (val instanceof Uint8Array || val instanceof ArrayBuffer) {
    return val.byteLength || 0;
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val).length;
    } catch {
      return 0;
    }
  }
  return 0;
}

/**
 * Validates a cartridge file map against the Pixospritz Pocket Profile.
 *
 * @param {Record<string, any>} files - Map of archive paths to parsed JSON, strings, or binary buffers.
 * @param {{ totalArchiveBytes?: number }} [options]
 * @returns {{
 *   ready: boolean,
 *   badge: 'Pocket Ready ✓' | 'Pocket Incompatible',
 *   profileId: string,
 *   estimatedRamMb: number,
 *   estimatedArchiveBytes: number,
 *   issues: Array<{ code: string, severity: 'error' | 'warning', file?: string, message: string }>
 * }}
 */
export function validatePocketProfile(files = {}, options = {}) {
  const issues = [];
  let totalBytes = 0;
  let estimatedRamBytes = 0;

  for (const [rawPath, content] of Object.entries(files || {})) {
    const filePath = String(rawPath).replace(/\\/g, '/');
    const lower = filePath.toLowerCase();
    const bytes = estimateEntryBytes(content);
    totalBytes += bytes;

    // Textures expand ~4x in GPU/CPU RAM when uncompressed PNGs are decoded
    if (/\.(png|jpg|jpeg|webp)$/i.test(lower)) {
      estimatedRamBytes += bytes * 4;
    } else {
      estimatedRamBytes += bytes * 1.5;
    }

    // 1. No custom JS escapes in scripts (pure PixoScript / Lua 5.4 only)
    if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
      issues.push({
        code: 'POCKET_JS_FILE',
        severity: 'error',
        file: filePath,
        message: `Pocket Profile forbids JavaScript file "${filePath}" — use pure PixoScript (.pxs / Lua 5.4).`,
      });
    } else if (lower.endsWith('.pxs') || lower.endsWith('.lua')) {
      const text = typeof content === 'string' ? content : '';
      for (const re of JS_ESCAPE_PATTERNS) {
        if (re.test(text)) {
          issues.push({
            code: 'POCKET_JS_ESCAPE',
            severity: 'error',
            file: filePath,
            message: `Script "${filePath}" contains a JS host escape (${re.source}) not supported by Lua 5.4 / core-c.`,
          });
          break;
        }
      }
    }

    // 2. Shader subset check (GLES 3.0 max)
    if (lower.endsWith('.glsl') || lower.endsWith('.frag') || lower.endsWith('.vert')) {
      const src = typeof content === 'string' ? content : '';
      for (const re of UNSUPPORTED_SHADER_PATTERNS) {
        if (re.test(src)) {
          issues.push({
            code: 'POCKET_SHADER_UNSUPPORTED',
            severity: 'error',
            file: filePath,
            message: `Shader "${filePath}" uses features outside the GLES 3.0 Pocket Profile subset.`,
          });
          break;
        }
      }
    }

    // 3. Texture format advisory (KTX2/ETC2 recommended; WebP/JPG/BMP disallowed on Pocket)
    if (/\.(webp|jpg|jpeg|bmp|tiff)$/i.test(lower)) {
      issues.push({
        code: 'POCKET_TEXTURE_FORMAT',
        severity: 'error',
        file: filePath,
        message: `Texture "${filePath}" is not supported on RG353V — convert to KTX2/ETC2 (or PNG).`,
      });
    }
  }

  const manifestRaw = files?.['manifest.json'];
  const manifest =
    typeof manifestRaw === 'string'
      ? (() => {
          try {
            return JSON.parse(manifestRaw);
          } catch {
            return null;
          }
        })()
      : manifestRaw;

  if (manifest && typeof manifest === 'object') {
    if (manifest.requiresPointerOnly === true || manifest.inputMode === 'mouse-only') {
      issues.push({
        code: 'POCKET_INPUT_GAMEPAD',
        severity: 'error',
        file: 'manifest.json',
        message:
          'Pocket Profile requires gamepad-only playability (mouse-only input is incompatible).',
      });
    }
    const res = manifest.settings?.resolution;
    if (Array.isArray(res) && res.length === 2) {
      const [w, h] = res;
      if (w > 1920 || h > 1080) {
        issues.push({
          code: 'POCKET_RESOLUTION_HIGH',
          severity: 'warning',
          file: 'manifest.json',
          message: `Manifest resolution ${w}×${h} exceeds optimal 640×480 (4:3 integer scaling) target for RG353V.`,
        });
      }
    }
  }

  const archiveBytes =
    typeof options.totalArchiveBytes === 'number' ? options.totalArchiveBytes : totalBytes;
  const estimatedRamMb = Math.round((estimatedRamBytes / (1024 * 1024)) * 10) / 10;

  if (estimatedRamMb > POCKET_PROFILE_SPEC.memoryBudgetMb) {
    issues.push({
      code: 'POCKET_RAM_BUDGET',
      severity: 'error',
      message: `Estimated runtime memory (${estimatedRamMb} MB) exceeds the ${POCKET_PROFILE_SPEC.memoryBudgetMb} MB RG353V Pocket Profile RAM budget.`,
    });
  }

  if (archiveBytes > POCKET_PROFILE_SPEC.maxCartridgeBytes) {
    issues.push({
      code: 'POCKET_ARCHIVE_SIZE',
      severity: 'warning',
      message: `Cartridge size (${(archiveBytes / (1024 * 1024)).toFixed(2)} MB) exceeds the 16 MB Pocket Profile target — compress textures to KTX2/ETC2 and audio to OGG.`,
    });
  }

  const hasErrors = issues.some(i => i.severity === 'error');
  return {
    ready: !hasErrors,
    badge: hasErrors ? 'Pocket Incompatible' : 'Pocket Ready ✓',
    profileId: POCKET_PROFILE_SPEC.profileId,
    estimatedRamMb,
    estimatedArchiveBytes: archiveBytes,
    issues,
  };
}
