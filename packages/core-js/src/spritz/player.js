/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

// Shaders
import DynamicSpritz from '@Engine/dynamic/spritz.js';
import GLEngine from '@Engine/core/index.js';
import World from '@Engine/core/scene/World.js';
import Zone from '@Engine/core/scene/Zone.js';
import JSZip from 'jszip';
import { debug } from '@Engine/utils/debugLogger.js';
import Resources from '@Engine/utils/resources.js';
import { validateManifest } from 'pixospritz-specs/validator';
import { migrateManifest } from 'pixospritz-specs/migrations';
import { validateSemantics } from 'pixospritz-specs/semantic';
import { buildAssetGraph, fnv1a } from 'pixospritz-specs/asset-graph';
import { resolvePolicy } from '@Engine/scripting/scriptPolicy.js';
import { resolveViewportDimensions } from 'pixospritz-specs/viewport';
import RemotePackage from '../engine/utils/RemotePackage.js';

/**
 * Typed error for package validation failures — P1-09.
 * Invalid or future packages fail with this (carrying structured issues),
 * never with partial scene state.
 */
export class PackageValidationError extends Error {
  /**
   * Creates a new PackageValidationError instance.
   * @param {string} message - Message.
   * @param {Array} [issues] - Issues.
   */
  constructor(message, issues = []) {
    super(message);
    this.name = 'PackageValidationError';
    this.code = 'PACKAGE_VALIDATION_FAILED';
    this.issues = issues;
  }
}

/**
 * Find a zip.js FS entry by archive-relative path with directory boundary enforcement.
 * @param {JSZip} zip - zip.js FS instance (has .root with .children tree)
 * @param {string} target - archive-relative path, e.g. "maps/base/map.json"
 * @returns {Object|null} the matching entry or null
 */
function findZipEntry(zip, target) {
  if (!zip || !zip.root) return null;
  const cleanTarget = String(target || '').replace(/^\/+/, '');
  if (!cleanTarget) return null;
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const p = (child.fullName?.includes('/') ? child.fullName : parentPath).replace(/^\/+/, '');
      if (p === cleanTarget || p.endsWith(`/${cleanTarget}`)) return child;
      if (child.directory) {
        const res = walk(child, parentPath);
        if (res) return res;
      }
    }
    return null;
  };
  return walk(zip.root);
}

/**
 * Reads ZIP entry.
 * @param {{ data?: any }} entry - Entry.
 * @param {string} [type] - Type.
 * @returns {Promise<*>}
 */
async function readZipEntry(entry, type = 'string') {
  if (!entry) {
    throw new Error('readZipEntry: missing entry');
  }
  const normType = String(type || 'string').toLowerCase();
  if (normType === 'string' && typeof entry.getText === 'function') {
    return entry.getText();
  }
  if (
    (normType === 'uint8array' || normType === 'arraybuffer' || normType === 'base64') &&
    typeof entry.getUint8Array === 'function'
  ) {
    const bytes = await entry.getUint8Array();
    if (normType === 'uint8array') return bytes;
    if (normType === 'base64') {
      const CHUNK = 0x8000;
      const parts = [];
      for (let i = 0; i < bytes.length; i += CHUNK) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
      }
      return btoa(parts.join(''));
    }
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  if (normType === 'blob' && typeof entry.getBlob === 'function') {
    return entry.getBlob();
  }
  if (!entry.data || typeof entry.data.getData !== 'function') {
    throw new Error('readZipEntry: entry missing data.getData');
  }
  const stream = new TransformStream();
  const response = new Response(stream.readable);
  let dataPromise;
  switch (normType) {
    case 'arraybuffer':
      dataPromise = response.arrayBuffer();
      break;
    case 'uint8array':
      dataPromise = response.arrayBuffer().then(buf => new Uint8Array(buf));
      break;
    case 'base64':
      dataPromise = response.arrayBuffer().then(buf => {
        const bytes = new Uint8Array(buf);
        const CHUNK = 0x8000;
        const parts = [];
        for (let i = 0; i < bytes.length; i += CHUNK) {
          parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
        }
        return btoa(parts.join(''));
      });
      break;
    case 'blob':
      dataPromise = response.blob();
      break;
    default:
      dataPromise = response.text();
  }
  await entry.data.getData(stream.writable);
  return dataPromise;
}

