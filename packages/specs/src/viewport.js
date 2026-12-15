/**
 * Viewport resolution — one shared rule for every PixoSpritz host.
 *
 * A `.pxz` must render at the same aspect ratio whether it is played in the
 * Console, embedded through `SpritzPlayer.mountBundle`, or opened in a
 * third-party host. That only holds if every host derives the viewport from
 * the same manifest fields, in the same order of precedence.
 *
 * Precedence:
 *   1. `manifest.settings.resolution`  → `[width, height]`
 *   2. `manifest.display.width/height`
 *   3. `manifest.settings.aspectRatio` / `manifest.display.aspectRatio` / `manifest.aspectRatio`
 *      (defaults to `16:9`)
 *   4. `manifest.settings.orientation === 'portrait'` → portrait default
 *   5. the host default
 */

/** Landscape/widescreen default used by every host (Console, mounts, embeds). */
export const DEFAULT_VIEWPORT = Object.freeze({ width: 1280, height: 720 });

/** Portrait default, used when a manifest declares a portrait orientation. */
export const PORTRAIT_VIEWPORT = Object.freeze({ width: 720, height: 1280 });

/**
 * Normalizes an `aspectRatio` value (`"4:3"`, `"4/3"`, `1.5`) into a ratio.
 * @param {unknown} value
 * @returns {number|null}
 */
export function parseAspectRatio(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const match = text.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (match) {
    const rw = parseFloat(match[1]);
    const rh = parseFloat(match[2]);
    if (rw > 0 && rh > 0) return rw / rh;
  }
  const numeric = Number(text);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

/**
 * Resolves the render viewport for a manifest.
 *
 * @param {object|null|undefined} manifest Parsed `.pxz` manifest.
 * @param {{ width: number, height: number }} [defaults] Host default viewport.
 * @returns {{ width: number, height: number }} Pixel dimensions.
 */
export function resolveViewportDimensions(manifest, defaults = DEFAULT_VIEWPORT) {
  const base =
    defaults && Number(defaults.width) > 0 && Number(defaults.height) > 0
      ? { width: Number(defaults.width), height: Number(defaults.height) }
      : { ...DEFAULT_VIEWPORT };

  const res = manifest?.settings?.resolution;
  if (Array.isArray(res) && Number(res[0]) > 0 && Number(res[1]) > 0) {
    return { width: Number(res[0]), height: Number(res[1]) };
  }

  const display = manifest?.display || {};
  if (Number(display.width) > 0 && Number(display.height) > 0) {
    return { width: Number(display.width), height: Number(display.height) };
  }

  const orientation = String(manifest?.settings?.orientation || '')
    .trim()
    .toLowerCase();
  const fallback = orientation === 'portrait' ? PORTRAIT_VIEWPORT : base;
  const explicitAspect =
    manifest?.settings?.aspectRatio ?? display.aspectRatio ?? manifest?.aspectRatio;
  if (explicitAspect == null || String(explicitAspect).trim() === '') {
    return { ...fallback };
  }
  const ratio = parseAspectRatio(explicitAspect);
  if (!ratio) return { ...fallback };
  const height = fallback.height;
  return { width: Math.round(height * ratio), height };
}

export default { resolveViewportDimensions, parseAspectRatio, DEFAULT_VIEWPORT, PORTRAIT_VIEWPORT };
