import { useEffect, useMemo, useState } from 'react';
import { Package, FolderOpen, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import './PackImportPanel.css';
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
  onEnsureProject = null,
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
    const activePlan = plan;
    if (!activePlan || !activePlan.writes.length) return;
    if (!hasProject && !onEnsureProject) {
      setError('Open or create a project first before importing a PixoPack.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!hasProject && onEnsureProject) {
        await onEnsureProject();
      }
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
          <label key={key} className={`pack-import__dropzone${busy ? ' is-busy' : ''}`}>
            <Icon size={18} />
            <span className="pack-import__drop-label">{busy ? 'Working…' : label}</span>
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
        <div className="pack-import__stack">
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
            <p className="pack-import__desc">{pack.manifest.description}</p>
          )}
          <div className="ps-text-xs-muted">
            {summarizePack(pack.manifest)
              .map(r => `${r.count} ${r.label.toLowerCase()}`)
              .join(' · ')}
          </div>

          {entriesByCategory.map(({ category, entries }) => (
            <div key={category}>
              <div className="pack-import__section-title">{PACK_CATEGORIES[category].label}</div>
              <div className="pack-import__grid">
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
                        border: `1px solid ${on ? 'var(--color-accent, #3b82f6)' : 'var(--color-border-subtle, #2a3140)'}`,
                        opacity: on ? 1 : 0.55,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div className="pack-import__thumb-box">
                        {thumb ? (
                          <img
                            src={previews[thumb]}
                            alt={entry.name || id}
                            className="pack-import__thumb-img"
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
                          className="pack-import__btn-icon"
                        />
                        {entry.name || id}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="pack-import__row">
            <span>If a file already exists:</span>
            <select value={conflict} onChange={e => setConflict(e.target.value)}>
              <option value="rename">Keep both (rename)</option>
              <option value="skip">Skip existing</option>
              <option value="overwrite">Overwrite</option>
            </select>
          </div>

          {plan && (
            <div className="pack-import__subtext">
              {plan.writes.length} file(s) will be written
              {plan.conflicts.length ? `, ${plan.conflicts.length} conflict(s)` : ''}
              {plan.missing.length
                ? `, ${plan.missing.length} listed file(s) missing from pack`
                : ''}
              .
            </div>
          )}

          {!hasProject && (
            <div className="pack-import__feedback pack-import__feedback--warn">
              <AlertTriangle size={14} />
              <span>
                {onEnsureProject
                  ? 'No project is open yet — clicking below will create a fresh blank project and import these assets.'
                  : 'Open or create a project first to import these assets into a package.'}
              </span>
            </div>
          )}

          <Button
            variant="primary"
            disabled={busy || (!hasProject && !onEnsureProject) || !plan?.writes.length}
            onClick={handleImport}
          >
            {busy
              ? 'Importing…'
              : !hasProject && onEnsureProject
                ? 'Create Blank Project & Import'
                : 'Import selected'}
          </Button>
        </div>
      )}

      {error && (
        <div className="pack-import__feedback pack-import__feedback--error">
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}
      {result && (
        <div className="pack-import__feedback pack-import__feedback--success">
          <CheckCircle2 size={14} />
          <span>{result}</span>
        </div>
      )}
    </div>
  );
}
