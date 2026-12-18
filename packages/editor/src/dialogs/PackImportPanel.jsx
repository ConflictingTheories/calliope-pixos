import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Package, FolderOpen, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { loadPack } from '../core/packs/packLoader.js';
import {
  PACK_CATEGORIES,
  planPackImport,
  rewriteRenamedJsonContent,
  summarizePack,
  selectPackEntries,
} from '../core/packs/packManifest.js';

const IMAGE_RE = /\.(png|jpe?g|webp|gif)$/i;

/**
 * Asset Pack browser: load a folder or `.pxpack`, preview its contents, pick what to import,
 * choose how to resolve file conflicts, then write files and patch the project manifest.
 * @param {{
 *   hasProject?: boolean,
 *   existingPaths?: string[],
 *   initialPack?: { manifest: Record<string, any>, files: Map<string, Blob|Uint8Array> } | null,
 *   onWriteFiles: (files: Record<string, Blob|Uint8Array|string>) => Promise<void>,
 *   onManifestPatch: (patchFn: (prev: Record<string, any>) => Record<string, any>) => Promise<void>
 * }} props - Component props.
 * @returns {JSX.Element}
 */
export default function PackImportPanel({
  hasProject = true,
  existingPaths = [],
  initialPack = null,
  onWriteFiles,
  onManifestPatch,
}) {
  const [pack, setPack] = useState(initialPack);
  const [selected, setSelected] = useState({});
  const [conflict, setConflict] = useState('rename');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [previews, setPreviews] = useState({});

  useEffect(() => {
    if (!initialPack) return;
    setPack(initialPack);
    setError(null);
    setResult(null);
    const all = {};
    for (const { category, entry } of selectPackEntries(initialPack.manifest)) {
      (all[category] ||= []).push(entry[PACK_CATEGORIES[category].idFrom]);
    }
    setSelected(all);
  }, [initialPack]);

  // Build and revoke object URLs for image previews.
  useEffect(() => {
    if (!pack) return undefined;
    const urls = {};
    for (const [path, data] of pack.files) {
      if (IMAGE_RE.test(path)) {
        const blob = data instanceof Blob ? data : new Blob([data]);
        urls[path] = URL.createObjectURL(blob);
      }
    }
    setPreviews(urls);
    return () => Object.values(urls).forEach(u => URL.revokeObjectURL(u));
  }, [pack]);

  const handleChoose = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const loaded = await loadPack(files);
      if (!loaded.validation.valid) {
        throw new Error(`Invalid pack: ${loaded.validation.errors.join('; ')}`);
      }
      setPack(loaded);
      const all = {};
      for (const { category, entry } of selectPackEntries(loaded.manifest)) {
        (all[category] ||= []).push(entry[PACK_CATEGORIES[category].idFrom]);
      }
      setSelected(all);
    } catch (err) {
      setPack(null);
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const plan = useMemo(
    () =>
      pack
        ? planPackImport(pack.manifest, pack.files.keys(), existingPaths, {
            selection: selected,
            conflict,
          })
        : null,
    [pack, selected, conflict, existingPaths]
  );

  const toggle = (category, id) =>
    setSelected(prev => {
      const set = new Set(prev[category] || []);
      set.has(id) ? set.delete(id) : set.add(id);
      return { ...prev, [category]: [...set] };
    });

  const handleImport = async () => {
    if (!hasProject) {
      setError('Open or create a project first before importing a PixoPack.');
      return;
    }
    const activePlan = plan;
    if (!activePlan || !activePlan.writes.length) return;
    setBusy(true);
    setError(null);
    try {
      const filesToWrite = {};
      for (const { from, to } of activePlan.writes) {
        const raw = pack.files.get(from);
        filesToWrite[to] = await rewriteRenamedJsonContent(to, raw, activePlan.pathMap);
      }
      await onWriteFiles?.(filesToWrite);
      await onManifestPatch?.(activePlan.manifestPatch);
      setResult(
        `Imported ${activePlan.writes.length} file(s) from "${pack.manifest.name}"` +
          (activePlan.skipped.length ? `, skipped ${activePlan.skipped.length} existing` : '') +
          '.'
      );
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const entriesByCategory = pack
    ? Object.keys(PACK_CATEGORIES)
        .map(category => ({
          category,
          entries: pack.manifest.contents?.[category] || [],
        }))
        .filter(row => row.entries.length)
    : [];

  return (
    <div className="ps-flex-col-md">
      <div className="ps-row-gap-md">
        {[
          { key: 'archive', label: 'Choose .pxpack / .zip', icon: Package, dir: false },
          { key: 'folder', label: 'Choose pack folder', icon: FolderOpen, dir: true },
        ].map(({ key, label, icon: Icon, dir }) => (
          <label
            key={key}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '18px 16px',
              borderRadius: 8,
              border: '2px dashed var(--color-border-strong, #334155)',
              cursor: busy ? 'wait' : 'pointer',
            }}
          >
            <Icon size={18} />
            <span style={{ fontSize: 13, fontWeight: 600 }}>{busy ? 'Working…' : label}</span>
            <input
              type="file"
              hidden
              disabled={busy}
              multiple={dir}
              accept={dir ? undefined : '.pxpack,.zip'}
              {...(dir ? { webkitdirectory: '' } : {})}
              onChange={handleChoose}
            />
          </label>
        ))}
      </div>

      {pack && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="ps-row">
            <Package size={16} />
            <strong>{pack.manifest.name}</strong>
            <span className="ps-text-xs-muted">
              v{pack.manifest.version}
              {pack.manifest.author ? ` · ${pack.manifest.author}` : ''}
              {pack.manifest.license ? ` · ${pack.manifest.license}` : ''}
            </span>
          </div>
          {pack.manifest.description && (
            <p style={{ fontSize: 12, margin: 0, opacity: 0.8 }}>{pack.manifest.description}</p>
          )}
          <div className="ps-text-xs-muted">
            {summarizePack(pack.manifest)
              .map(r => `${r.count} ${r.label.toLowerCase()}`)
              .join(' · ')}
          </div>

          {entriesByCategory.map(({ category, entries }) => (
            <div key={category}>
              <div style={{ fontSize: 11, fontWeight: 700, margin: '6px 0' }}>
                {PACK_CATEGORIES[category].label}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {entries.map(entry => {
                  const id = entry[PACK_CATEGORIES[category].idFrom];
                  const thumb = [entry.preview, ...entry.files].find(f => f && previews[f]);
                  const on = (selected[category] || []).includes(id);
                  return (
                    <label
                      key={id}
                      style={{
                        width: 112,
                        padding: 6,
                        borderRadius: 6,
                        cursor: 'pointer',
                        border: `1px solid ${on ? 'var(--color-accent, #3b82f6)' : 'var(--color-border, #2a3140)'}`,
                        opacity: on ? 1 : 0.55,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div
                        style={{
                          height: 64,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'var(--color-bg-base, #0e1118)',
                        }}
                      >
                        {thumb ? (
                          <img
                            src={previews[thumb]}
                            alt={entry.name || id}
                            style={{
                              maxWidth: '100%',
                              maxHeight: '100%',
                              imageRendering: 'pixelated',
                            }}
                          />
                        ) : (
                          <Package size={20} opacity={0.4} />
                        )}
                      </div>
                      <span className="ps-text-xs">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(category, id)}
                          style={{ marginRight: 4 }}
                        />
                        {entry.name || id}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span>If a file already exists:</span>
            <select value={conflict} onChange={e => setConflict(e.target.value)}>
              <option value="rename">Keep both (rename)</option>
              <option value="skip">Skip existing</option>
              <option value="overwrite">Overwrite</option>
            </select>
          </div>

          {plan && (
            <div style={{ fontSize: 11, opacity: 0.75 }}>
              {plan.writes.length} file(s) will be written
              {plan.conflicts.length ? `, ${plan.conflicts.length} conflict(s)` : ''}
              {plan.missing.length
                ? `, ${plan.missing.length} listed file(s) missing from pack`
                : ''}
              .
            </div>
          )}

          {!hasProject && (
            <div
              style={{
                color: 'var(--color-warning-text, #fbbf24)',
                fontSize: 12,
                display: 'flex',
                gap: 6,
                alignItems: 'center',
              }}
            >
              <AlertTriangle size={14} />
              <span>Open or create a project first to import these assets into a package.</span>
            </div>
          )}

          <Button
            variant="primary"
            disabled={busy || !hasProject || !plan?.writes.length}
            onClick={handleImport}
          >
            {busy ? 'Importing…' : 'Import selected'}
          </Button>
        </div>
      )}

      {error && (
        <div
          style={{ color: 'var(--color-error, #ff7b72)', fontSize: 12, display: 'flex', gap: 6 }}
        >
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}
      {result && (
        <div
          style={{ color: 'var(--color-success, #3fb950)', fontSize: 12, display: 'flex', gap: 6 }}
        >
          <CheckCircle2 size={14} />
          <span>{result}</span>
        </div>
      )}
    </div>
  );
}

PackImportPanel.propTypes = {
  hasProject: PropTypes.bool,
  existingPaths: PropTypes.arrayOf(PropTypes.string),
  initialPack: PropTypes.object,
  onWriteFiles: PropTypes.func,
  onManifestPatch: PropTypes.func,
};
