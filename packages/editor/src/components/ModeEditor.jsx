import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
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
      teardownPath: `modes/${mode}/teardown.pxs`,
    };
  }
  if (!mode) return null;
  return {
    ...mode,
    name: mode.name || '',
    setupPath: mode.setupPath || scriptPath(mode.setup, mode.name, 'setup'),
    updatePath: mode.updatePath || scriptPath(mode.update, mode.name, 'update'),
    teardownPath: mode.teardownPath || scriptPath(mode.teardown, mode.name, 'teardown'),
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
  const [teardownScript, setTeardownScript] = useState('');
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [loadingScripts, setLoadingScripts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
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
      setDirty(false);

      if (!normalized) {
        setSetupScript('');
        setUpdateScript('');
        setTeardownScript('');
        return;
      }

      setLoadingScripts(true);
      try {
        const [setup, update, teardown] = await Promise.all([
          readScript
            ? readScript(normalized.setupPath)
            : Promise.resolve(normalized.setupScript || ''),
          readScript
            ? readScript(normalized.updatePath)
            : Promise.resolve(normalized.updateScript || ''),
          readScript
            ? readScript(normalized.teardownPath).catch(() => '')
            : Promise.resolve(normalized.teardownScript || ''),
        ]);
        if (token !== loadToken.current) return;
        setSetupScript(setup || '');
        setUpdateScript(update || '');
        setTeardownScript(teardown || '');
      } catch (error) {
        if (token === loadToken.current) {
          setLoadError(`Could not load mode scripts: ${error.message}`);
          setSetupScript('');
          setUpdateScript('');
          setTeardownScript('');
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
    teardownPath: `modes/${name.trim()}/teardown.pxs`,
    setup: setupScript,
    update: updateScript,
    teardown: teardownScript,
  });

  const saveRef = useRef(null);

  const handleSave = async () => {
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || loadingScripts) return false;
    setSaving(true);
    try {
      await onSave?.(getValue(), editing);
      setDirty(false);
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
    if (!embedded) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: 'mode-editor', dirty } })
    );
  }, [embedded, dirty]);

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
      <Modal
        title={editing ? `Edit ${editing.name} mode` : 'Create a game mode'}
        eyebrow="GAMEPLAY SYSTEM"
        eyebrowClassName="ps-mode-editor__eyebrow"
        closeLabel="Close mode editor"
        onClose={onClose}
        wide
        embedded={embedded}
        modalClassName="ps-mode-editor"
        bodyClassName="ps-mode-editor__body"
        footer={
          <>
            <div>
              {editing && onDelete && (
                <Button
                  variant="danger"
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
                </Button>
              )}
            </div>
            <div className="ps-mode-editor__footer-actions">
              {!embedded && (
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
              )}
              {editing && onPreview && (
                <Button
                  variant="secondary"
                  onClick={handlePreview}
                  disabled={saving || loadingScripts || !!Object.keys(validate()).length}
                >
                  Save &amp; Preview
                </Button>
              )}
              <Button
                variant="primary"
                onClick={handleSave}
                disabled={saving || loadingScripts || !!Object.keys(validate()).length}
              >
                {saving ? 'Saving…' : editing ? 'Save mode' : 'Create mode'}
              </Button>
            </div>
          </>
        }
      >
        {normalizedModes.length > 0 && (
          <Field
            label={`Package modes (${normalizedModes.length})`}
            htmlFor="mode-select"
            className="ps-mode-editor__select"
          >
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
                <Button variant="secondary" onClick={() => loadMode(null)}>
                  + New Mode
                </Button>
              )}
            </div>
          </Field>
        )}

        <div className="ps-mode-editor__intro">
          <Field
            label="Mode name"
            htmlFor="mode-name"
            error={errors.name}
            hint={
              errors.name ? undefined : (
                <>
                  Referenced by maps through their <code>mode</code> field.
                </>
              )
            }
          >
            <Input
              id="mode-name"
              error={Boolean(errors.name)}
              value={name}
              onChange={event => {
                setName(event.target.value);
                setErrors({});
                setDirty(true);
              }}
              onBlur={() => setErrors(validate())}
              placeholder="explore"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <div className="ps-mode-editor__path-card">
            <span>Package files</span>
            <code>modes/{name || 'mode'}/setup.pxs</code>
            <code>modes/{name || 'mode'}/update.pxs</code>
            <code>modes/{name || 'mode'}/teardown.pxs</code>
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
                  <Button
                    variant="secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => onOpenInScriptEditor(editing.setupPath)}
                  >
                    Open in Script Editor
                  </Button>
                )}
              </div>
            </div>
            <textarea
              className="ps-input ps-code"
              aria-label="Mode setup script"
              value={setupScript}
              onChange={event => {
                setSetupScript(event.target.value);
                setDirty(true);
              }}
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
                  <Button
                    variant="secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => onOpenInScriptEditor(editing.updatePath)}
                  >
                    Open in Script Editor
                  </Button>
                )}
              </div>
            </div>
            <textarea
              className="ps-input ps-code"
              aria-label="Mode update script"
              value={updateScript}
              onChange={event => {
                setUpdateScript(event.target.value);
                setDirty(true);
              }}
              placeholder="-- Update runs repeatedly while this mode is active."
              spellCheck={false}
              disabled={loadingScripts}
            />
          </section>
          <section className="ps-mode-editor__script">
            <div className="ps-mode-editor__script-heading">
              <div>
                <h3>Teardown</h3>
                <p>Optional. Runs once when leaving this mode to clean up state or UI.</p>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <code>teardown.pxs</code>
                {onOpenInScriptEditor && editing?.teardownPath && (
                  <Button
                    variant="secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => onOpenInScriptEditor(editing.teardownPath)}
                  >
                    Open in Script Editor
                  </Button>
                )}
              </div>
            </div>
            <textarea
              className="ps-input ps-code"
              aria-label="Mode teardown script"
              value={teardownScript}
              onChange={event => {
                setTeardownScript(event.target.value);
                setDirty(true);
              }}
              placeholder="-- Teardown runs once when this mode ends (optional)."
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
          (manifestMaps.length > 0 || packageFiles.some(p => /^triggers\/.*\.pxs$/i.test(p))) && (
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
                  <Button
                    key={mId}
                    variant="secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => onOpenAsset(`maps/${mId}/map.json`)}
                  >
                    🗺️ {mId}
                  </Button>
                );
              })}
              {packageFiles
                .filter(p => /^triggers\/.*\.pxs$/i.test(p))
                .slice(0, 6)
                .map(tp => (
                  <Button
                    key={tp}
                    variant="secondary"
                    style={{ padding: '2px 8px', fontSize: 11 }}
                    onClick={() => onOpenAsset(tp)}
                  >
                    ⚡ {tp.replace(/^triggers\//, '')}
                  </Button>
                ))}
            </div>
          )}
      </Modal>
    </>
  );
}

ModeEditor.propTypes = {
  mode: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  modes: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.object])),
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  manifestMaps: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.object])),
  readScript: PropTypes.func,
  onSave: PropTypes.func,
  onPreview: PropTypes.func,
  onClose: PropTypes.func,
  onDelete: PropTypes.func,
  onOpenAsset: PropTypes.func,
  onOpenInScriptEditor: PropTypes.func,
  embedded: PropTypes.bool,
};
