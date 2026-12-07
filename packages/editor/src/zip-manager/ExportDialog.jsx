/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – ExportDialog
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Offers format choice (.pxz / .zip), pre-export package health
 * summary, deterministic exportPath, and progress feedback.
 */

import React, { useState, useCallback, useEffect } from 'react';
import JSZip from 'jszip';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Modal, Button, Input, Radio, RadioGroup, Progress } from '../ui';
import { useToast } from '../shared/components/Toast.jsx';
import { DETERMINISTIC_DATE } from '../core/project/repository.js';
import './ExportDialog.css';

const FORMATS = [
  {
    value: 'pxz',
    label: '.pxz — PixoSpritz package',
    description: 'Native package format. Use for sharing and publishing.',
  },
  {
    value: 'zip',
    label: '.zip — Plain archive',
    description: 'Standard zip. Use for external tools.',
  },
];

export function ExportDialog({
  open,
  onClose,
  zip,
  repository,
  defaultFileName = 'pixospritz-package',
  errorCount = 0,
  warningCount = 0,
  dirtyCount = 0,
  onPublishSvrn,
}) {
  const toast = useToast();
  const [format, setFormat] = useState('pxz');
  const [fileName, setFileName] = useState(defaultFileName);
  useEffect(() => {
    setFileName(defaultFileName);
  }, [defaultFileName]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  const doExport = useCallback(async () => {
    const name = (fileName.trim() || defaultFileName).replace(/\.(pxz|zip)$/i, '');
    const ext = format === 'pxz' ? 'pxz' : 'zip';
    setBusy(true);
    setProgress({ percent: 10, label: 'Preparing package…' });
    try {
      let blob;
      const repoInfo = repository?.getInfo ? await repository.getInfo().catch(() => null) : null;
      if (repoInfo?.deterministic && typeof repository?.exportProject === 'function') {
        setProgress({ percent: 30, label: 'Building deterministic package…' });
        const { bytes } = await repository.exportProject();
        setProgress({ percent: 80, label: 'Finalizing…' });
        blob = new Blob([bytes], { type: 'application/zip' });
      } else if (zip && typeof zip.generateAsync === 'function') {
        setProgress({ percent: 30, label: 'Compressing…' });
        blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }, metadata => {
          setProgress({
            percent: 30 + Math.round(metadata.percent * 0.5),
            label: `Compressing… ${Math.round(metadata.percent)}%`,
          });
        });
      } else if (zip && typeof zip.exportUint8Array === 'function') {
        setProgress({ percent: 25, label: 'Reading package entries…' });
        const rawBytes = await zip.exportUint8Array();
        const loaded = await JSZip.loadAsync(rawBytes);
        const fresh = new JSZip();
        const paths = Object.keys(loaded.files)
          .filter(p => !loaded.files[p].dir)
          .sort();
        for (const p of paths) {
          const entryBytes = await loaded.files[p].async('uint8array');
          fresh.file(p, entryBytes, {
            date: DETERMINISTIC_DATE,
            compression: 'DEFLATE',
            createFolders: false,
          });
        }
        setProgress({ percent: 60, label: 'Compressing package…' });
        blob = await fresh.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      } else if (zip && typeof zip.exportBlob === 'function') {
        setProgress({ percent: 45, label: 'Compressing package…' });
        blob = await zip.exportBlob();
      } else if (
        repository &&
        typeof repository.list === 'function' &&
        typeof repository.read === 'function'
      ) {
        setProgress({ percent: 30, label: 'Packing repository files…' });
        const paths = (await repository.list()).sort();
        const fresh = new JSZip();
        for (const p of paths) {
          const bytes = await repository.read(p, { as: 'bytes' });
          fresh.file(p, bytes, {
            date: DETERMINISTIC_DATE,
            compression: 'DEFLATE',
            createFolders: false,
          });
        }
        blob = await fresh.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      } else {
        throw new Error('No package loaded to export.');
      }
      setProgress({ percent: 95, label: 'Downloading…' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${name}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast.success(`Exported ${name}.${ext}`, { title: 'Export complete' });
      onClose();
    } catch (err) {
      toast.error(`Export failed: ${err.message || err}`, { title: 'Export failed' });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, [fileName, defaultFileName, format, repository, zip, toast, onClose]);

  return (
    <Modal open={open} onClose={busy ? undefined : onClose} size="sm">
      <Modal.Header onClose={busy ? undefined : onClose}>
        <Modal.Title>Export package</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="export-dialog">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: 'var(--radius-md)',
              border: `1px solid ${
                errorCount > 0 ? 'rgba(239, 68, 68, 0.35)' : 'rgba(34, 197, 94, 0.3)'
              }`,
              background:
                errorCount > 0 ? 'var(--color-error-quiet)' : 'var(--color-success-quiet)',
              fontSize: '12px',
              color: errorCount > 0 ? '#fca5a5' : '#86efac',
            }}
          >
            {errorCount > 0 ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
            <span>
              {errorCount > 0
                ? `${errorCount} validation error(s) and ${warningCount} warning(s) found.`
                : warningCount > 0
                  ? `Ready to export (${warningCount} warning${warningCount === 1 ? '' : 's'}).`
                  : 'Package validation passed — ready to export.'}
              {dirtyCount > 0 ? ` (${dirtyCount} unsaved tab edits)` : ''}
            </span>
          </div>

          <div className="export-dialog__field">
            <label className="export-dialog__label" htmlFor="export-filename">
              File name
            </label>
            <Input
              id="export-filename"
              value={fileName}
              onChange={setFileName}
              disabled={busy}
              placeholder={defaultFileName}
            />
          </div>
          <div className="export-dialog__field">
            <span className="export-dialog__label">Format</span>
            <RadioGroup value={format} onChange={setFormat}>
              {FORMATS.map(f => (
                <Radio key={f.value} value={f.value} disabled={busy}>
                  <span className="export-dialog__format-label">{f.label}</span>
                  <span className="export-dialog__format-desc">{f.description}</span>
                </Radio>
              ))}
            </RadioGroup>
          </div>
          {progress && (
            <div className="export-dialog__progress">
              <Progress percent={progress.percent} />
              <span className="export-dialog__progress-label">{progress.label}</span>
            </div>
          )}
          {!repository && (
            <p className="export-dialog__note">
              Note: exporting from the raw archive. Deterministic export is available when the
              project repository is connected.
            </p>
          )}
        </div>
      </Modal.Body>
      <Modal.Footer>
        <div className="export-dialog__footer">
          {onPublishSvrn && (
            <Button
              appearance="subtle"
              onClick={() => {
                onClose();
                onPublishSvrn();
              }}
              disabled={busy}
              style={{ marginRight: 'auto' }}
            >
              Export SVRN Bundle…
            </Button>
          )}
          <Button appearance="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button appearance="primary" onClick={doExport} disabled={busy} loading={busy}>
            {busy ? 'Exporting…' : 'Export'}
          </Button>
        </div>
      </Modal.Footer>
    </Modal>
  );
}

export default ExportDialog;
