/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – ExportDialog
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Offers format choice (.pxz / .zip), pre-export package health
 * summary, deterministic exportPath, and progress feedback.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import JSZip from 'jszip';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button, Field, Input, Modal, ProgressBar } from '@pixospritz/ui';
import { Radio, RadioGroup } from '../ui';
import { useToast } from '../shared/components/Toast.jsx';
import { DETERMINISTIC_DATE } from '../core/project/repository.js';
import { runPreflightValidation } from '../core/validation/preflightValidator.js';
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
  {
    value: 'itch-web',
    label: 'itch.io HTML5 Launcher Pack (.zip)',
    description:
      'Includes game.pxz, index.html launcher & upload guide (copy console build alongside).',
  },
  {
    value: 'steam-desktop',
    label: 'Desktop / Steam Config Pack (.zip)',
    description:
      'Includes assets/game.pxz, release-config.json, test steam_appid.txt (480) & build guide.',
  },
];

export function ExportDialog({
  open,
  onClose,
  zip,
  repository,
  defaultFileName = 'pixospritz-package',
  validationReport = null,
  onRevalidate = null,
  errorCount = 0,
  warningCount = 0,
  dirtyCount = 0,
  onExportPack,
  onNavigateFile,
}) {
  const toast = useToast();
  const [format, setFormat] = useState('pxz');
  const [fileName, setFileName] = useState(defaultFileName);
  const [standalonePreflight, setStandalonePreflight] = useState(null);
  const [acknowledgeErrors, setAcknowledgeErrors] = useState(false);
  const onRevalidateRef = useRef(onRevalidate);
  onRevalidateRef.current = onRevalidate;
  const hasExternalReportRef = useRef(Boolean(validationReport));
  hasExternalReportRef.current = Boolean(validationReport);

  useEffect(() => {
    setFileName(defaultFileName);
  }, [defaultFileName]);
  useEffect(() => {
    setAcknowledgeErrors(false);
    if (!open || !zip) {
      setStandalonePreflight(null);
      return undefined;
    }
    // Prefer the shell's unified validator so Problems dock and Export gate never disagree (ED-05).
    if (typeof onRevalidateRef.current === 'function') {
      void onRevalidateRef.current();
      return undefined;
    }
    if (hasExternalReportRef.current) {
      return undefined;
    }
    let cancelled = false;
    runPreflightValidation(zip)
      .then(res => {
        if (!cancelled) setStandalonePreflight(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, zip]);
  const activeReport = validationReport || standalonePreflight;
  const activeIssues = activeReport?.issues || [];
  const effectiveErrors = activeReport
    ? typeof activeReport.errorCount === 'number'
      ? activeReport.errorCount
      : Array.isArray(activeReport.errors)
        ? activeReport.errors.length
        : activeReport.errors
    : errorCount;
  const effectiveWarnings = activeReport
    ? typeof activeReport.warningCount === 'number'
      ? activeReport.warningCount
      : Array.isArray(activeReport.warnings)
        ? activeReport.warnings.length
        : activeReport.warnings
    : warningCount;
  const exportBlocked = effectiveErrors > 0 && !acknowledgeErrors;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);

  const doExport = useCallback(async () => {
    const name = (fileName.trim() || defaultFileName).replace(/\.(pxz|zip)$/i, '');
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
      const rawArchiveBlob = blob;
      if (format === 'itch-web' || format === 'steam-desktop') {
        setProgress({ percent: 85, label: `Packaging ${format} release bundle…` });
        const pxzBytes = new Uint8Array(await rawArchiveBlob.arrayBuffer());
        const bundle = new JSZip();
        const manifestEntry = await JSZip.loadAsync(pxzBytes).then(z =>
          z.file('manifest.json')?.async('string')
        );
        let meta = {
          title: name,
          version: '1.0.0',
          settings: { resolution: [960, 640], fullscreen: false },
        };
        try {
          if (manifestEntry) meta = { ...meta, ...JSON.parse(manifestEntry) };
        } catch {
          /* ignore */
        }
        const safeTitle = String(meta.title || name).replace(
          /[<>&"]/g,
          c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]
        );
        const res = Array.isArray(meta.settings?.resolution)
          ? meta.settings.resolution
          : [960, 640];

        if (format === 'itch-web') {
          bundle.file('game.pxz', pxzBytes, { date: DETERMINISTIC_DATE, compression: 'DEFLATE' });
          bundle.file(
            'index.html',
            `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #090b10; color: #e2e8f0; font-family: system-ui, sans-serif; display: grid; place-items: center; }
    iframe { width: 100%; height: 100%; border: 0; }
    .notice { max-width: 560px; padding: 24px; border: 1px solid #334155; border-radius: 12px; background: #0f172a; text-align: center; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 4px; }
  </style>
</head>
<body>
  <div id="mount" class="notice">
    <h1>${safeTitle}</h1>
    <p>Copy your built <code>packages/console/build</code> runtime files alongside <code>game.pxz</code> (or serve with <code>?manifest=game.pxz</code>) before uploading to itch.io.</p>
    <p><a href="./game.pxz" download="${name}.pxz" style="color:#38bdf8">Download ${name}.pxz</a></p>
  </div>
</body>
</html>
`,
            { date: DETERMINISTIC_DATE }
          );
          bundle.file(
            'README-ITCH.txt',
            `itch.io HTML5 Upload Guide (${meta.title || name} v${meta.version || '1.0.0'})\n\n1. Copy the contents of packages/console/build into this folder.\n2. Open index.html or boot console with ?manifest=game.pxz.\n3. Recommended itch.io viewport: ${res[0]}x${res[1]}.\n4. Upload via butler: butler push . <user>/<game>:html5\n`,
            { date: DETERMINISTIC_DATE }
          );
        } else {
          bundle.file('assets/game.pxz', pxzBytes, {
            date: DETERMINISTIC_DATE,
            compression: 'DEFLATE',
          });
          bundle.file('steam_appid.txt', '480\n', { date: DETERMINISTIC_DATE });
          bundle.file(
            'release-config.json',
            JSON.stringify(
              {
                appId: `com.pixospritz.${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                productName: meta.title || name,
                version: meta.version || '1.0.0',
                window: {
                  width: res[0] || 960,
                  height: res[1] || 640,
                  fullscreen: Boolean(meta.settings?.fullscreen),
                },
                bundledGame: 'assets/game.pxz',
                targets: {
                  win: ['zip', 'nsis'],
                  mac: ['zip', 'dmg'],
                  linux: ['tar.gz', 'AppImage'],
                },
              },
              null,
              2
            ),
            { date: DETERMINISTIC_DATE }
          );
          bundle.file(
            'BUILD-DESKTOP.md',
            `# Steam / Desktop Packaging Guide\n\n1. Copy \`assets/game.pxz\` into \`packages/player-desktop/assets/game.pxz\`.\n2. Replace \`steam_appid.txt\` (480 is Spacewar test ID) with your Steam App ID.\n3. Build console & desktop targets:\n   \`npm run build:console && npm run dist -w pixospritz-player-desktop\`\n4. Upload the generated portable \`.zip\` / \`.tar.gz\` build to SteamPipe or itch.io.\n`,
            { date: DETERMINISTIC_DATE }
          );
        }
        blob = await bundle.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      }

      setProgress({ percent: 95, label: 'Downloading…' });
      const downloadExt = format === 'pxz' ? 'pxz' : 'zip';
      const downloadSuffix =
        format === 'itch-web' ? '-itch-web' : format === 'steam-desktop' ? '-steam-desktop' : '';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${name}${downloadSuffix}.${downloadExt}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      const sizeLabel =
        blob.size >= 1024 * 1024
          ? `${(blob.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(blob.size / 1024))} KB`;
      toast.success(
        `${name}${downloadSuffix}.${downloadExt} (${sizeLabel}) is ready. Play it in the console, or copy it to a handheld.`,
        { title: 'Your cartridge is ready' }
      );
      window.dispatchEvent(
        new CustomEvent('px:release-exported', {
          detail: { file: `${name}${downloadSuffix}.${downloadExt}`, bytes: blob.size },
        })
      );
      onClose();
    } catch (err) {
      toast.error(`Export failed: ${err.message || err}`, { title: 'Export failed' });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }, [fileName, defaultFileName, format, repository, zip, toast, onClose]);

  if (!open) return null;

  return (
    <Modal
      title="Export package"
      onClose={busy ? undefined : onClose}
      modalStyle={{ width: 'min(100%, 460px)' }}
      footer={
        <div className="export-dialog__footer">
          {onExportPack && (
            <Button
              variant="secondary"
              onClick={() => {
                onClose();
                onExportPack();
              }}
              disabled={busy}
              style={{ marginRight: 'auto' }}
            >
              Export PixoPack (.pxpack)…
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={doExport}
            disabled={busy || exportBlocked}
            title={exportBlocked ? 'Acknowledge validation errors before exporting' : undefined}
          >
            {busy ? 'Exporting…' : 'Export'}
          </Button>
        </div>
      }
    >
      <div className="export-dialog">
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: '8px 10px',
            borderRadius: 'var(--radius-md)',
            border: `1px solid ${
              effectiveErrors > 0 ? 'rgba(239, 68, 68, 0.35)' : 'rgba(34, 197, 94, 0.3)'
            }`,
            background:
              effectiveErrors > 0 ? 'var(--color-error-quiet)' : 'var(--color-success-quiet)',
            fontSize: '12px',
            color: effectiveErrors > 0 ? '#fca5a5' : '#86efac',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {effectiveErrors > 0 ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
            <span>
              {effectiveErrors > 0
                ? `${effectiveErrors} validation error(s) and ${effectiveWarnings} warning(s) found.`
                : effectiveWarnings > 0
                  ? `Ready to export (${effectiveWarnings} warning${effectiveWarnings === 1 ? '' : 's'}).`
                  : 'Pre-flight validation passed — ready to export.'}
              {dirtyCount > 0 ? ` (${dirtyCount} unsaved tab edits)` : ''}
            </span>
          </div>
          {activeIssues.length > 0 && (
            <ul
              style={{
                margin: 0,
                paddingLeft: 16,
                maxHeight: 110,
                overflowY: 'auto',
                fontSize: 11,
                color: 'var(--text-primary, #e2e8f0)',
              }}
            >
              {activeIssues.slice(0, 8).map((iss, idx) => {
                const targetPath = iss.filePath || iss.path;
                return (
                  <li key={idx} style={{ marginBottom: 2 }}>
                    <strong>[{iss.severity}]</strong> {iss.message}{' '}
                    {onNavigateFile && targetPath && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateFile(targetPath);
                          onClose();
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#38bdf8',
                          cursor: 'pointer',
                          textDecoration: 'underline',
                          padding: 0,
                          fontSize: 11,
                        }}
                      >
                        Jump to fix
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {effectiveErrors > 0 && (
            <label
              htmlFor="export-ack-errors"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 4,
                fontSize: 11,
                cursor: 'pointer',
                color: 'var(--text-primary, #e2e8f0)',
              }}
            >
              <input
                id="export-ack-errors"
                type="checkbox"
                checked={acknowledgeErrors}
                onChange={e => setAcknowledgeErrors(e.target.checked)}
                disabled={busy}
              />
              <span>Export anyway with {effectiveErrors} validation error(s)</span>
            </label>
          )}
        </div>

        <Field label="File name" htmlFor="export-filename" style={{ marginBottom: 0 }}>
          <Input
            id="export-filename"
            value={fileName}
            onChange={e => setFileName(e.target.value)}
            disabled={busy}
            placeholder={defaultFileName}
          />
        </Field>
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
            <ProgressBar progress={progress.percent / 100} />
            <span className="export-dialog__progress-label">{progress.label}</span>
          </div>
        )}
        {!repository && (
          <p className="export-dialog__note">
            Note: exporting from the raw archive. Deterministic export is available when the project
            repository is connected.
          </p>
        )}
        <p className="export-dialog__note" style={{ marginTop: 4 }}>
          You own 100% of your original <code>.pxz</code> worlds, art, and scripts. Free for
          non-commercial &amp; jam releases — see <code>docs/LICENSING_GUIDE.md</code> for
          commercial terms.
        </p>
      </div>
    </Modal>
  );
}

ExportDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  zip: PropTypes.shape({
    generateAsync: PropTypes.func,
    exportUint8Array: PropTypes.func,
    exportBlob: PropTypes.func,
  }),
  repository: PropTypes.shape({
    getInfo: PropTypes.func,
    exportProject: PropTypes.func,
    list: PropTypes.func,
    read: PropTypes.func,
  }),
  defaultFileName: PropTypes.string,
  validationReport: PropTypes.shape({
    valid: PropTypes.bool,
    errorCount: PropTypes.number,
    warningCount: PropTypes.number,
    errors: PropTypes.oneOfType([PropTypes.number, PropTypes.array]),
    warnings: PropTypes.oneOfType([PropTypes.number, PropTypes.array]),
    issues: PropTypes.arrayOf(PropTypes.object),
  }),
  onRevalidate: PropTypes.func,
  errorCount: PropTypes.number,
  warningCount: PropTypes.number,
  dirtyCount: PropTypes.number,
  onExportPack: PropTypes.func,
  onNavigateFile: PropTypes.func,
};

export default ExportDialog;