function collectZipEntries(zip, regex) {
  if (!zip || !zip.root) return [];
  const matches = [];
  const walk = (node, prefix = '') => {
    for (const child of node?.children || []) {
      const parentPath = prefix ? `${prefix}/${child.name}` : child.name;
      const p = (child.fullName?.includes('/') ? child.fullName : parentPath).replace(/^\/+/, '');
      if (child.directory) {
        walk(child, parentPath);
      } else if (regex.test(p)) {
        matches.push({
          name: p,
          async: type => readZipEntry(child, type),
        });
      }
    }
  };
  walk(zip.root);
  return matches;
}

/**
 * Handles as package ZIP.
 * @param {JSZip} zip - ZIP.
 * @returns {JSZip|{ file: Function, has: Function }}
 */
function asPackageZip(zip) {
  if (zip && typeof zip.file === 'function') return zip;
  return {
    file: pathOrRegex => {
      if (pathOrRegex instanceof RegExp) {
        return collectZipEntries(zip, pathOrRegex);
      }
      const entry = findZipEntry(zip, pathOrRegex);
      return entry ? { name: String(pathOrRegex), async: type => readZipEntry(entry, type) } : null;
    },
    has: async path => Boolean(findZipEntry(zip, path)),
  };
}

/**
 * Canonical manifest lookup across all archive loading paths (CJ-02).
 * @param {object} zip - JSZip or package zip adapter
 * @returns {*|null}
 */
function getManifestEntry(zip) {
  return zip?.file?.('manifest.json') || null;
}

/**
 * SpritzPlayer class.
 */
export default class SpritzPlayer extends DynamicSpritz {
  /** The validated + migrated manifest for the loaded package (null until loaded). */
  validatedManifest = null;

  /**
   * Validate and migrate a manifest document. Pure: never executes scripts.
   * @param {object} manifest - raw manifest JSON
   * @returns {{ manifest: object, warnings: Array, info: Array, migration: string }}
   * @throws {PackageValidationError} on structural or semantic errors
   */
  static prepareManifest(manifest) {
    let migrated;
    let applied = [];
    try {
      const result = migrateManifest(manifest);
      migrated = result.manifest;
      applied = result.applied;
    } catch (e) {
      throw new PackageValidationError(`Package migration failed: ${e.message}`, [
        { code: 'migration-failed', path: '', severity: 'error', message: e.message },
      ]);
    }

    const structural = validateManifest(migrated);
    const errors = structural.issues.filter(i => i.severity === 'error');
    if (errors.length > 0) {
      throw new PackageValidationError(
        `Invalid spritz manifest: ${errors.length} error(s)`,
        structural.issues
      );
    }

    const semantic = validateSemantics(migrated);
    const semErrors = semantic.issues.filter(i => i.severity === 'error');
    if (semErrors.length > 0) {
      throw new PackageValidationError(
        `Spritz manifest failed semantic checks: ${semErrors.length} error(s)`,
        [...structural.issues, ...semantic.issues]
      );
    }

    return {
      manifest: migrated,
      warnings: [...structural.issues, ...semantic.issues].filter(i => i.severity === 'warning'),
      info: [...structural.issues, ...semantic.issues].filter(i => i.severity === 'info'),
      migration: applied.join(', ') || 'no-op',
    };
  }

  /**
   * Computes the SHA-256 digest of raw .pxz archive bytes as `sha256:<hex>`.
   * @param {ArrayBuffer|Uint8Array} data
   * @returns {Promise<string|null>}
   */
  static async computeArchiveDigest(data) {
    if (!data || typeof crypto === 'undefined' || !crypto.subtle) return null;
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    return `sha256:${hex}`;
  }

