/**
 * PixoSpritz Asset Ecosystem, Store, Hosting & Community Shared Universe Contracts.
 *
 * Unifies all PixoSpritz ecosystem package types under one interoperable schema:
 *   - `spritz`   (.pxz)          Playable games, movies, puzzles, dioramas, visual novels
 *   - `pack`     (.pxpack)       Reusable asset packs (tilesets, sprites, compatible overlays, pixel VFX, audio, UI)
 *   - `avatar`   (.pxa)          Portable BYOC character bundles & per-world saves
 *   - `universe` (universe.json) Community-shared universes with canon lore, shared packs, portals & forum channels
 */

import { validateUniverseManifest } from './universe.js';

export const ECOSYSTEM_SCHEMA_VERSION = '1.0.0';

export const PACKAGE_KINDS = ['spritz', 'pack', 'avatar', 'universe'];

export const SPRITZ_KINDS = [
  'game',
  'movie',
  'puzzle',
  'diorama',
  'visual-novel',
  'interactive',
  'other',
];

export const PRICING_MODELS = ['free', 'cc0', 'tip-jar', 'paid', 'universe-commons'];

export const EXTERNAL_SOURCES = [
  'pixospritz-hub',
  'itch.io',
  'kenney',
  'opengameart',
  'github',
  'aseprite',
  'tiled',
  'ldtk',
  'self-hosted',
];

export const UNIVERSE_GOVERNANCE = ['open', 'curated', 'invite-only'];

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;

/**
 * Validates a store / hub catalog listing for any PixoSpritz ecosystem item
 * (`.pxz` spritz, `.pxpack` asset pack, `.pxa` avatar, or `universe.json`).
 * @param {object} listing
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateCatalogListing(listing) {
  const errors = [];
  const warnings = [];
  if (!listing || typeof listing !== 'object') {
    return { valid: false, errors: ['Listing must be an object'], warnings };
  }
  if (!listing.id || !ID_RE.test(String(listing.id))) {
    errors.push('id is required (lowercase alphanumeric, dots, dashes, underscores)');
  }
  if (!PACKAGE_KINDS.includes(listing.packageKind)) {
    errors.push(`packageKind must be one of: ${PACKAGE_KINDS.join(', ')}`);
  }
  if (!listing.title || typeof listing.title !== 'string') {
    errors.push('title is required');
  }
  if (!listing.author || typeof listing.author !== 'string') {
    errors.push('author is required');
  }
  if (listing.version && !SEMVER_RE.test(String(listing.version))) {
    errors.push('version must follow semver (e.g. 1.0.0)');
  }
  if (!listing.archiveUrl && !listing.manifestUrl) {
    errors.push('at least one of archiveUrl or manifestUrl is required');
  }

  // Pricing & licensing validation
  const pricing = listing.pricing || { model: 'free', priceCents: 0, currency: 'USD' };
  if (!PRICING_MODELS.includes(pricing.model)) {
    errors.push(`pricing.model must be one of: ${PRICING_MODELS.join(', ')}`);
  }
  if (pricing.model === 'paid' && !(Number(pricing.priceCents) > 0)) {
    errors.push('paid listings must declare priceCents > 0');
  }
  if (!listing.license) {
    warnings.push('license is recommended (e.g. CC0-1.0, CC-BY-4.0, Commercial-Single)');
  }

  // External provenance check
  if (listing.source?.platform && !EXTERNAL_SOURCES.includes(listing.source.platform)) {
    warnings.push(`unrecognized source.platform "${listing.source.platform}"`);
  }

  // Spritz-specific kind check
  if (
    listing.packageKind === 'spritz' &&
    listing.spritzKind &&
    !SPRITZ_KINDS.includes(listing.spritzKind)
  ) {
    warnings.push(`unrecognized spritzKind "${listing.spritzKind}"`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Validates a community-shared Universe definition (`universe.json`), extending
 * the base federated portal contract with shared asset pools, BYOC rules,
 * governance, lore arcs, and community forum/discussion links.
 * @param {object} universe
 * @returns {{ valid: boolean, issues: Array<{ code: string, path: string, severity: string, message: string }> }}
 */
export function validateCommunityUniverse(universe) {
  const base = validateUniverseManifest(universe);
  const issues = [...base.issues];
  if (!universe || typeof universe !== 'object') return base;

  if (universe.governance && !UNIVERSE_GOVERNANCE.includes(universe.governance)) {
    issues.push({
      code: 'invalid-governance',
      path: 'governance',
      severity: 'error',
      message: `governance must be one of: ${UNIVERSE_GOVERNANCE.join(', ')}`,
    });
  }

  if (universe.sharedPacks !== undefined) {
    if (!Array.isArray(universe.sharedPacks)) {
      issues.push({
        code: 'invalid-shared-packs',
        path: 'sharedPacks',
        severity: 'error',
        message: 'sharedPacks must be an array of pack references',
      });
    } else {
      universe.sharedPacks.forEach((p, idx) => {
        if (!p?.id || (!p?.packUrl && !p?.manifestUrl)) {
          issues.push({
            code: 'invalid-shared-pack-entry',
            path: `sharedPacks[${idx}]`,
            severity: 'error',
            message: 'sharedPack entry requires id and packUrl or manifestUrl',
          });
        }
      });
    }
  }

  if (universe.storyArcs !== undefined && !Array.isArray(universe.storyArcs)) {
    issues.push({
      code: 'invalid-story-arcs',
      path: 'storyArcs',
      severity: 'error',
      message: 'storyArcs must be an array',
    });
  }

  return {
    valid: !issues.some(i => i.severity === 'error'),
    issues,
  };
}

/**
 * Builds a normalized catalog index document for a PixoSpritz Hub, Storefront,
 * or self-hosted community repository.
 * @param {{ hub?: string, listings?: Array, universes?: Array }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function createEcosystemCatalog({
  hub = 'PixoSpritz Community Hub',
  listings = [],
  universes = [],
} = {}) {
  return {
    schemaVersion: ECOSYSTEM_SCHEMA_VERSION,
    hub,
    generatedAt: new Date().toISOString(),
    counts: {
      total: listings.length,
      spritz: listings.filter(l => l.packageKind === 'spritz').length,
      pack: listings.filter(l => l.packageKind === 'pack').length,
      avatar: listings.filter(l => l.packageKind === 'avatar').length,
      universe: universes.length,
    },
    listings,
    universes,
  };
}
