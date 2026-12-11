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
import World from '@Engine/core/scene/world.js';
import Zone from '@Engine/core/scene/zone.js';
import JSZip from 'jszip';
import { debug } from '@Engine/utils/debug-logger.js';
import Resources from '@Engine/utils/resources.js';
import { validateManifest } from 'pixospritz-specs/validator';
import { migrateManifest } from 'pixospritz-specs/migrations';
import { validateSemantics } from 'pixospritz-specs/semantic';
import { buildAssetGraph, fnv1a } from 'pixospritz-specs/asset-graph';
import { resolvePolicy } from '@Engine/scripting/script-policy.js';
import { normalizePointerEvent } from '@Engine/core/input/normalizePointerEvent.js';
import RemotePackage from '../engine/utils/RemotePackage.js';

/**
 * Typed error for package validation failures — P1-09.
 * Invalid or future packages fail with this (carrying structured issues),
 * never with partial scene state.
 */
export class PackageValidationError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = 'PackageValidationError';
    this.code = 'PACKAGE_VALIDATION_FAILED';
    this.issues = issues;
  }
}

/**
 * Find a zip.js FS entry by archive-relative path with directory boundary enforcement.
 * @param {Object} zip - zip.js FS instance (has .root with .children tree)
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

async function readZipEntry(entry, type = 'string') {
  if (!entry || !entry.data || typeof entry.data.getData !== 'function') {
    throw new Error('readZipEntry: entry missing data.getData');
  }
  const stream = new TransformStream();
  const response = new Response(stream.readable);
  let dataPromise;
  switch (type) {
    case 'arraybuffer':
    case 'arrayBuffer':
      dataPromise = response.arrayBuffer();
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

function asPackageZip(zip) {
  if (zip && typeof zip.file === 'function') return zip;
  return {
    file: path => {
      const entry = findZipEntry(zip, path);
      return entry ? { async: type => readZipEntry(entry, type) } : null;
    },
    has: async path => Boolean(findZipEntry(zip, path)),
  };
}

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
   * Inspect a pixozine archive WITHOUT executing anything — P1-09.
   * Optionally verifies the archive against an expected SHA-256 checksum.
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
    const entry = zip.file('manifest.json');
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
    this.engine.saveManager?.loadMetadata?.();
  };

  /**
   * Validated manifest-URL load: fetch -> validate/migrate -> scene creation.
   * @param {string} url - URL to manifest.json
   */
  loadValidatedFromManifest = async url => {
    debug('PixozinePlayer', 'Loading from manifest URL:', url);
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
    this.validatedManifest = prepared.manifest;
    this.manifest = prepared.manifest;
    debug('PixozinePlayer', `Manifest valid (${prepared.migration})`, prepared.manifest.title);

    const basePath = url.substring(0, url.lastIndexOf('/'));
    Resources.setBasePath(basePath);
    this.zip = RemotePackage;
    const manifest = prepared.manifest;

    this._configureManifestSubsystems(manifest);

    if (manifest.network?.enabled === true && Boolean(manifest.network?.url)) {
      debug('PixozinePlayer', 'Network connection found -- attempting connection');
      if (manifest.network.authority) {
        this.engine.networkManager.setAuthority(manifest.network.authority);
      }
      await this.engine.networkManager.connect(manifest.network.url, {
        allowedHosts: manifest.network.allowedHosts,
      });
    }

    const world = new World(this, 'dynamic');
    this.world = world;
    await this.engine?.stateRegistry?.loadFromZip?.(RemotePackage);
    await this._loadUniverseFromZip(world, RemotePackage);
    for (const zone of manifest.initialZones) {
      await world.loadZone(zone, true, false, null);
    }
    world.isPaused = false;
    this.loaded = true;
  };

  /**
   * Override: route manifest-URL loads through validation.
   */
  loadFromManifest = async url => {
    try {
      await this.loadValidatedFromManifest(url);
    } catch (e) {
      debug('PixozinePlayer', 'Validated load failed:', e.message);
      if (this.engine.triggerError) this.engine.triggerError(e);
      throw e;
    }
  };

  /**
   * Validated zip load: manifest is validated BEFORE any zone is created.
   * @param {File|Blob} file - .pxz file
   * @param {object|null} menu - start menu to complete
   */
  loadValidatedZip = async (file, menu) => {
    const zip = await JSZip.loadAsync(file);
    this.zip = zip;

    const entry = zip.file('manifest.json');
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
    const prepared = SpritzPlayer.prepareManifest(JSON.parse(await entry.async('string')));
    this.validatedManifest = prepared.manifest;
    this.manifest = prepared.manifest;
    const manifest = prepared.manifest;
    debug('PixozinePlayer', `Zip manifest valid (${prepared.migration})`, manifest.title);

    this._configureManifestSubsystems(manifest);

    if (manifest.network?.enabled === true && Boolean(manifest.network?.url)) {
      if (manifest.network.authority) {
        this.engine.networkManager.setAuthority(manifest.network.authority);
      }
      await this.engine.networkManager.connect(manifest.network.url, {
        allowedHosts: manifest.network.allowedHosts,
      });
    }

    await this.engine?.stateRegistry?.loadFromZip?.(zip);
    const world = this.world;
    await this._loadUniverseFromZip(world, zip);
    for (const zone of manifest.initialZones) {
      await world.loadZoneFromZip(zone, zip, true, null);
    }
    world.isPaused = false;
    if (menu) {
      menu.completed = true;
      menu.unhookListener?.();
    }
    this.loaded = true;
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
      debug('PixozinePlayer', 'Loaded universe.json federation manifest:', universeDoc?.id);
    } catch (err) {
      debug('PixozinePlayer', 'Optional universe.json skipped:', err?.message);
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

    // Console/editor supplied package file: validate and mount it directly.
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
        this.validatedManifest = manifest;
        this.manifest = manifest;
        this.zip = zip;
        this._configureManifestSubsystems(manifest);
        await engine.stateRegistry?.loadFromZip?.(zip);
        await this._loadUniverseFromZip(world, zip);
        if (manifest.network?.enabled === true && Boolean(manifest.network?.url)) {
          if (manifest.network.authority) {
            engine.networkManager.setAuthority(manifest.network.authority);
          }
          await engine.networkManager.connect(manifest.network.url, {
            allowedHosts: manifest.network.allowedHosts,
          });
        }
        for (const zoneId of manifest.initialZones) {
          await world.loadZoneFromZip(zoneId, zip, true, null);
        }
        world.isPaused = false;
        this.loaded = true;
      } catch (e) {
        if (engine.triggerError) engine.triggerError(e);
      }
      return;
    }

    // Bundle path: pre-loaded zip + parsed map data (used by editor SceneTest).
    // Bypasses the file-upload dialog and loads the zone directly.
    if (this.bundleZip && this.bundleMap) {
      try {
        const world = this.world;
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
        world.zoneDict[mapId] = z;
        world.zoneList.push(z);
        world.currentZoneId = mapId;
        if (z.mode) await z.loadMode(z.mode);
        // Play any zone audio
        if (z.audio) z.audio.playAudio();
        world.isPaused = false;
        this.loaded = true;
      } catch (e) {
        debug('PixozinePlayer', 'Bundle load failed:', e.message);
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
            debug('PixozinePlayer', 'Zip load failed:', e.message);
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
   * Mount a spritz bundle into a DOM element for embedded playback.
   * Used by SVRN reader's PlayableEmbed to run games inside zines.
   * Creates a full engine instance (no React required) and starts the game loop.
   *
   * @param {HTMLElement} el - DOM element to mount into
   * @param {ArrayBuffer|Uint8Array} bundleData - Raw .spritz bundle bytes
   * @param {object} [options] - Mount options
   * @param {string} [options.manifestHash] - Expected §8 manifest hash (8-char FNV-1a or 64-char SHA-256)
   * @param {string} [options.archiveSha256] - Optional expected full-archive SHA-256 hash
   * @param {number} [options.width=480] - Viewport width
   * @param {number} [options.height=640] - Viewport height
   * @returns {Promise<{ player: SpritzPlayer, engine: GLEngine, manifest: object, dispose: Function }>}
   */
  static async mountBundle(el, bundleData, options = {}) {
    if (!el) throw new Error('mountBundle: element is required');
    if (!bundleData) throw new Error('mountBundle: bundle data is required');

    const width = options.width || 480;
    const height = options.height || 640;

    // Optional full-archive SHA-256 verification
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

    // Load archive and extract manifest before verifying §8 manifestHash
    const zip = await JSZip.loadAsync(bundleData);
    const manifestEntry = zip.file('manifest.json') || zip.file('spritz.json');
    if (!manifestEntry) {
      throw new Error('mountBundle: bundle has no manifest.json');
    }

    const manifestText = await manifestEntry.async('string');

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
    const gamepadCanvas = document.createElement('canvas');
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

    // Dynamically import engine to avoid circular deps
    const { default: GLEngine } = await import('@Engine/core/index.js');

    // Create engine
    const engine = new GLEngine(
      canvas,
      hudCanvas,
      mipmapCanvas,
      gamepadCanvas,
      fileInput,
      width,
      height
    );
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

    // Initialize engine with player
    await engine.init(player);

    // Set up input listeners on hud canvas with shared coordinate normalization
    const onKey = e => {
      try {
        if (player.onKeyEvent) player.onKeyEvent(e);
      } catch {
        /* ignore */
      }
    };
    const onTouch = e => {
      try {
        const adjusted = normalizePointerEvent(e, hudCanvas);
        if (adjusted && player.onTouchEvent) player.onTouchEvent(adjusted);
      } catch {
        /* ignore */
      }
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    hudCanvas.addEventListener('touchstart', onTouch, { passive: false });
    hudCanvas.addEventListener('touchmove', onTouch, { passive: false });
    hudCanvas.addEventListener('touchend', onTouch, { passive: false });
    hudCanvas.addEventListener('mousedown', onTouch);
    hudCanvas.addEventListener('mouseup', onTouch);
    hudCanvas.addEventListener('mousemove', onTouch);

    // Start the game loop
    engine.render();

    const dispose = () => {
      // Stop the render loop
      if (engine.requestId) {
        cancelAnimationFrame(engine.requestId);
        engine.requestId = null;
      }
      // Remove listeners
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      hudCanvas.removeEventListener('touchstart', onTouch);
      hudCanvas.removeEventListener('touchmove', onTouch);
      hudCanvas.removeEventListener('touchend', onTouch);
      hudCanvas.removeEventListener('mousedown', onTouch);
      hudCanvas.removeEventListener('mouseup', onTouch);
      hudCanvas.removeEventListener('mousemove', onTouch);
      // Remove DOM
      if (container.parentNode === el) {
        el.removeChild(container);
      }
      // Close engine
      if (engine.close) engine.close();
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