  /**
   * Inspect a Spritz (.pxz) archive WITHOUT executing anything — P1-09.
   * Optionally verifies the archive against an expected SHA-256 checksum.
   * Returns the parsed `zip` and `manifest` so callers (such as Console Player)
   * can hand them directly to `SpritzPlayer` without decompressing twice (CN-05).
   * @param {ArrayBuffer|Uint8Array} data - raw .pxz bytes
   * @param {object} [options]
   * @param {string} [options.expectedSha256] - Optional expected digest (`sha256:<hex>` or raw hex)
   * @returns {Promise<object>} inspection report (never throws for invalid
   *   packages; reports valid:false with issues instead)
   */
  static async inspectArchive(data, options = {}) {
    const sha256 = await SpritzPlayer.computeArchiveDigest(data);
    if (options?.expectedSha256) {
      const normExpected = String(options.expectedSha256)
        .trim()
        .toLowerCase()
        .replace(/^sha256:/, '');
      const normActual = String(sha256 || '')
        .toLowerCase()
        .replace(/^sha256:/, '');
      if (!normActual || normActual !== normExpected) {
        return {
          valid: false,
          scriptsNotExecuted: true,
          sha256,
          issues: [
            {
              code: 'checksum-mismatch',
              path: '',
              severity: 'error',
              message: `Archive SHA-256 mismatch (expected sha256:${normExpected}, got ${sha256 || 'unavailable'})`,
            },
          ],
        };
      }
    }
    const zip = await JSZip.loadAsync(data);
    const entry = getManifestEntry(zip);
    if (!entry) {
      return {
        valid: false,
        scriptsNotExecuted: true,
        sha256,
        issues: [
          {
            code: 'missing-manifest',
            path: '',
            severity: 'error',
            message: 'Archive has no manifest.json',
          },
        ],
      };
    }
    let raw;
    try {
      raw = JSON.parse(await entry.async('string'));
    } catch (e) {
      return {
        valid: false,
        scriptsNotExecuted: true,
        sha256,
        issues: [
          { code: 'bad-json', path: 'manifest.json', severity: 'error', message: e.message },
        ],
      };
    }
    const files = Object.keys(zip.files)
      .filter(n => !zip.files[n].dir)
      .sort();
    try {
      const prepared = SpritzPlayer.prepareManifest(raw);
      const sem = validateSemantics(prepared.manifest, { archiveFiles: files });
      const graph = buildAssetGraph(prepared.manifest, files);
      return {
        valid: sem.valid,
        scriptsNotExecuted: true,
        sha256,
        title: prepared.manifest.title,
        formatVersion: prepared.manifest.formatVersion,
        manifest: prepared.manifest,
        zip,
        migration: prepared.migration,
        graphHash: graph.hash,
        assetCount: graph.nodes.length,
        issues: [...prepared.warnings, ...prepared.info, ...sem.issues],
      };
    } catch (e) {
      if (e instanceof PackageValidationError) {
        return { valid: false, scriptsNotExecuted: true, sha256, issues: e.issues };
      }
      throw e;
    }
  }

  /**
   * Configures capability policy, trophies, and game-scoped save metadata once a
   * validated manifest is mounted (CORE-01, CORE-06, CORE-11).
   */
  _configureManifestSubsystems = manifest => {
    if (!this.engine || !manifest) return;
    this.engine.scriptPolicy = resolvePolicy(
      manifest.capabilities || [],
      this.engine.hostGrants || {}
    );
    this.engine.trophyManager?.loadFromManifest?.(manifest);
    this.engine.saveManager?.configureFromManifest?.(manifest.saveConfig);
    this.engine.saveManager?.loadMetadata?.();
    this.engine.menuManager?.registerManifestMenus?.(manifest.menus);
    if (manifest.settings && typeof manifest.settings === 'object') {
      const audio = this.engine.audioSystem;
      if (audio) {
        if (typeof manifest.settings.musicVolume === 'number') {
          audio.setChannelVolume?.('music', manifest.settings.musicVolume);
        }
        if (typeof manifest.settings.sfxVolume === 'number') {
          audio.setChannelVolume?.('sfx', manifest.settings.sfxVolume);
        }
      }
      if (typeof manifest.settings.language === 'string' && manifest.settings.language) {
        this.engine.localization?.setLocale?.(manifest.settings.language);
      }
    }
    if (typeof manifest.defaultLocale === 'string' && manifest.defaultLocale.trim()) {
      this.engine.localization?.setFallbackLocale?.(manifest.defaultLocale.trim());
      if (!manifest.settings?.language) {
        this.engine.localization?.setLocale?.(manifest.defaultLocale.trim());
      }
    }
  };

