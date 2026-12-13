/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Script Asset Path Helpers
 * ---------------------------------------------------------------
 * Shared normalization for script/cutscene/doc asset references
 * used by map inspectors and AssetPicker connectors.
 */

const KNOWN_SCRIPT_EXT_RE = /\.(?:pxs|pxc|pxsl|lua|md|markdown|txt|json|js|ts)$/i;

/**
 * Resolve a shorthand or package-relative script reference into a
 * normalized archive path (e.g. `"npc_talk"` -> `"scripts/npc_talk.pxs"`,
 * while preserving explicit `.pxs`, `.pxc`, `.md`, etc. extensions).
 *
 * @param {string} raw
 * @returns {string}
 */
export function resolveScriptAssetPath(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (KNOWN_SCRIPT_EXT_RE.test(clean)) return clean;
  if (clean.startsWith('scripts/') || clean.startsWith('triggers/')) {
    return `${clean}.pxs`;
  }
  return `scripts/${clean}.pxs`;
}

export default resolveScriptAssetPath;
