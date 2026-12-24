import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import { Badge, Button, Field, Input, Modal, SelectPicker } from '@pixospritz/ui';
import { monaco } from '../../monacoSetup.js';
import { getMonacoTheme, registerAllEditorLanguages } from '../../shared/monacoLanguages.js';
import { lintPixoScript, toMonacoMarkers } from '../script-editor/pixoscriptLint.js';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { LIFECYCLE_STAGES, MODE_BLUEPRINTS, MODE_SNIPPETS } from './modeBlueprints.js';
import MechanicPresetsPanel from './MechanicPresetsPanel.jsx';
import {
  compileMechanicPresetsToPxs,
  getAllDefaultPresetParams,
  parseMechanicPresetsFromPxs,
} from './mechanicPresets.js';
import './ModeEditor.css';

loader.config({ monaco });
registerAllEditorLanguages(monaco);

function ModeScriptEditor({ value, onChange, ariaLabel, disabled, placeholder }) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const diags = useMemo(() => lintPixoScript(value || ''), [value]);

  useEffect(() => {
    const editor = editorRef.current;
    const monacoInstance = monacoRef.current;
    if (!editor || !monacoInstance?.editor?.setModelMarkers) return;
    const model = editor.getModel?.();
    if (!model) return;
    monacoInstance.editor.setModelMarkers(
      model,
      'pixolint',
      toMonacoMarkers(diags, monacoInstance)
    );
  }, [diags]);

  const errorCount = diags.filter(d => d.severity === 'error').length;
  const warnCount = diags.length - errorCount;

  return (
    <div className="ps-mode-editor__monaco-wrap" aria-label={ariaLabel}>
      <div className="ps-mode-editor__diag-row">
        {diags.length === 0 ? (
          <Badge variant="success">No issues</Badge>
        ) : (
          <Badge variant={errorCount > 0 ? 'danger' : 'warning'}>
            {errorCount > 0 ? `${errorCount} error${errorCount === 1 ? '' : 's'}` : ''}
            {errorCount > 0 && warnCount > 0 ? ' · ' : ''}
            {warnCount > 0 ? `${warnCount} warn${warnCount === 1 ? '' : 's'}` : ''}
          </Badge>
        )}
      </div>
      <div className="ps-mode-editor__monaco">
        <Editor
          height="320px"
          language="pixoscript"
          theme={getMonacoTheme(
            typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
              ? 'light'
              : 'dark'
          )}
          value={value || ''}
          onChange={next => onChange(next ?? '')}
          onMount={(editor, monacoInstance) => {
            editorRef.current = editor;
            monacoRef.current = monacoInstance;
            const model = editor.getModel?.();
            if (model && monacoInstance?.editor?.setModelMarkers) {
              monacoInstance.editor.setModelMarkers(
                model,
                'pixolint',
                toMonacoMarkers(diags, monacoInstance)
              );
            }
          }}
          options={{
            minimap: { enabled: false },
            fontSize: 12,
            tabSize: 2,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            readOnly: disabled,
            wordWrap: 'on',
            ariaLabel,
            placeholder,
          }}
        />
      </div>
    </div>
  );
}

/**
 * @param {string} value - Value.
 * @param {string} modeName - Mode name.
 * @param {string} kind - Kind.
 * @returns {string}
 */
function scriptPath(value, modeName, kind) {
  if (typeof value === 'string' && value.trim().endsWith('.pxs') && !value.includes('\n')) {
    return value.startsWith('modes/') ? value : `modes/${modeName}/${value}`;
  }
  return `modes/${modeName}/${kind}.pxs`;
}

/**
 * Normalizes mode.
 * @param {string} mode - Mode.
 * @returns {Object|null}
 */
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