  /**
   * Shared validated package mounting path (CJ-01).
   * Eliminates duplicated subsystem, network, stateRegistry, universe, and
   * initialZones boot logic across manifest URL, ZIP, and bundleGame paths.
   */
  _mountValidatedPackage = async (manifest, zipAdapter, { isRemote = false, menu = null } = {}) => {
    this.validatedManifest = manifest;
    this.manifest = manifest;
    this.zip = zipAdapter;

    this._configureManifestSubsystems(manifest);

    if (manifest.network?.enabled === true && Boolean(manifest.network?.url)) {
      debug('SpritzPlayer', 'Network connection found -- attempting connection');
      if (manifest.network.authority) {
        this.engine.networkManager.setAuthority(manifest.network.authority);
      }
      await this.engine.networkManager.connect(manifest.network.url, {
        allowedHosts: manifest.network.allowedHosts,
        maxPlayers: manifest.network.maxPlayers,
        tickRate: manifest.network.tickRate,
        room: manifest.network.room,
        reconnect: manifest.network.reconnect,
        reconnectIntervalMs: manifest.network.reconnectIntervalMs,
      });
    }

    if (!this.world || isRemote) {
      this.world = new World(this, 'dynamic');
    }
    const world = this.world;

    if (this.engine?.contentDatabase?.loadFromZip) {
      await this.engine.contentDatabase.loadFromZip(zipAdapter);
      this.engine.contentDatabase.hydrateEngine(this.engine, world);
    } else {
      await this.engine?.stateRegistry?.loadFromZip?.(zipAdapter);
    }
    const activeLocale =
      this.engine?.localization?.getLocale?.() ||
      manifest.defaultLocale ||
      manifest.settings?.language ||
      'en';
    await this.engine?.localization?.loadFromZip?.(zipAdapter, activeLocale);
    await this._loadUniverseFromZip(world, zipAdapter);

    for (const zoneId of manifest.initialZones) {
      if (isRemote) {
        await world.loadZone(zoneId, true, false, null);
      } else {
        await world.loadZoneFromZip(zoneId, zipAdapter, true, null);
      }
    }

    // Re-apply any mounted .pxa BYOC avatar now that initial zones & avatar sprite exist
    if (this.engine?.avatarBundleManager?.avatarDoc && this.engine?.applyActiveByocToWorld) {
      await this.engine.applyActiveByocToWorld();
    }

    world.isPaused = false;
    if (menu) {
      menu.completed = true;
      menu.unhookListener?.();
    }
    this.loaded = true;
  };

  /**
   * Validated manifest-URL load: fetch -> validate/migrate -> scene creation.
   * @param {string} url - URL to manifest.json
   */
  loadValidatedFromManifest = async url => {
    debug('SpritzPlayer', 'Loading from manifest URL:', url);
    const response = await fetch(url);
    if (!response.ok) {
      throw new PackageValidationError(
        `Failed to fetch manifest: ${response.status} ${response.statusText}`,
        [
          {
            code: 'fetch-failed',
            path: '',
            severity: 'error',
            message: `${response.status} ${response.statusText}`,
          },
        ]
      );
    }
    const raw = await response.json();
    const prepared = SpritzPlayer.prepareManifest(raw);
    debug('SpritzPlayer', `Manifest valid (${prepared.migration})`, prepared.manifest.title);

    const basePath = url.substring(0, url.lastIndexOf('/'));
    Resources.setBasePath(basePath);
    await this._mountValidatedPackage(prepared.manifest, RemotePackage, { isRemote: true });
  };

  /**
   * Override: route manifest-URL loads through validation.
   */
  loadFromManifest = async url => {
    try {
      await this.loadValidatedFromManifest(url);
    } catch (e) {
      debug('SpritzPlayer', 'Validated load failed:', e.message);
      if (this.engine.triggerError) this.engine.triggerError(e);
      throw e;
    }
  };

