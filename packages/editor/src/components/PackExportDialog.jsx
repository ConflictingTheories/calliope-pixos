/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – PackExportDialog
 * ---------------------------------------------------------------
 * Export reusable Studio assets as a schema-valid `.pxpack` archive (ED-01).
 */

import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Package, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { PACK_CATEGORIES } from '../core/packs/packManifest.js';
import {
  buildPixoPack,
  categorizeProjectPaths,
  slugifyPackId,
} from '../core/packs/packExporter.js';

/**
 * Renders the PackExportDialog component.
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
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button
            variant="primary"
            onClick={handleExport}
            disabled={busy || selectedPaths.size === 0 || !name.trim()}
          >
            <Package size={14} style={{ marginRight: 6 }} />
            {busy ? 'Building .pxpack…' : `Export .pxpack (${selectedPaths.size})`}
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 8 }}>
          <Field label="Pack Name" htmlFor="pxpack-name" style={{ marginBottom: 0 }}>
            <Input
              id="pxpack-name"
              value={name}
              onChange={e => setName(e.target.value)}
              disabled={busy}
              placeholder="Verdant Terrace Tiles"
            />
          </Field>
          <Field label="Version" htmlFor="pxpack-version" style={{ marginBottom: 0 }}>
            <Input
              id="pxpack-version"
              value={version}
              onChange={e => setVersion(e.target.value)}
              disabled={busy}
              placeholder="1.0.0"
            />
          </Field>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label="Author" htmlFor="pxpack-author" style={{ marginBottom: 0 }}>
            <Input
              id="pxpack-author"
              value={author}
              onChange={e => setAuthor(e.target.value)}
              disabled={busy}
              placeholder="Your Studio"
            />
          </Field>
          <Field label="License" htmlFor="pxpack-license" style={{ marginBottom: 0 }}>
            <Input
              id="pxpack-license"
              value={license}
              onChange={e => setLicense(e.target.value)}
              disabled={busy}
              placeholder="CC-BY-4.0"
            />
          </Field>
        </div>

        <Field label="Description" htmlFor="pxpack-desc" style={{ marginBottom: 0 }}>
          <Input
            id="pxpack-desc"
            value={description}
            onChange={e => setDescription(e.target.value)}
            disabled={busy}
            placeholder="Reusable tilesets, sprites, or VFX for PixoSpritz Studio"
          />
        </Field>

        <div
          style={{
            maxHeight: 220,
            overflowY: 'auto',
            border: '1px solid var(--color-border, #2a3140)',
            borderRadius: 6,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {categories.length === 0 ? (
            <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              No packable assets found in the current project.
            </span>
          ) : (
            categories.map(({ category, label, entries }) => (
              <div key={category}>
                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>{label}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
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
          <div
            style={{ color: 'var(--color-error, #ff7b72)', fontSize: 12, display: 'flex', gap: 6 }}
          >
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}
        {result && (
          <div
            style={{
              color: 'var(--color-success, #3fb950)',
              fontSize: 12,
              display: 'flex',
              gap: 6,
            }}
          >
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
