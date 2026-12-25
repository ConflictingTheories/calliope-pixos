/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button } from '@pixospritz/ui';
import { resolvePackParams } from 'pixospritz-specs/pack';
import { setDynamicPackApi } from '../../shared/pixoscriptLanguage.js';
import { useToast } from '../../shared/components/Toast.jsx';
import './PackPluginsTool.css';

function toNamespace(raw) {
  const clean = String(raw || '')
    .replace(/^.*\//, '')
    .replace(/\.(pxs|pxpack)$/i, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+/, '');
  return clean || 'lib';
}

/**
 * Studio Packs & Plugins Manager (`pack-plugins` tool).
 * Lets creators enable/disable mounted `.pxpack` plugins, configure typed
 * `plugin.params` via auto-generated forms (live-synced to Playtest HMR),
 * inspect exported `pixos.lib.*` APIs/hooks/VFX, and scaffold reusable
 * project-local `scripts/lib/*.pxs` libraries.
 */
export default function PackPluginsTool({
  manifest = null,
  packageFiles = [],
  readPackageText = null,
  onSaveManifest = null,
  onWriteFile = null,
  onOpenAsset = null,
  onClose = null,
}) {
  const toast = useToast();
  const [packMetas, setPackMetas] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [newLibName, setNewLibName] = useState('');

  const declaredPacks = useMemo(() => {
    const raw = Array.isArray(manifest?.packs) ? manifest.packs : [];
    return raw
      .map(entry =>
        typeof entry === 'string'
          ? { id: entry, version: '1.0.0', enabled: true, params: {} }
          : {
              id: entry?.id || '',
              version: entry?.version || '1.0.0',
              enabled: entry?.enabled !== false,
              params: entry?.params && typeof entry.params === 'object' ? entry.params : {},
            }
      )
      .filter(p => p.id);
  }, [manifest]);

  const localLibs = useMemo(
    () =>
      (Array.isArray(packageFiles) ? packageFiles : [])
        .filter(p => /^scripts\/lib\/[^/]+\.pxs$/i.test(p))
        .sort()
        .map(filePath => ({
          path: filePath,
          namespace: toNamespace(filePath),
        })),
    [packageFiles]
  );

  // Load `packs/<id>/pack.json` metadata when embedded as folder packs in the project
  useEffect(() => {
    let cancelled = false;
    async function loadPackManifests() {
      if (typeof readPackageText !== 'function') return;
      const metaMap = {};
      const folderPackJsonPaths = (Array.isArray(packageFiles) ? packageFiles : []).filter(p =>
        /^packs\/[^/]+\/pack\.json$/i.test(p)
      );
      const idsToProbe = new Set([
        ...declaredPacks.map(p => p.id),
        ...folderPackJsonPaths.map(p => p.split('/')[1]),
      ]);
      for (const id of idsToProbe) {
        try {
          const raw = await readPackageText(`packs/${id}/pack.json`);
          if (raw) {
            metaMap[id] = JSON.parse(raw);
          }
        } catch {
          // Pack may be an archive-only reference or store pack
        }
      }
      if (!cancelled) setPackMetas(metaMap);
    }
    loadPackManifests();
    return () => {
      cancelled = true;
    };
  }, [declaredPacks, packageFiles, readPackageText]);

  // Keep Monaco's live `pixos.lib.*` IntelliSense synced with installed packs & local libs
  useEffect(() => {
    const entries = [];
    for (const p of declaredPacks) {
      if (!p.enabled) continue;
      const meta = packMetas[p.id];
      const plugin = meta?.plugin || {};
      entries.push({
        id: p.id,
        name: meta?.name || p.id,
        namespace: plugin.namespace || toNamespace(p.id),
        description: meta?.description || `Mounted .pxpack plugin (${p.id})`,
        exports: Array.isArray(plugin.exports) ? plugin.exports : [],
      });
    }
    for (const lib of localLibs) {
      entries.push({
        id: lib.path,
        name: lib.path,
        namespace: lib.namespace,
        description: `Project library (${lib.path})`,
        exports: [],
      });
    }
    setDynamicPackApi(entries);
  }, [declaredPacks, packMetas, localLibs]);

  const activePack = useMemo(() => {
    if (!declaredPacks.length) return null;
    return declaredPacks.find(p => p.id === selectedId) || declaredPacks[0];
  }, [declaredPacks, selectedId]);

  const activeMeta = activePack ? packMetas[activePack.id] || null : null;
  const activePlugin = activeMeta?.plugin || null;
  const resolvedParams = useMemo(() => {
    if (!activePack) return {};
    return resolvePackParams(activePlugin?.params || {}, activePack.params || {});
  }, [activePack, activePlugin]);

  const updatePacksInManifest = useCallback(
    async nextPacks => {
      if (typeof onSaveManifest !== 'function') return;
      const nextManifest = {
        ...(manifest || {
          title: 'Untitled Game',
          version: '1.0.0',
          initialZones: ['main'],
          maps: ['main'],
          modes: ['explore'],
        }),
        packs: nextPacks,
      };
      await onSaveManifest(nextManifest);
    },
    [manifest, onSaveManifest]
  );

  const handleTogglePack = useCallback(
    async packId => {
      const next = declaredPacks.map(p => (p.id === packId ? { ...p, enabled: !p.enabled } : p));
      await updatePacksInManifest(next);
      toast.success(`Updated plugin "${packId}"`);
    },
    [declaredPacks, updatePacksInManifest, toast]
  );

  const handleParamChange = useCallback(
    async (packId, paramKey, value) => {
      const next = declaredPacks.map(p =>
        p.id === packId ? { ...p, params: { ...(p.params || {}), [paramKey]: value } } : p
      );
      await updatePacksInManifest(next);
    },
    [declaredPacks, updatePacksInManifest]
  );

  const handleResetParams = useCallback(
    async packId => {
      const next = declaredPacks.map(p => (p.id === packId ? { ...p, params: {} } : p));
      await updatePacksInManifest(next);
      toast.success(`Reset parameters for "${packId}"`);
    },
    [declaredPacks, updatePacksInManifest, toast]
  );

  const handleCreateLocalLibrary = useCallback(async () => {
    const ns = toNamespace(newLibName || 'helpers');
    const targetPath = `scripts/lib/${ns}.pxs`;
    const scaffold = [
      `-- Reusable PixoScript Library: pixos.lib.${ns}`,
      `-- Auto-mounted at boot; call pixos.lib.${ns}.example() from any mode or trigger.`,
      'local M = {}',
      '',
      'function M.example(targetId)',
      `  pixos.log("[${ns}] called for", targetId or "avatar")`,
      '  return true',
      'end',
      '',
      'return M',
      '',
    ].join('\n');
    if (typeof onWriteFile === 'function') {
      await onWriteFile(targetPath, scaffold);
      setNewLibName('');
      toast.success(`Created library pixos.lib.${ns}`);
      onOpenAsset?.(targetPath, { openRaw: true });
    }
  }, [newLibName, onWriteFile, onOpenAsset, toast]);

  const copySnippet = useCallback(
    text => {
      navigator.clipboard?.writeText?.(text).catch(() => {});
      toast.success(`Copied: ${text}`);
    },
    [toast]
  );

  return (
    <div className="pack-plugins">
      <header className="pack-plugins__header">
        <div>
          <h2>Packs &amp; Script Libraries</h2>
          <p>
            Mount reusable <code>.pxpack</code> plugins &amp; <code>scripts/lib/*.pxs</code> modules
            onto <code>pixos.lib.*</code> with zero file duplication.
          </p>
        </div>
        <div className="pack-plugins__header-actions">
          <input
            type="text"
            className="ps-input pack-plugins__lib-input"
            placeholder="New library name (e.g. combat_math)"
            value={newLibName}
            onChange={e => setNewLibName(e.target.value)}
          />
          <Button variant="primary" size="sm" onClick={handleCreateLocalLibrary}>
            + New Library
          </Button>
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          )}
        </div>
      </header>

      <div className="pack-plugins__body">
        <aside className="pack-plugins__sidebar">
          <section className="pack-plugins__section">
            <h3>Mounted .pxpack Plugins ({declaredPacks.length})</h3>
            {declaredPacks.length === 0 ? (
              <p className="pack-plugins__empty">
                No packs declared in <code>manifest.packs</code> yet. Import a <code>.pxpack</code>{' '}
                plugin or add one to <code>packs/</code>.
              </p>
            ) : (
              <ul className="pack-plugins__list">
                {declaredPacks.map(pack => {
                  const meta = packMetas[pack.id];
                  const ns = meta?.plugin?.namespace || toNamespace(pack.id);
                  const isSel = activePack?.id === pack.id;
                  return (
                    <li
                      key={pack.id}
                      className={`pack-plugins__item${isSel ? ' is-selected' : ''}`}
                      onClick={() => setSelectedId(pack.id)}
                    >
                      <div className="pack-plugins__item-top">
                        <strong>{meta?.name || pack.id}</strong>
                        <Badge color={pack.enabled ? 'green' : 'gray'}>
                          {pack.enabled ? 'Active' : 'Disabled'}
                        </Badge>
                      </div>
                      <div className="pack-plugins__item-meta">
                        <code>pixos.lib.{ns}</code>
                        <span>v{meta?.version || pack.version}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="pack-plugins__section">
            <h3>Project Libraries ({localLibs.length})</h3>
            {localLibs.length === 0 ? (
              <p className="pack-plugins__empty">
                Create a reusable module in <code>scripts/lib/</code> to auto-mount it as{' '}
                <code>pixos.lib.&lt;name&gt;</code>.
              </p>
            ) : (
              <ul className="pack-plugins__list">
                {localLibs.map(lib => (
                  <li
                    key={lib.path}
                    className="pack-plugins__item"
                    onClick={() => onOpenAsset?.(lib.path, { openRaw: true })}
                  >
                    <div className="pack-plugins__item-top">
                      <code>pixos.lib.{lib.namespace}</code>
                      <Badge color="blue">Local</Badge>
                    </div>
                    <div className="pack-plugins__item-meta">
                      <span>{lib.path}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>

        <main className="pack-plugins__detail">
          {!activePack ? (
            <div className="pack-plugins__placeholder">
              <h3>Reusable Systems Without Copy-Paste</h3>
              <p>
                Select a mounted <code>.pxpack</code> plugin on the left to tune its parameters,
                inspect its <code>pixos.lib.*</code> functions, hooks, and parameterized VFX—or
                create a new local library in <code>scripts/lib/</code>.
              </p>
            </div>
          ) : (
            <>
              <div className="pack-plugins__detail-head">
                <div>
                  <h3>{activeMeta?.name || activePack.id}</h3>
                  <p>{activeMeta?.description || 'Mounted PixoPack plugin.'}</p>
                </div>
                <div className="pack-plugins__detail-actions">
                  <Button
                    variant={activePack.enabled ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() => handleTogglePack(activePack.id)}
                  >
                    {activePack.enabled ? 'Disable Plugin' : 'Enable Plugin'}
                  </Button>
                </div>
              </div>

              {activePlugin?.params && Object.keys(activePlugin.params).length > 0 && (
                <section className="pack-plugins__card">
                  <div className="pack-plugins__card-head">
                    <h4>Plugin Parameters</h4>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => handleResetParams(activePack.id)}
                    >
                      Reset Defaults
                    </Button>
                  </div>
                  <div className="pack-plugins__params">
                    {Object.entries(activePlugin.params).map(([key, def]) => {
                      const val = resolvedParams[key];
                      const label = def?.label || key;
                      return (
                        <label key={key} className="pack-plugins__param-row">
                          <span>
                            <strong>{label}</strong>
                            <small>{key}</small>
                          </span>
                          {def?.type === 'boolean' ? (
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={e =>
                                handleParamChange(activePack.id, key, e.target.checked)
                              }
                            />
                          ) : def?.type === 'enum' && Array.isArray(def.values) ? (
                            <select
                              className="ps-input"
                              value={String(val ?? '')}
                              onChange={e => handleParamChange(activePack.id, key, e.target.value)}
                            >
                              {def.values.map(opt => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : def?.type === 'number' ? (
                            <input
                              type="number"
                              className="ps-input"
                              value={Number(val ?? 0)}
                              min={def.min}
                              max={def.max}
                              onChange={e =>
                                handleParamChange(activePack.id, key, Number(e.target.value))
                              }
                            />
                          ) : def?.type === 'color' ? (
                            <input
                              type="color"
                              value={String(val || '#4ecdc4')}
                              onChange={e => handleParamChange(activePack.id, key, e.target.value)}
                            />
                          ) : (
                            <input
                              type="text"
                              className="ps-input"
                              value={String(val ?? '')}
                              onChange={e => handleParamChange(activePack.id, key, e.target.value)}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </section>
              )}

              {Array.isArray(activePlugin?.exports) && activePlugin.exports.length > 0 && (
                <section className="pack-plugins__card">
                  <h4>Exported Library Functions</h4>
                  <div className="pack-plugins__exports">
                    {activePlugin.exports.map(exp => {
                      const ns = activePlugin.namespace || toNamespace(activePack.id);
                      const sig = `pixos.lib.${ns}.${exp.name}(${(exp.params || []).join(', ')})`;
                      return (
                        <div key={exp.name} className="pack-plugins__export-row">
                          <div>
                            <code>{sig}</code>
                            {exp.doc && <p>{exp.doc}</p>}
                          </div>
                          <Button variant="ghost" size="xs" onClick={() => copySnippet(sig)}>
                            Copy
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {Array.isArray(activePlugin?.hooks) && activePlugin.hooks.length > 0 && (
                <section className="pack-plugins__card">
                  <h4>Hooks</h4>
                  <div className="pack-plugins__chips">
                    {activePlugin.hooks.map(hook => (
                      <button
                        key={hook}
                        type="button"
                        className="pack-plugins__chip"
                        onClick={() => copySnippet(`pixos.hooks.on("${hook}", function(ctx) end)`)}
                        title="Click to copy hook subscription snippet"
                      >
                        {hook}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