  /**
   * Validated zip load: manifest is validated BEFORE any zone is created.
   * Accepts an optional pre-validated `{ zip, manifest }` to avoid double unzip (CN-05).
   * @param {File|Blob} file - .pxz file
   * @param {object|null} menu - start menu to complete
   * @param {{ zip?: object, manifest?: object }|null} [preValidated]
   */
  loadValidatedZip = async (file, menu, preValidated = null) => {
    if (preValidated?.zip && preValidated?.manifest) {
      debug('SpritzPlayer', 'Mounting pre-validated archive:', preValidated.manifest.title);
      await this._mountValidatedPackage(preValidated.manifest, asPackageZip(preValidated.zip), {
        isRemote: false,
        menu,
      });
      return;
    }

    const zip = await JSZip.loadAsync(file);
    const entry = getManifestEntry(zip);
    if (!entry) {
      throw new PackageValidationError('Archive has no manifest.json', [
        {
          code: 'missing-manifest',
          path: '',
          severity: 'error',
          message: 'Archive has no manifest.json',
        },
      ]);
    }
    const archiveFiles = Object.keys(zip.files).filter(n => !zip.files[n].dir);
    const prepared = SpritzPlayer.prepareManifest(JSON.parse(await entry.async('string')), {
      archiveFiles,
    });
    debug('SpritzPlayer', `Zip manifest valid (${prepared.migration})`, prepared.manifest.title);

    await this._mountValidatedPackage(prepared.manifest, zip, { isRemote: false, menu });
  };

  /**
   * Loads optional `universe.json` federation manifest from a `.pxz` archive into PortalManager.
   */
  _loadUniverseFromZip = async (world, zip) => {
    try {
      const uniEntry = zip?.file?.('universe.json');
      if (!uniEntry) return;
      const universeDoc = JSON.parse(await uniEntry.async('string'));
      world?.portalManager?.loadUniverse?.(universeDoc);
      debug('SpritzPlayer', 'Loaded universe.json federation manifest:', universeDoc?.id);
    } catch (err) {
      debug('SpritzPlayer', 'Optional universe.json skipped:', err?.message);
    }
  };

