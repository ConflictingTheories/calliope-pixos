/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – PackExportDialog
 * ---------------------------------------------------------------
 * Export reusable Studio assets as a schema-valid `.pxpack` archive.
 */

import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Package, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import './PackExportDialog.css';
import { PACK_CATEGORIES } from '../core/packs/packManifest.js';
import {
  buildPixoPack,
  categorizeProjectPaths,
  slugifyPackId,
} from '../core/packs/packExporter.js';

/**
 * @param {{ open: boolean, onClose: Function, availablePaths?: Array<any>, readFileBytes: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function PackExportDialog({
  open,
  onClose,
  availablePaths = [],
  readFileBytes,
  defaultName = 'my-asset-pack',
  defaultAuthor = '',
}) {
  const [name, setName] = useState(defaultName);
  const [version, setVersion] = useState('1.0.0');
  const [author, setAuthor] = useState(defaultAuthor);
  const [license, setLicense] = useState('CC-BY-4.0');
  const [description, setDescription] = useState('');
  const [selectedPaths, setSelectedPaths] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const grouped = useMemo(() => categorizeProjectPaths(availablePaths), [availablePaths]);
  const categories = useMemo(
    () =>
      Object.keys(PACK_CATEGORIES)
        .filter(cat => (grouped[cat] || []).length > 0)
        .map(cat => ({
          category: cat,
          label: PACK_CATEGORIES[cat].label,
          entries: grouped[cat],
        })),
    [grouped]
  );

  useEffect(() => {
    if (!open) return;
    setName(defaultName);
    setAuthor(defaultAuthor);
    setError(null);
    setResult(null);
    const all = new Set();
    for (const entries of Object.values(grouped)) {
      for (const entry of entries) {
        for (const f of entry.files) all.add(f);
      }
    }
    setSelectedPaths(all);
  }, [open, defaultName, defaultAuthor, grouped]);

  if (!open) return null;

  const toggleEntry = files => {
    setSelectedPaths(prev => {
      const next = new Set(prev);
      const allSelected = files.every(f => next.has(f));
      for (const f of files) {
        if (allSelected) next.delete(f);
        else next.add(f);
      }
      return next;
    });
  };

  const handleExport = async () => {
    if (!selectedPaths.size) {
      setError('Select at least one asset to include in the pack.');
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const fileMap = new Map();
      for (const p of [...selectedPaths].sort()) {
        const bytes = await readFileBytes(p);
        if (bytes != null) fileMap.set(p, bytes);
      }
      const { bytes, filename, manifest } = await buildPixoPack({
        meta: {
          id: slugifyPackId(name),
          name,
          version,
          author,
          license,
          description,
        },
        files: fileMap,
      });

      const blob = new Blob([bytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);

      setResult(`Exported ${filename} (${fileMap.size} asset file(s), id "${manifest.id}").`);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Export PixoPack (.pxpack)"
      onClose={busy ? undefined : onClose}
      modalStyle={{ width: 'min(100%, 540px)' }}
      footer={
        <div className="pack-export__footer">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button
            variant="primary"
            onClick={handleExport}
            disabled={busy || selectedPaths.size === 0 || !name.trim()}
          >
            <Package size={14} className="pack-export__btn-icon" />
            {busy ? 'Building .pxpack…' : `Export .pxpack (${selectedPaths.size})`}
          </Button>
        </div>
      }
    >
      <div className="pack-export__form">
        <div className="pack-export__row-name">
          <Field label="Pack Name" htmlFor="pxpack-name" className="pack-export__field-flush">
            <Input
              id="pxpack-name"
              value={name}
              onChange={e => setName(e.target.value)}
              disabled={busy}
              placeholder="Verdant Terrace Tiles"
            />
          </Field>
          <Field label="Version" htmlFor="pxpack-version" className="pack-export__field-flush">
            <Input
              id="pxpack-version"
              value={version}
              onChange={e => setVersion(e.target.value)}
              disabled={busy}
              placeholder="1.0.0"
            />
          </Field>
        </div>

        <div className="pack-export__row-2col">
          <Field label="Author" htmlFor="pxpack-author" className="pack-export__field-flush">
            <Input
              id="pxpack-author"
              value={author}
              onChange={e => setAuthor(e.target.value)}
              disabled={busy}
              placeholder="Your Studio"
            />
          </Field>
          <Field label="License" htmlFor="pxpack-license" className="pack-export__field-flush">
            <Input
              id="pxpack-license"
              value={license}
              onChange={e => setLicense(e.target.value)}
              disabled={busy}
              placeholder="CC-BY-4.0"
            />
          </Field>
        </div>

        <Field label="Description" htmlFor="pxpack-desc" className="pack-export__field-flush">
          <Input
            id="pxpack-desc"
            value={description}
            onChange={e => setDescription(e.target.value)}
            disabled={busy}
            placeholder="Reusable tilesets, sprites, or VFX for PixoSpritz Studio"
          />
        </Field>

        <div className="pack-export__assets-box">
          {categories.length === 0 ? (
            <span className="pack-export__muted">
              No packable assets found in the current project.
            </span>
          ) : (
            categories.map(({ category, label, entries }) => (
              <div key={category}>
                <div className="pack-export__group-title">{label}</div>
                <div className="ps-row-wrap-sm">
                  {entries.map(entry => {
                    const key = entry.id || entry.path;
                    const checked = entry.files.every(f => selectedPaths.has(f));
                    return (
                      <label
                        key={key}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 11,
                          padding: '3px 7px',
                          borderRadius: 4,
                          cursor: 'pointer',
                          border: `1px solid ${checked ? 'var(--color-accent, #3b82f6)' : 'var(--color-border, #2a3140)'}`,
                          opacity: checked ? 1 : 0.6,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEntry(entry.files)}
                          disabled={busy}
                        />
                        <span>{entry.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {error && (
          <div className="pack-export__feedback pack-export__feedback--error">
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}
        {result && (
          <div className="pack-export__feedback pack-export__feedback--success">
            <CheckCircle2 size={14} />
            <span>{result}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

PackExportDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  availablePaths: PropTypes.arrayOf(PropTypes.string),
  readFileBytes: PropTypes.func,
  defaultName: PropTypes.string,
  defaultAuthor: PropTypes.string,
};
