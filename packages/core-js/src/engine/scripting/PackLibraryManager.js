/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import JSZip from 'jszip';
import { resolvePackParams, validatePackArchive } from 'pixospritz-specs/pack';
import { debug, debugWarn } from '../utils/debugLogger.js';

/**
 * Normalizes a pack or script filename into a valid Lua identifier namespace.
 * @param {string} raw
 * @returns {string}
 */
function toNamespace(raw) {
  const clean = String(raw || '')
    .replace(/^.*\//, '')
    .replace(/\.(pxs|pxpack)$/i, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+/, '');
  if (!clean) return 'pack';
  return /^[0-9]/.test(clean) ? `lib_${clean}` : clean;
}

/**
 * PackLibraryManager — Mounts `.pxpack` library plugins and project-local
 * `scripts/lib/*.pxs` modules into `pixos.lib.<namespace>`, merges pack data
 * tables into `ContentDatabase`, registers parameterized pack VFX, and manages
 * configurable pack parameters without duplicating files into creator projects.
 */
export default class PackLibraryManager {
  /**
   * @param {import('../core/index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    /** @type {Map<string, object>} packId -> mounted pack record */
    this.packs = new Map();
    /** @type {Map<string, object>} namespace -> Lua table or plain JS object */
    this.libraries = new Map();
    /** @type {Map<string, object>} vfxId -> { packId, namespace, file, params, source } */
    this.vfxCatalog = new Map();
    /** @type {Map<string, string>} virtualPath -> script source */
    this.scriptSources = new Map();
    /** @type {Map<string, object>} packId -> resolved parameter map */
    this.packParams = new Map();
    /** @type {object|null} Shared interpreter instance used to evaluate mounted libraries */
    this._interpreter = null;
  }

  /**
   * Clears all mounted pack libraries and cached VFX metadata.
   */
  clear() {
    this.packs.clear();
    this.libraries.clear();
    this.vfxCatalog.clear();
    this.scriptSources.clear();
    this.packParams.clear();
    this._interpreter = null;
  }

  /**
   * Resolves or creates the interpreter used for evaluating library modules.
   * @param {object} [interpreter]
   * @returns {object|null}
   */
  _resolveInterpreter(interpreter = null) {
    if (interpreter) {
      this._interpreter = interpreter;
      return interpreter;
    }
    if (this._interpreter) return this._interpreter;
    if (typeof this.engine?.getScriptInterpreter === 'function') {
      const resolved = this.engine.getScriptInterpreter();
      if (resolved) {
        this._interpreter = resolved;
        return this._interpreter;
      }
    }
    return null;
  }

  /**
   * Mounts all enabled packs declared in `manifest.packs` (from embedded
   * `packs/<id>.pxpack` or `packs/<id>/pack.json`) plus project-local
   * `scripts/lib/*.pxs` modules from the cartridge archive.
   * @param {object} zip - JSZip or package zip adapter
   * @param {object} [manifest]
   * @param {object} [interpreter]
   * @returns {Promise<{ mountedPacks: string[], mountedLibs: string[] }>}
   */
  async mountFromCartridge(zip, manifest = {}, interpreter = null) {
    const mountedPacks = [];
    const mountedLibs = [];
    if (!zip || typeof zip.file !== 'function') {
      return { mountedPacks, mountedLibs };
    }

    const declaredPacks = Array.isArray(manifest?.packs) ? manifest.packs : [];
    for (const entry of declaredPacks) {
      const packRef = typeof entry === 'string' ? { id: entry, enabled: true } : entry;
      if (!packRef?.id || packRef.enabled === false) continue;

      const archiveEntry = zip.file(`packs/${packRef.id}.pxpack`);
      if (archiveEntry && typeof archiveEntry.async === 'function') {
        try {
          const bytes = await archiveEntry.async('uint8array');
          const res = await this.mountPackBytes(bytes, {
            paramOverrides: packRef.params || {},
            interpreter,
          });
          if (res.ok) mountedPacks.push(res.id);
        } catch (err) {
          debugWarn('PackLibraryManager', `Failed to mount embedded pack "${packRef.id}":`, err);
        }
        continue;
      }

      const folderManifest = zip.file(`packs/${packRef.id}/pack.json`);
      if (folderManifest && typeof folderManifest.async === 'function') {
        try {
          const packJson = JSON.parse(await folderManifest.async('string'));
          const prefix = `packs/${packRef.id}/`;
          const subZip = {
            file: p => zip.file(`${prefix}${String(p || '').replace(/^\/+/, '')}`),
            files: null,
          };
          const res = await this.mountPackZip(subZip, {
            packJson,
            paramOverrides: packRef.params || {},
            interpreter,
          });
          if (res.ok) mountedPacks.push(res.id);
        } catch (err) {
          debugWarn('PackLibraryManager', `Failed to mount folder pack "${packRef.id}":`, err);
        }
      }
    }

    // Auto-mount project-local reusable libraries under `scripts/lib/*.pxs`
    const libPaths = this._listZipPaths(zip, /^scripts\/lib\/[^/]+\.pxs$/i);
    for (const libPath of libPaths) {
      try {
        const entry = zip.file(libPath);
        if (!entry || typeof entry.async !== 'function') continue;
        const source = await entry.async('string');
        const ns = toNamespace(libPath);
        await this.registerLocalLibrary(ns, libPath, source, interpreter);
        mountedLibs.push(ns);
      } catch (err) {
        debugWarn('PackLibraryManager', `Failed to mount local library "${libPath}":`, err);
      }
    }

    return { mountedPacks, mountedLibs };
  }

  /**
   * Lists matching file paths from either a JSZip instance or a package zip adapter.
   * @param {object} zip
   * @param {RegExp} regex
   * @returns {string[]}
   */
  _listZipPaths(zip, regex) {
    if (zip?.files && typeof zip.files === 'object') {
      return Object.keys(zip.files)
        .filter(p => !zip.files[p]?.dir && regex.test(p))
        .sort();
    }
    if (typeof zip?.file === 'function') {
      const matched = zip.file(regex);
      if (Array.isArray(matched)) {
        return matched
          .map(e => e?.name)
          .filter(Boolean)
          .sort();
      }
    }
    return [];
  }

  /**
   * Loads and mounts a `.pxpack` archive from raw bytes.
   * @param {Uint8Array|ArrayBuffer} bytes
   * @param {{ paramOverrides?: Record<string, any>, interpreter?: object }} [opts]
   */
  async mountPackBytes(bytes, opts = {}) {
    const packZip = await JSZip.loadAsync(bytes);
    return this.mountPackZip(packZip, opts);
  }

  /**
   * Mounts a `.pxpack` JSZip archive: validates `pack.json`, merges `data/*.json`
   * into `ContentDatabase`, registers parameterized `plugin.vfx`, registers all
   * pack scripts in the virtual FS, and evaluates `plugin.entry` onto `pixos.lib.<ns>`.
   * @param {object} packZip
   * @param {{ packJson?: object, paramOverrides?: Record<string, any>, interpreter?: object }} [opts]
   */
  async mountPackZip(packZip, opts = {}) {
    let packJson = opts.packJson || null;
    if (!packJson) {
      const manifestEntry = packZip?.file?.('pack.json');
      if (!manifestEntry || typeof manifestEntry.async !== 'function') {
        return { ok: false, error: 'Pack archive is missing pack.json' };
      }
      packJson = JSON.parse(await manifestEntry.async('string'));
    }

    const zipFileList = packZip?.files && typeof packZip.files === 'object' ? packZip.files : null;
    const validation = validatePackArchive(zipFileList, packJson);
    if (!validation.valid) {
      const firstErr = validation.issues.find(i => i.severity === 'error');
      return {
        ok: false,
        id: packJson.id || 'unknown',
        error: firstErr?.message || 'Invalid .pxpack archive',
        issues: validation.issues,
      };
    }

    const packId = packJson.id;
    const plugin = packJson.plugin || null;
    const namespace = toNamespace(plugin?.namespace || packId);
    const resolvedParams = resolvePackParams(plugin?.params || {}, opts.paramOverrides || {});
    this.packParams.set(packId, resolvedParams);

    // 1. Merge pack `data/*.json` into ContentDatabase without duplicating files
    if (this.engine?.contentDatabase?.loadOverlayFromZip && packZip?.file) {
      await this.engine.contentDatabase.loadOverlayFromZip(packZip, `pack:${packId}`);
      this.engine.contentDatabase.hydrateEngine?.(this.engine, this.engine.spritz?.world || null);
    }

    // 2. Register all script files declared in contents.scripts + plugin.entry
    const interp = this._resolveInterpreter(opts.interpreter);
    const scriptFiles = new Set();
    for (const entry of packJson.contents?.scripts || []) {
      for (const f of entry.files || []) {
        if (String(f).endsWith('.pxs')) scriptFiles.add(f);
      }
    }
    if (plugin?.entry) scriptFiles.add(plugin.entry);

    for (const relPath of scriptFiles) {
      const fileEntry = packZip.file(relPath);
      if (!fileEntry || typeof fileEntry.async !== 'function') continue;
      const src = await fileEntry.async('string');
      const vPath = `@packs/${packId}/${relPath}`;
      this.scriptSources.set(vPath, src);
      interp?.registerScript?.(vPath, src);
      interp?.registerScript?.(`${packId}/${relPath.replace(/^scripts\//, '')}`, src);
    }

    // 3. Register parameterized VFX definitions declared in plugin.vfx
    const registeredVfx = [];
    if (Array.isArray(plugin?.vfx)) {
      for (const vfxSpec of plugin.vfx) {
        if (!vfxSpec?.id || !vfxSpec?.file) continue;
        const vfxEntry = packZip.file(vfxSpec.file);
        if (!vfxEntry || typeof vfxEntry.async !== 'function') continue;
        const rawText = await vfxEntry.async('string');
        const namespacedId = `${packId}:${vfxSpec.id}`;
        const shortNsId = `${namespace}:${vfxSpec.id}`;
        const meta = {
          id: vfxSpec.id,
          packId,
          namespace,
          file: vfxSpec.file,
          params: vfxSpec.params || {},
          source: rawText,
        };
        this.vfxCatalog.set(namespacedId, meta);
        this.vfxCatalog.set(shortNsId, meta);

        if (vfxSpec.file.endsWith('.json')) {
          try {
            const parsed = JSON.parse(rawText);
            this.engine?.registerVfxDefinitions?.({ ...parsed, id: namespacedId });
            this.engine?.registerVfxDefinitions?.({ ...parsed, id: shortNsId });
          } catch (err) {
            debugWarn('PackLibraryManager', `Invalid VFX JSON in ${namespacedId}:`, err);
          }
        }
        registeredVfx.push(namespacedId);
      }
    }

    // 4. Evaluate plugin.entry (or first script) and mount onto pixos.lib.<namespace>
    let exportedValue = null;
    const entryPath = plugin?.entry || null;
    if (entryPath && interp) {
      const entrySource = this.scriptSources.get(`@packs/${packId}/${entryPath}`);
      if (entrySource) {
        exportedValue = await this._evaluateLibrary(namespace, entrySource, resolvedParams, interp);
      }
    }

    const record = {
      id: packId,
      name: packJson.name || packId,
      version: packJson.version || '1.0.0',
      namespace,
      plugin,
      params: resolvedParams,
      vfx: registeredVfx,
      hasExports: exportedValue != null,
    };
    this.packs.set(packId, record);

    this.engine?._callbackManager?.emit?.('pack:mounted', {
      id: packId,
      namespace,
      version: record.version,
    });
    debug('PackLibraryManager', `Mounted pack "${packId}" as pixos.lib.${namespace}`);

    return { ok: true, id: packId, namespace, params: resolvedParams, vfx: registeredVfx };
  }

  /**
   * Registers and evaluates a project-local reusable library (`scripts/lib/<name>.pxs`).
   * @param {string} namespace
   * @param {string} virtualPath
   * @param {string} source
   * @param {object} [interpreter]
   */
  async registerLocalLibrary(namespace, virtualPath, source, interpreter = null) {
    const ns = toNamespace(namespace);
    this.scriptSources.set(virtualPath, source);
    const interp = this._resolveInterpreter(interpreter);
    interp?.registerScript?.(virtualPath, source);
    if (interp) {
      await this._evaluateLibrary(ns, source, {}, interp);
    }
    return ns;
  }

  /**
   * Hot-reloads a library script (for Studio Playtest HMR) and updates `pixos.lib.<ns>`.
   * @param {string} filePath
   * @param {string} content
   * @param {object} [interpreter]
   */
  async reloadLibraryScript(filePath, content, interpreter = null) {
    const clean = String(filePath || '').replace(/^\/+/, '');
    if (!/^scripts\/lib\/[^/]+\.pxs$/i.test(clean)) return false;
    const ns = toNamespace(clean);
    await this.registerLocalLibrary(ns, clean, content, interpreter);
    return true;
  }

  /**
   * Evaluates a Lua library module and stores its returned export table under `namespace`.
   * @param {string} namespace
   * @param {string} source
   * @param {Record<string, any>} params
   * @param {object} interpreter
   */
  async _evaluateLibrary(namespace, source, params, interpreter) {
    try {
      if (!interpreter.env) interpreter.createEnv();
      if (!interpreter.library) interpreter.initLibrary();
      const prevParams = interpreter.env._G?.get?.('PACK_PARAMS');
      const TableCtor = interpreter.pixoscript?.Table;
      const paramTable =
        TableCtor && params && typeof params === 'object' ? new TableCtor(params) : params;
      if (interpreter.env._G?.set) {
        interpreter.env._G.set('PACK_PARAMS', paramTable);
      }
      let result = await interpreter.run(source, { sync: true, sandbox: false });
      if (interpreter.env._G?.set) {
        interpreter.env._G.set('PACK_PARAMS', prevParams);
      }
      // PixoScript returns [val] for multi-return chunks
      if (Array.isArray(result) && result.length === 1) {
        result = result[0];
      }
      if (result != null) {
        this.libraries.set(namespace, result);
      }
      return result;
    } catch (err) {
      debugWarn('PackLibraryManager', `Failed to evaluate library "${namespace}":`, err);
      return null;
    }
  }

  /**
   * Returns resolved parameters for a mounted pack ID or namespace.
   * @param {string} packIdOrNs
   * @returns {Record<string, any>}
   */
  getPackParams(packIdOrNs) {
    if (this.packParams.has(packIdOrNs)) {
      return { ...this.packParams.get(packIdOrNs) };
    }
    for (const rec of this.packs.values()) {
      if (rec.namespace === packIdOrNs) {
        return { ...(this.packParams.get(rec.id) || {}) };
      }
    }
    return {};
  }

  /**
   * Updates parameters for a mounted pack (used by Studio Playtest HMR Inspector).
   * @param {string} packId
   * @param {Record<string, any>} patch
   * @returns {Record<string, any>|null}
   */
  setPackParams(packId, patch = {}) {
    const rec = this.packs.get(packId);
    if (!rec) return null;
    const merged = resolvePackParams(rec.plugin?.params || {}, {
      ...(this.packParams.get(packId) || {}),
      ...patch,
    });
    this.packParams.set(packId, merged);
    rec.params = merged;
    this.engine?._callbackManager?.emit?.('pack:params_changed', {
      id: packId,
      namespace: rec.namespace,
      params: merged,
    });
    return merged;
  }

  /**
   * Resolves a parameterized VFX entry declared by a mounted pack.
   * @param {string} vfxId
   * @returns {object|null}
   */
  resolvePackVfx(vfxId) {
    return this.vfxCatalog.get(String(vfxId || '')) || null;
  }

  /**
   * Lists all mounted packs and libraries for Studio diagnostics / IntelliSense.
   * @returns {{ packs: object[], libraries: string[] }}
   */
  listMounted() {
    return {
      packs: Array.from(this.packs.values()),
      libraries: Array.from(this.libraries.keys()),
    };
  }

  /**
   * Builds the live `pixos.lib` Lua table containing every mounted pack/library namespace.
   * @param {object} pixoscript
   * @param {Function} toLuaVal
   */
  buildLuaLibTable(pixoscript, toLuaVal) {
    const tbl = new pixoscript.Table();
    for (const [ns, exportsObj] of this.libraries.entries()) {
      tbl.rawset(ns, exportsObj instanceof pixoscript.Table ? exportsObj : toLuaVal(exportsObj));
    }
    return tbl;
  }
}