  init = async engine => {
    this.loaded = false;
    this.engine = engine;
    this.world = new World(this, 'dynamic');
    const world = this.world;

    // Manifest-URL path: validated load.
    if (
      engine.manifestUrl &&
      engine.manifestUrl !== 'null' &&
      !engine.manifestUrl.endsWith('/null')
    ) {
      try {
        await this.loadValidatedFromManifest(engine.manifestUrl);
      } catch (e) {
        if (engine.triggerError) engine.triggerError(e);
      }
      return;
    }

    // Console/editor supplied package file (or pre-validated archive): mount directly.
    if (engine.preValidatedArchive?.zip && engine.preValidatedArchive?.manifest) {
      try {
        await this.loadValidatedZip(engine.gameFile, null, engine.preValidatedArchive);
      } catch (e) {
        if (engine.triggerError) engine.triggerError(e);
      }
      return;
    }

    if (engine.gameFile) {
      try {
        await this.loadValidatedZip(engine.gameFile, null);
      } catch (e) {
        if (engine.triggerError) engine.triggerError(e);
      }
      return;
    }

    // Editor Play Game path: use the currently opened package and its initial
    // zones so menu, cutscene, scripts, portals, and battle flow run together.
    if (this.bundleGame?.zip && this.bundleGame?.manifest) {
      try {
        const zip = asPackageZip(this.bundleGame.zip);
        const manifest = SpritzPlayer.prepareManifest(this.bundleGame.manifest).manifest;
        await this._mountValidatedPackage(manifest, zip, { isRemote: false });
      } catch (e) {
        if (engine.triggerError) engine.triggerError(e);
      }
      return;
    }

    // Bundle path: pre-loaded zip + parsed map data (used by editor SceneTest).
    // Bypasses the file-upload dialog and loads the zone directly.
    if (this.bundleZip && this.bundleMap) {
      try {
        const { id: mapId, mapJson, cellsJson } = this.bundleMap;

        // zip.js FS -> JSZip-compatible file() API. Preserve text and binary
        // reads because maps load textures, sprites, audio and model data too.
        const adapter = asPackageZip(this.bundleZip);
        this.zip = adapter;
        if (this.manifest) {
          this._configureManifestSubsystems(this.manifest);
        }

        const z = new Zone(mapId, world);
        await z.loadZoneFromZip(mapJson, cellsJson, adapter, true, { deferMode: true });
        z._active = true;
        world.zoneDict[mapId] = z;
        if (!world.zoneList.includes(z)) world.zoneList.push(z);
        world.currentZoneId = mapId;
        world._syncActiveZoneEntities?.(z);
        world._bindCameraForZone?.(z);

        // If no avatar/bound target exists in the tested scene, frame the zone's
        // center so the preview camera never points into empty void.
        const cam = engine?.renderManager?.camera;
        if (cam && !cam.getBoundTarget?.()) {
          const bx = z.bounds?.[0] ?? 0;
          const by = z.bounds?.[1] ?? 0;
          const w = z.size?.[0] ?? 16;
          const h = z.size?.[1] ?? 16;
          cam.setTarget?.([bx + w * 0.5, by + h * 0.5, 0]);
        }

        if (z.mode) await z.loadMode(z.mode);
        // Play any zone audio
        if (z.audio) z.audio.playAudio();
        world.isPaused = false;
        this.loaded = true;
      } catch (e) {
        debug('SpritzPlayer', 'Bundle load failed:', e.message);
        if (engine.triggerError) engine.triggerError(e);
      }
      return;
    }

    // Zip path: same start-menu flow as the base class, but the manifest is
    // validated before any zone is created (P1-09).
    const loadZipFile = (menu, skipClick = false) => {
      if (!skipClick || engine.fileUpload.files.length === 0) {
        engine.fileUpload.click();
        engine.fileUpload.onchange = async () => {
          try {
            await this.loadValidatedZip(engine.fileUpload.files[0], menu);
          } catch (e) {
            debug('SpritzPlayer', 'Zip load failed:', e.message);
            if (engine.triggerError) engine.triggerError(e);
          }
        };
        return;
      }
      this.loadValidatedZip(engine.fileUpload.files[0], menu).catch(e => {
        if (engine.triggerError) engine.triggerError(e);
      });
    };

    world.startMenu({
      start: {
        pausable: false,
        text: 'Load Spritz File',
        prompt: 'Please select a spritz (.pxz) file...',
        x: engine.screenSize().width / 2 - 75,
        y: engine.screenSize().height / 2 - 50,
        w: 150,
        h: 75,
        quittable: false,
        colours: { top: '#333', bottom: '#777', background: '#999', text: '#fff' },
        onEnter: true,
        onOpen: () => {
          this.isPaused = true;
        },
        trigger: menu => {
          loadZipFile(menu);
        },
      },
    });
  };

  /**
   * Mount a Spritz cartridge (`.pxz`) into a DOM element for embedded playback.
   * Creates a full engine instance (no React required) and starts the game loop.
   * Input is routed through `engine.inputManager` to avoid duplicate listeners.
   *
   * @param {HTMLElement} el - DOM element to mount into
   * @param {ArrayBuffer|Uint8Array} bundleData - Raw `.pxz` Spritz cartridge bytes
   * @param {object} [options] - Mount options
   * @param {string} [options.manifestHash] - Expected §8 manifest hash (8-char FNV-1a or 64-char SHA-256)
   * @param {string} [options.archiveSha256] - Optional expected full-archive SHA-256 hash
   * @param {number} [options.width] - Viewport width (defaults to `manifest.settings.resolution` or 1280)
   * @param {number} [options.height] - Viewport height (defaults to `manifest.settings.resolution` or 720)
   * @returns {Promise<{ player: SpritzPlayer, engine: GLEngine, manifest: object, dispose: Function }>}
   */
  static async mountBundle(el, bundleData, options = {}) {
    if (!el) throw new Error('mountBundle: element is required');
    if (!bundleData) throw new Error('mountBundle: bundle data is required');

    // Optional full-archive SHA-256 verification before ZIP parsing
    if (options.archiveSha256) {
      const bytes = bundleData instanceof Uint8Array ? bundleData : new Uint8Array(bundleData);
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(hash))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      const expected = String(options.archiveSha256)
        .trim()
        .toLowerCase()
        .replace(/^sha256:/, '');
      if (hex !== expected) {
        throw new Error(`mountBundle: archive hash mismatch (expected ${expected}, got ${hex})`);
      }
    }

