/**
 * Federated Game Universe & Cross-Package Portal URI Contract
 *
 * Formalizes `pxz://<universeId>/<worldId>#<portalId>` URIs and `universe.json`
 * validation so players can traverse portals across independent `.pxz` packages
 * with explicit permissions over which state crosses the world boundary.
 */

const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

/**
 * Parses a federated portal URI: `pxz://<universeId>/<worldId>[#<portalId>]`.
 * @param {string} uri
 * @returns {{ valid: boolean, universeId?: string, worldId?: string, portalId?: string|null, error?: string }}
 */
export function parsePortalUri(uri) {
  if (typeof uri !== 'string' || !uri.trim()) {
    return { valid: false, error: 'Portal URI must be a non-empty string' };
  }
  const trimmed = uri.trim();
  const match = trimmed.match(/^pxz:\/\/([^/#?]+)\/([^/#?]+)(?:#([^/?#]+))?$/i);
  if (!match) {
    return {
      valid: false,
      error: 'Expected format pxz://<universeId>/<worldId>[#<portalId>]',
    };
  }
  const [, universeId, worldId, portalId = null] = match;
  if (!ID_RE.test(universeId)) {
    return { valid: false, error: `Invalid universeId "${universeId}"` };
  }
  if (!ID_RE.test(worldId)) {
    return { valid: false, error: `Invalid worldId "${worldId}"` };
  }
  if (portalId && !ID_RE.test(portalId)) {
    return { valid: false, error: `Invalid portalId "${portalId}"` };
  }
  return { valid: true, universeId, worldId, portalId };
}

/**
 * Formats a canonical federated portal URI.
 * @param {{ universeId: string, worldId: string, portalId?: string|null }} parts
 * @returns {string}
 */
export function formatPortalUri({ universeId, worldId, portalId = null }) {
  const base = `pxz://${universeId}/${worldId}`;
  return portalId ? `${base}#${portalId}` : base;
}

/**
 * Validates a `universe.json` manifest describing federated worlds and cross-world portal rules.
 * @param {object} manifest
 * @returns {{ valid: boolean, issues: Array<{ code: string, path: string, severity: string, message: string }> }}
 */
export function validateUniverseManifest(manifest) {
  const issues = [];
  if (!manifest || typeof manifest !== 'object') {
    return {
      valid: false,
      issues: [
        {
          code: 'invalid-universe',
          path: '',
          severity: 'error',
          message: 'Universe manifest must be an object',
        },
      ],
    };
  }
  if (!manifest.id || !ID_RE.test(String(manifest.id))) {
    issues.push({
      code: 'invalid-universe-id',
      path: 'id',
      severity: 'error',
      message: 'Universe id is required and must match [a-zA-Z0-9._-]',
    });
  }
  if (!manifest.title || typeof manifest.title !== 'string') {
    issues.push({
      code: 'missing-title',
      path: 'title',
      severity: 'error',
      message: 'Universe title is required',
    });
  }
  const worlds = Array.isArray(manifest.worlds) ? manifest.worlds : [];
  const worldIds = new Set();
  worlds.forEach((w, idx) => {
    if (!w?.id || !ID_RE.test(String(w.id))) {
      issues.push({
        code: 'invalid-world-id',
        path: `worlds[${idx}].id`,
        severity: 'error',
        message: 'World entry must have a valid id',
      });
    } else if (worldIds.has(w.id)) {
      issues.push({
        code: 'duplicate-world-id',
        path: `worlds[${idx}].id`,
        severity: 'error',
        message: `Duplicate world id "${w.id}"`,
      });
    } else {
      worldIds.add(w.id);
    }
    if (!w?.packageUrl && !w?.manifestUrl) {
      issues.push({
        code: 'missing-world-source',
        path: `worlds[${idx}]`,
        severity: 'error',
        message: 'World entry must declare packageUrl or manifestUrl',
      });
    }
  });

  if (manifest.entryWorld && !worldIds.has(manifest.entryWorld)) {
    issues.push({
      code: 'unknown-entry-world',
      path: 'entryWorld',
      severity: 'error',
      message: `entryWorld "${manifest.entryWorld}" is not listed in worlds`,
    });
  }

  const portals = Array.isArray(manifest.portals) ? manifest.portals : [];
  portals.forEach((p, idx) => {
    const parsedFrom = parsePortalUri(p?.from);
    const parsedTo = parsePortalUri(p?.to);
    if (!parsedFrom.valid) {
      issues.push({
        code: 'invalid-portal-uri',
        path: `portals[${idx}].from`,
        severity: 'error',
        message: parsedFrom.error,
      });
    }
    if (!parsedTo.valid) {
      issues.push({
        code: 'invalid-portal-uri',
        path: `portals[${idx}].to`,
        severity: 'error',
        message: parsedTo.error,
      });
    }
  });

  return {
    valid: !issues.some(i => i.severity === 'error'),
    issues,
  };
}