/**
 * @param {{ mode: any, modes?: Array<any>, packageFiles?: Array<any>, manifestMaps?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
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
  onRegisterUndoHandler = null,
  embedded = false,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const toast = useToast();
  const normalizedModes = modes.map(normalizeMode).filter(Boolean);
  const [editing, setEditing] = useState(() => normalizeMode(mode));
  const defaultFeel = {
    coyoteTimeMs: 110,
    inputBufferMs: 120,
    squashStretch: true,
    hapticsEnabled: true,
  };
  const history = useUndoHistory(
    {
      name: normalizeMode(mode)?.name || '',
      setupScript: '',
      updateScript: '',
      teardownScript: '',
      feel: defaultFeel,
    },
    { debounceMs: 300 }
  );
  const { name, setupScript, updateScript, teardownScript, feel } = history.current;
  const setName = useCallback(
    val =>
      history.commit(
        prev => ({ ...prev, name: typeof val === 'function' ? val(prev.name) : val }),
        { debounced: true }
      ),
    [history]
  );
  const setSetupScript = useCallback(
    val =>
      history.commit(
        prev => ({ ...prev, setupScript: typeof val === 'function' ? val(prev.setupScript) : val }),
        { debounced: true }
      ),
    [history]
  );
  const setUpdateScript = useCallback(
    val =>
      history.commit(
        prev => ({
          ...prev,
          updateScript: typeof val === 'function' ? val(prev.updateScript) : val,
        }),
        { debounced: true }
      ),
    [history]
  );
  const setTeardownScript = useCallback(
    val =>
      history.commit(
        prev => ({
          ...prev,
          teardownScript: typeof val === 'function' ? val(prev.teardownScript) : val,
        }),
        { debounced: true }
      ),
    [history]
  );
  const setFeel = useCallback(
    val =>
      history.commit(
        prev => ({ ...prev, feel: typeof val === 'function' ? val(prev.feel) : val }),
        { debounced: true }
      ),
    [history]
  );
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [loadingScripts, setLoadingScripts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [presetEnabledIds, setPresetEnabledIds] = useState([]);
  const [presetParamsById, setPresetParamsById] = useState(() => getAllDefaultPresetParams());
  const loadToken = useRef(0);
  const scriptsRef = useRef(null);

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: name ? `Mode: ${name}` : 'Game Modes',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'Mode edit' : null,
    redoLabel: history.canRedo ? 'Mode edit' : null,
    undo: () => {
      if (history.undo()) setDirty(true);
    },
    redo: () => {
      if (history.redo()) setDirty(true);
    },
  });

  const loadMode = useCallback(
    async candidate => {
      const normalized = normalizeMode(candidate);
      loadToken.current += 1;
      const token = loadToken.current;
      setEditing(normalized);
      setErrors({});
      setLoadError('');
      setDirty(false);

      if (!normalized) {
        setPresetEnabledIds([]);
        setPresetParamsById(getAllDefaultPresetParams());
        history.reset({
          name: '',
          setupScript: '',
          updateScript: '',
          teardownScript: '',
          feel: defaultFeel,
        });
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
        const parsedPresets = parseMechanicPresetsFromPxs(setup || '');
        setPresetEnabledIds(parsedPresets.enabledIds);
        setPresetParamsById(parsedPresets.paramsById);
        history.reset({
          name: normalized.name || '',
          setupScript: setup || '',
          updateScript: update || '',
          teardownScript: teardown || '',
          feel: normalized.feel || defaultFeel,
        });
      } catch (error) {
        if (token === loadToken.current) {
          setLoadError(`Could not load mode scripts: ${error.message}`);
          history.reset({
            name: normalized.name || '',
            setupScript: '',
            updateScript: '',
            teardownScript: '',
            feel: defaultFeel,
          });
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
    feel,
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
      toast.success(`Saved mode "${name.trim()}"`);
      return true;
    } catch (error) {
      const msg = `Could not save mode: ${error.message}`;
      setLoadError(msg);
      toast.error(msg);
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

  useShellSave('mode-editor', () => saveRef.current?.(), { enabled: Boolean(embedded) });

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
            <div className="mode-editor__row">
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
                className="ps-flex-1"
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
                  Referenced by maps through their <code>mode</code> field (e.g. <code>title</code>,{' '}
                  <code>explore</code>, <code>battle</code>).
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

        {/* Visual Mental Model: Game Mode Lifecycle Guide */}
        <div className="ps-mode-editor__lifecycle mode-editor__lifecycle-grid">
          {LIFECYCLE_STAGES.map(stage => (
            <div key={stage.key} className="mode-editor__stage-col">
              <strong className="mode-editor__stage-title">{stage.title}</strong>
              <span className="mode-editor__stage-desc">{stage.summary}</span>
              <span className="mode-editor__stage-meta">e.g. {stage.examples}</span>
            </div>
          ))}
        </div>

        {/* Genre Blueprint Gallery & Quick PixoScript Snippets */}
        <details
          open={!editing && !setupScript && !updateScript}
          className="mode-editor__disclosure"
        >
          <summary className="mode-editor__summary">
            Start from a Genre Blueprint ({MODE_BLUEPRINTS.length} templates: Start Menu, RPG,
            Battle, Tactics, Action, Platformer, Puzzle, Visual Novel, Movie)
          </summary>
          <div className="mode-editor__blueprint-grid">
            {MODE_BLUEPRINTS.map(bp => (
              <button
                key={bp.id}
                type="button"
                className="ps-btn ps-btn-secondary mode-editor__blueprint-btn"
                onClick={async () => {
                  const hasContent = Boolean(
                    setupScript.trim() || updateScript.trim() || teardownScript.trim()
                  );
                  if (
                    hasContent &&
                    !(await confirm(
                      `Replace current scripts with the "${bp.label}" blueprint? You can still cancel before saving.`
                    ))
                  ) {
                    return;
                  }
                  if (!name.trim()) setName(bp.name);
                  setSetupScript(bp.setup);
                  setUpdateScript(bp.update);
                  setTeardownScript(bp.teardown);
                  setErrors({});
                  setDirty(true);
                }}
              >
                <span className="mode-editor__blueprint-tag">{bp.category}</span>
                <strong className="ps-text-sm">{bp.label}</strong>
                <span className="mode-editor__blueprint-desc">{bp.summary}</span>
              </button>
            ))}
          </div>
          <div className="mode-editor__snippet-bar">
            <span className="mode-editor__bar-label">Quick Insert Snippet:</span>
            {MODE_SNIPPETS.map(snip => (
              <Button
                key={snip.id}
                variant="secondary"
                className="mode-editor__compact-btn"
                onClick={() => {
                  if (snip.target === 'setup') {
                    setSetupScript(prev => `${prev}${snip.code}`);
                  } else if (snip.target === 'teardown') {
                    setTeardownScript(prev => `${prev}${snip.code}`);
                  } else {
                    setUpdateScript(prev => `${prev}${snip.code}`);
                  }
                  setDirty(true);
                }}
              >
                {snip.label}
              </Button>
            ))}
          </div>
        </details>

        {/* Game Feel & Input Tuning (core-js PhysicsBody / InputManager / Sprite) */}
        <details className="ps-mode-editor__feel mode-editor__disclosure">
          <summary className="mode-editor__summary">
            Game Feel &amp; Input Tuning (Coyote Time, Input Buffer, Squash &amp; Stretch, Haptics)
          </summary>
          <div className="ps-grid-2-md mode-editor__mt-sm">
            <label className="ps-flex-col-xs">
              <span className="ps-muted-xs">Jump Coyote Time ({feel.coyoteTimeMs} ms)</span>
              <input
                type="range"
                min={0}
                max={250}
                step={10}
                value={feel.coyoteTimeMs}
                onChange={e => {
                  setFeel(f => ({ ...f, coyoteTimeMs: Number(e.target.value) }));
                  setDirty(true);
                }}
              />
            </label>
            <label className="ps-flex-col-xs">
              <span className="ps-muted-xs">Action Input Buffer ({feel.inputBufferMs} ms)</span>
              <input
                type="range"
                min={0}
                max={250}
                step={10}
                value={feel.inputBufferMs}
                onChange={e => {
                  setFeel(f => ({ ...f, inputBufferMs: Number(e.target.value) }));
                  setDirty(true);
                }}
              />
            </label>
            <label className="ps-row-sm-text">
              <input
                type="checkbox"
                checked={Boolean(feel.squashStretch)}
                onChange={e => {
                  setFeel(f => ({ ...f, squashStretch: e.target.checked }));
                  setDirty(true);
                }}
              />
              Foot-anchored Squash &amp; Stretch
            </label>
            <label className="ps-row-sm-text">
              <input
                type="checkbox"
                checked={Boolean(feel.hapticsEnabled)}
                onChange={e => {
                  setFeel(f => ({ ...f, hapticsEnabled: e.target.checked }));
                  setDirty(true);
                }}
              />
              Gamepad Haptics Feedback
            </label>
          </div>
        </details>

        <MechanicPresetsPanel
          enabledIds={presetEnabledIds}
          paramsById={presetParamsById}
          onTogglePreset={presetId => {
            setPresetEnabledIds(prev =>
              prev.includes(presetId) ? prev.filter(id => id !== presetId) : [...prev, presetId]
            );
          }}
          onChangeParam={(presetId, key, val) => {
            setPresetParamsById(prev => ({
              ...prev,
              [presetId]: { ...(prev[presetId] || {}), [key]: val },
            }));
          }}
          onApply={() => {
            const compiled = compileMechanicPresetsToPxs({
              modeName: name.trim() || 'explore',
              enabledIds: presetEnabledIds,
              paramsById: presetParamsById,
              existingSetup: setupScript,
              existingUpdate: updateScript,
              existingTeardown: teardownScript,
            });
            setSetupScript(compiled.setup);
            setUpdateScript(compiled.update);
            setTeardownScript(compiled.teardown);
            setDirty(true);
            toast.success(
              presetEnabledIds.length > 0
                ? `Applied ${presetEnabledIds.length} mechanic preset(s) to .pxs`
                : 'Removed generated mechanic preset blocks'
            );
          }}
          onJumpToCode={() => scriptsRef.current?.scrollIntoView?.({ behavior: 'smooth' })}
        />

        <div ref={scriptsRef} className="ps-mode-editor__scripts" aria-busy={loadingScripts}>
          <section className="ps-mode-editor__script">
            <div className="ps-mode-editor__script-heading">
              <div>
                <h3>Setup</h3>
                <p>
                  Runs when the mode starts. Register mode via <code>pixos.register_mode</code> and
                  initialize state.
                </p>
              </div>
              <div className="ps-row-sm">
                <code>setup.pxs</code>
                {onOpenInScriptEditor && editing?.setupPath && (
                  <Button
                    variant="secondary"
                    className="mode-editor__compact-btn"
                    onClick={() => onOpenInScriptEditor(editing.setupPath)}
                  >
                    Open in Script Editor
                  </Button>
                )}
              </div>
            </div>
            <ModeScriptEditor
              ariaLabel="Mode setup script"
              value={setupScript}
              onChange={next => {
                setSetupScript(next);
                setDirty(true);
              }}
              placeholder="-- Register your mode via pixos.register_mode('name', { setup = function() ... end })"
              disabled={loadingScripts}
            />
          </section>
          <section className="ps-mode-editor__script">
            <div className="ps-mode-editor__script-heading">
              <div>
                <h3>Update</h3>
                <p>Runs during play. Handle input and mode-specific state changes.</p>
              </div>
              <div className="ps-row-sm">
                <code>update.pxs</code>
                {onOpenInScriptEditor && editing?.updatePath && (
                  <Button
                    variant="secondary"
                    className="mode-editor__compact-btn"
                    onClick={() => onOpenInScriptEditor(editing.updatePath)}
                  >
                    Open in Script Editor
                  </Button>
                )}
              </div>
            </div>
            <ModeScriptEditor
              ariaLabel="Mode update script"
              value={updateScript}
              onChange={next => {
                setUpdateScript(next);
                setDirty(true);
              }}
              placeholder="-- Return function(time, params) to run each frame while this mode is active."
              disabled={loadingScripts}
            />
          </section>
          <section className="ps-mode-editor__script">
            <div className="ps-mode-editor__script-heading">
              <div>
                <h3>Teardown</h3>
                <p>Optional. Runs once when leaving this mode to clean up state or UI.</p>
              </div>
              <div className="ps-row-sm">
                <code>teardown.pxs</code>
                {onOpenInScriptEditor && editing?.teardownPath && (
                  <Button
                    variant="secondary"
                    className="mode-editor__compact-btn"
                    onClick={() => onOpenInScriptEditor(editing.teardownPath)}
                  >
                    Open in Script Editor
                  </Button>
                )}
              </div>
            </div>
            <ModeScriptEditor
              ariaLabel="Mode teardown script"
              value={teardownScript}
              onChange={next => {
                setTeardownScript(next);
                setDirty(true);
              }}
              placeholder="-- Teardown runs once when this mode ends (optional)."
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
            <div className="mode-editor__footer-bar">
              <span className="mode-editor__bar-label">Connected Maps &amp; Triggers:</span>
              {manifestMaps.map(rawMap => {
                const mId = typeof rawMap === 'string' ? rawMap : rawMap?.id || rawMap?.name;
                if (!mId) return null;
                return (
                  <Button
                    key={mId}
                    variant="secondary"
                    className="mode-editor__compact-btn"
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
                    className="mode-editor__compact-btn"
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