    // Load archive once and extract canonical manifest.json before verifying §8 manifestHash
    const zip = await JSZip.loadAsync(bundleData);
    const manifestEntry = getManifestEntry(zip);
    if (!manifestEntry) {
      throw new Error('mountBundle: bundle has no manifest.json');
    }

    const manifestText = await manifestEntry.async('string');

    let parsedManifestForViewport = null;
    try {
      parsedManifestForViewport = JSON.parse(manifestText);
    } catch {
      parsedManifestForViewport = null;
    }
    const resolvedViewport = resolveViewportDimensions(parsedManifestForViewport);
    const width = Number(options.width) > 0 ? Number(options.width) : resolvedViewport.width;
    const height = Number(options.height) > 0 ? Number(options.height) : resolvedViewport.height;

    // Verify §8 bundle.manifestHash (8-char hex FNV-1a or 64-char hex SHA-256 of manifest)
    if (options.manifestHash) {
      const expected = String(options.manifestHash)
        .trim()
        .toLowerCase()
        .replace(/^(sha256|fnv1a):/, '');
      if (/^[0-9a-f]{8}$/.test(expected)) {
        const actual = fnv1a(manifestText);
        if (actual !== expected) {
          throw new Error(
            `mountBundle: manifest FNV-1a hash mismatch (expected ${expected}, got ${actual})`
          );
        }
      } else if (/^[0-9a-f]{64}$/.test(expected)) {
        const manifestBytes = new TextEncoder().encode(manifestText);
        const hash = await crypto.subtle.digest('SHA-256', manifestBytes);
        const actual = Array.from(new Uint8Array(hash))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
        if (actual !== expected) {
          throw new Error(
            `mountBundle: manifest SHA-256 hash mismatch (expected ${expected}, got ${actual})`
          );
        }
      } else {
        throw new Error(
          `mountBundle: invalid manifestHash format "${options.manifestHash}" (expected 8-char FNV-1a or 64-char SHA-256 hex)`
        );
      }
    }

    const rawManifest = JSON.parse(manifestText);
    const prepared = SpritzPlayer.prepareManifest(rawManifest);

    // Create canvases (main, hud, mipmap, gamepad)
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';

    const hudCanvas = document.createElement('canvas');
    hudCanvas.width = width;
    hudCanvas.height = height;
    hudCanvas.style.position = 'absolute';
    hudCanvas.style.top = '0';
    hudCanvas.style.left = '0';
    hudCanvas.style.width = '100%';
    hudCanvas.style.height = '100%';
    hudCanvas.style.pointerEvents = 'auto';

    const mipmapCanvas = document.createElement('canvas');
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.style.display = 'none';

    // Container for relative positioning
    const container = document.createElement('div');
    container.style.position = 'relative';
    container.style.width = '100%';
    container.style.height = '100%';
    container.appendChild(canvas);
    container.appendChild(hudCanvas);
    el.appendChild(container);

    // Create engine
    const engine = new GLEngine(canvas, hudCanvas, mipmapCanvas, fileInput, width, height);
    engine.manifestUrl = null; // Bundle is provided directly, not via URL

    // Create player (SpritzProvider)
    const player = new SpritzPlayer();
    player.manifest = prepared.manifest;
    player.bundleZip = zip;
    player.bundleGame = { zip, manifest: prepared.manifest };

    // Error handler
    engine.triggerError = err => {
      console.error('SpritzPlayer mountBundle error:', err);
    };

    // Initialize engine with player (engine.inputManager handles keyboard/mouse/touch/gamepad)
    await engine.init(player);

    // Start the game loop
    engine.render();

    const dispose = () => {
      // Stop the render loop
      if (engine.requestId) {
        cancelAnimationFrame(engine.requestId);
        engine.requestId = null;
      }
      // Remove DOM
      if (container.parentNode === el) {
        el.removeChild(container);
      }
      // Destroy/close engine and all InputManager listeners
      if (typeof engine.destroy === 'function') engine.destroy();
      else if (engine.close) engine.close();
    };

    return {
      player,
      engine,
      manifest: prepared.manifest,
      warnings: prepared.warnings,
      canvas,
      dispose,
    };
  }
}
