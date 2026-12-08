import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirm } from '../shared/hooks/useConfirm.jsx';
import { SelectPicker } from '../ui';
import './ModeEditor.css';

function scriptPath(value, modeName, kind) {
  if (typeof value === 'string' && value.trim().endsWith('.pxs') && !value.includes('\n')) {
    return value.startsWith('modes/') ? value : `modes/${modeName}/${value}`;
  }
  return `modes/${modeName}/${kind}.pxs`;
}

function normalizeMode(mode) {
  if (typeof mode === 'string') {
    return {
      name: mode,
      setupPath: `modes/${mode}/setup.pxs`,
      updatePath: `modes/${mode}/update.pxs`,
    };
  }
  if (!mode) return null;
  return {
    ...mode,
    name: mode.name || '',
    setupPath: mode.setupPath || scriptPath(mode.setup, mode.name, 'setup'),
    updatePath: mode.updatePath || scriptPath(mode.update, mode.name, 'update'),
  };
}

const EMPTY_LIST = [];

export default function ModeEditor({
  mode,
  modes = EMPTY_LIST,
  packageFiles = EMPTY_LIST,
  manifestMaps = EMPTY_LIST,
  readScript,
  onSave,
  onPreview,
  onClose,
  onDelete,
  onOpenAsset = null,
  onOpenInScriptEditor = null,
  embedded = false,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const normalizedModes = modes.map(normalizeMode).filter(Boolean);
  const [editing, setEditing] = useState(() => normalizeMode(mode));
  const [name, setName] = useState(() => normalizeMode(mode)?.name || '');
  const [setupScript, setSetupScript] = useState('');
  const [updateScript, setUpdateScript] = useState('');
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [loadingScripts, setLoadingScripts] = useState(false);
  const [saving, setSaving] = useState(false);
  const loadToken = useRef(0);

  const loadMode = useCallback(
    async candidate => {
      const normalized = normalizeMode(candidate);
      loadToken.current += 1;
      const token = loadToken.current;
      setEditing(normalized);
      setName(normalized?.name || '');
      setErrors({});
      setLoadError('');

      if (!normalized) {
        setSetupScript('');
        setUpdateScript('');
        return;
      }

      setLoadingScripts(true);
      try {
        const [setup, update] = await Promise.all([
          readScript
            ? readScript(normalized.setupPath)
            : Promise.resolve(normalized.setupScript || ''),
          readScript
            ? readScript(normalized.updatePath)
            : Promise.resolve(normalized.updateScript || ''),
        ]);
        if (token !== loadToken.current) return;
        setSetupScript(setup || '');
        setUpdateScript(update || '');
      } catch (error) {
        if (token === loadToken.current) {
          setLoadError(`Could not load mode scripts: ${error.message}`);
          setSetupScript('');
          setUpdateScript('');
        }
      } finally {
        if (token === loadToken.current) setLoadingScripts(false);
      }
    },
    [readScript]
  );

  useEffect(() => {
    if (mode) loadMode(mode);
  }, [loadMode, mode]);

  const validate = () => {
    const next = {};
    const cleanName = name.trim();
    if (!cleanName) next.name = 'Mode name is required.';
    else if (!/^[a-z0-9_-]+$/.test(cleanName)) {
      next.name = 'Use lowercase letters, numbers, hyphens, or underscores.';
    }
    const duplicate = normalizedModes.find(
      item => item.name === cleanName && item.name !== editing?.name
    );
    if (duplicate) next.name = `A mode named “${cleanName}” already exists.`;
    return next;
  };

  const getValue = () => ({
    name: name.trim(),
    setupPath: `modes/${name.trim()}/setup.pxs`,
    updatePath: `modes/${name.trim()}/update.pxs`,
    setup: setupScript,
    update: updateScript,
  });

  const saveRef = useRef(null);

  const handleSave = async () => {
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || loadingScripts) return false;
    setSaving(true);
    try {
      await onSave?.(getValue(), editing);
      return true;
    } catch (error) {
      setLoadError(`Could not save mode: ${error.message}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  saveRef.current = handleSave;

  useEffect(() => {
    if (!embedded) return undefined;
    const onShellSave = event => {
      const targetTabId = event.detail?.tabId;
      if (targetTabId && targetTabId !== 'mode-editor') return;
      event.preventDefault?.();
      saveRef.current?.();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [embedded]);

  const handlePreview = async () => {
    const saved = await handleSave();
    if (saved) await onPreview?.(name.trim());
  };

  return (
    <>
      <ConfirmDialog />
      <div className={embedded ? 'ps-tab-embed' : 'ps-modal-overlay'}>
        <section
          className="ps-modal ps-modal-wide ps-mode-editor"
          role={embedded ? undefined : 'dialog'}
          aria-modal={embedded ? undefined : 'true'}
          aria-labelledby="mode-editor-title"
        >
          <header className="ps-modal-header">
            <div>
              <span className="ps-mode-editor__eyebrow">GAMEPLAY SYSTEM</span>
              <h2 id="mode-editor-title">
                {editing ? `Edit ${editing.name} mode` : 'Create a game mode'}
              </h2>
            </div>
            {!embedded && (
              <button className="ps-btn-icon" onClick={onClose} aria-label="Close mode editor">
                ×
              </button>
            )}
          </header>

          <div className="ps-modal-body ps-mode-editor__body">
            {normalizedModes.length > 0 && (
              <div className="ps-field ps-mode-editor__select">
                <label className="ps-field-label" htmlFor="mode-select">
                  Package modes ({normalizedModes.length})
                </label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <SelectPicker
                    value={editing?.name || ''}
                    onChange={value => {
                      const selected = normalizedModes.find(item => item.name === value);
                      loadMode(selected || null);
                    }}
                    data={normalizedModes.map(item => ({
                      value: item.name,
                      label: `${item.name} · ${item.setupPath}`,
                    }))}
                    placeholder="Choose a mode to edit…"
                    aria-label="Choose an existing mode"
                    style={{ flex: 1 }}
                  />
                  {editing && (
                    <button
                      type="button"
                      className="ps-btn ps-btn-secondary"
                      onClick={() => loadMode(null)}
                    >
                      + New Mode
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="ps-mode-editor__intro">
              <div className="ps-field">
                <label className="ps-field-label" htmlFor="mode-name">
                  Mode name
                </label>
                <input
                  id="mode-name"
                  className={`ps-input ${errors.name ? 'ps-input-error' : ''}`}
                  value={name}
                  onChange={event => {
                    setName(event.target.value);
                    setErrors({});
                  }}
                  onBlur={() => setErrors(validate())}
                  placeholder="explore"
                  autoComplete="off"
                  spellCheck={false}
                />
                {errors.name ? (
                  <span className="ps-field-error">{errors.name}</span>
                ) : (
                  <span className="ps-field-hint">
                    Referenced by maps through their <code>mode</code> field.
                  </span>
                )}
              </div>
              <div className="ps-mode-editor__path-card">
                <span>Package files</span>
                <code>modes/{name || 'mode'}/setup.pxs</code>
                <code>modes/{name || 'mode'}/update.pxs</code>
              </div>
            </div>

            <div className="ps-mode-editor__scripts" aria-busy={loadingScripts}>
              <section className="ps-mode-editor__script">
                <div className="ps-mode-editor__script-heading">
                  <div>
                    <h3>Setup</h3>
                    <p>Runs when the mode starts. Register handlers and initialize state.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <code>setup.pxs</code>
                    {onOpenInScriptEditor && editing?.setupPath && (
                      <button
                        type="button"
                        className="ps-btn ps-btn-secondary"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => onOpenInScriptEditor(editing.setupPath)}
                      >
                        Open in Script Editor
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  className="ps-input ps-code"
                  aria-label="Mode setup script"
                  value={setupScript}
                  onChange={event => setSetupScript(event.target.value)}
                  placeholder="-- Setup runs once when this mode becomes active."
                  spellCheck={false}
                  disabled={loadingScripts}
                />
              </section>
              <section className="ps-mode-editor__script">
                <div className="ps-mode-editor__script-heading">
                  <div>
                    <h3>Update</h3>
                    <p>Runs during play. Handle input and mode-specific state changes.</p>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <code>update.pxs</code>
                    {onOpenInScriptEditor && editing?.updatePath && (
                      <button
                        type="button"
                        className="ps-btn ps-btn-secondary"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => onOpenInScriptEditor(editing.updatePath)}
                      >
                        Open in Script Editor
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  className="ps-input ps-code"
                  aria-label="Mode update script"
                  value={updateScript}
                  onChange={event => setUpdateScript(event.target.value)}
                  placeholder="-- Update runs repeatedly while this mode is active."
                  spellCheck={false}
                  disabled={loadingScripts}
                />
              </section>
            </div>
            {loadingScripts && (
              <p className="ps-mode-editor__feedback" role="status">
                Loading the selected mode scripts…
              </p>
            )}
            {loadError && (
              <p className="ps-mode-editor__feedback is-error" role="alert">
                {loadError}
              </p>
            )}
            {onOpenAsset &&
              (manifestMaps.length > 0 ||
                packageFiles.some(p => /^triggers\/.*\.pxs$/i.test(p))) && (
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    paddingTop: 8,
                    borderTop: '1px solid var(--color-border-subtle)',
                    fontSize: 12,
                  }}
                >
                  <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                    Connected Maps &amp; Triggers:
                  </span>
                  {manifestMaps.map(rawMap => {
                    const mId = typeof rawMap === 'string' ? rawMap : rawMap?.id || rawMap?.name;
                    if (!mId) return null;
                    return (
                      <button
                        key={mId}
                        type="button"
                        className="ps-btn ps-btn-secondary"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => onOpenAsset(`maps/${mId}/map.json`)}
                      >
                        🗺️ {mId}
                      </button>
                    );
                  })}
                  {packageFiles
                    .filter(p => /^triggers\/.*\.pxs$/i.test(p))
                    .slice(0, 6)
                    .map(tp => (
                      <button
                        key={tp}
                        type="button"
                        className="ps-btn ps-btn-secondary"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={() => onOpenAsset(tp)}
                      >
                        ⚡ {tp.replace(/^triggers\//, '')}
                      </button>
                    ))}
                </div>
              )}
          </div>

          <footer className="ps-modal-footer">
            <div>
              {editing && onDelete && (
                <button
                  className="ps-btn ps-btn-danger"
                  onClick={async () => {
                    if (
                      await confirm(
                        `Delete mode "${editing.name}" and its scripts? This cannot be undone.`
                      )
                    )
                      onDelete(editing);
                  }}
                >
                  Delete mode
                </button>
              )}
            </div>
            <div className="ps-mode-editor__footer-actions">
              {!embedded && (
                <button className="ps-btn ps-btn-secondary" onClick={onClose}>
                  Cancel
                </button>
              )}
              {editing && onPreview && (
                <button
                  className="ps-btn ps-btn-secondary"
                  onClick={handlePreview}
                  disabled={saving || loadingScripts || !!Object.keys(validate()).length}
                >
                  Save &amp; Preview
                </button>
              )}
              <button
                className="ps-btn ps-btn-primary"
                onClick={handleSave}
                disabled={saving || loadingScripts || !!Object.keys(validate()).length}
              >
                {saving ? 'Saving…' : editing ? 'Save mode' : 'Create mode'}
              </button>
            </div>
          </footer>
        </section>
      </div>
    </>
  );
}
