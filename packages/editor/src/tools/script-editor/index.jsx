/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Script Editor
 * This component provides a text editor for viewing and editing
 * scripts and text files contained within a PixoSpritz package.
 * It leverages the Monaco Editor via the @monaco-editor/react
 * wrapper.  The editor supports multiple languages (Lua, JSON,
 * plain text, etc.) and exposes a save button to write changes
 * back to the underlying entry.
 */

import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import { Badge, Button } from '@pixospritz/ui';

// Import Monaco with pre-configured web workers
import { monaco } from '../../monacoSetup.js';
import {
  getMonacoTheme,
  registerAllEditorLanguages,
  resolveMonacoLanguage,
} from '../../shared/monacoLanguages.js';
// Live pixoscript diagnostics (finding A5.1) — errors
// surface in the editor, not only at play time.
import { lintPixoScript, toMonacoMarkers } from './pixoscriptLint.js';
import VisualEventBuilder from './VisualEventBuilder.jsx';
import { VISUAL_EVENT_MARKER } from './visualEventCompiler.js';
import { BEHAVIOR_PRESETS } from '../../shared/behaviorPresets.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import './script-editor.css';

// Configure Monaco to use local bundle instead of CDN
loader.config({ monaco });

// Register all custom languages (PixoScript, SpritzCut, PXSL, GLSL) and unified themes
registerAllEditorLanguages(monaco);

const EMPTY_PLACEHOLDERS = {
  json: '// Start editing JSON… (Ctrl+S to save)',
  markdown: '# Start writing Markdown… (Ctrl+S to save)',
  pxsl: '// Start writing PXSL shader… (Ctrl+S to save)',
  glsl: '// Start writing GLSL shader… (Ctrl+S to save)',
  spritzcut: '# Start writing SpritzCut cutscene… (Ctrl+S to save)',
  javascript: '// Start writing JavaScript… (Ctrl+S to save)',
  typescript: '// Start writing TypeScript… (Ctrl+S to save)',
  plaintext: 'Start typing… (Ctrl+S to save)',
};

/**
 * ScriptEditor component allows editing and viewing of script, shader, data,
 * and documentation files with syntax highlighting via Monaco Editor.
 *
 * @param {object} props
 * @param {string} props.content - Initial content to display in editor
 * @param {string} props.lang - Programming language identifier or file extension
 * @param {function(string):void} [props.onSave] - Optional callback to save edited content
 * @param {string} [props.tabId] - Tab identity; the editor only answers 'px:shell-save'
 *   when event.detail.tabId matches it (supplied by ScriptEditorTool)
 * @returns {JSX.Element}
 */
function ScriptEditor({
  content: initialContent,
  lang: initialLang,
  onSave,
  tabId,
  documentPath,
  initialLine = null,
  onOpenAsset = null,
  onOpenMode = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const effectiveTabId = tabId || documentPath;
  const modeScriptMatch = useMemo(
    () =>
      String(documentPath || '').match(
        /^modes\/([^/]+)\/(mode\.json|(?:setup|update|teardown)\.pxs)$/i
      ),
    [documentPath]
  );
  // Empty string = clean empty document. The placeholder text is display-only
  // (rendered as an overlay below), never editor state, so saving an untouched
  // empty file writes '' instead of the placeholder string.
  const history = useUndoHistory(initialContent || '', { debounceMs: 350 });
  const content = history.current;
  const [lang, setLang] = useState(() => resolveMonacoLanguage(initialLang, documentPath || ''));
  const [hasChanges, setHasChanges] = useState(false);
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  // Live diagnostics: { errors, warnings } for the pill.
  const [diagCounts, setDiagCounts] = useState({ errors: 0, warnings: 0 });
  const [runStatus, setRunStatus] = useState(null);
  const [viewMode, setViewMode] = useState(() =>
    String(initialContent || '').includes(VISUAL_EVENT_MARKER.trim()) ? 'split' : 'code'
  ); // 'code' | 'visual' | 'split'
  const isPixoScript =
    lang === 'pixoscript' || lang === 'lua' || /\.pxs$/i.test(documentPath || '');
  const [editorThemeMode, setEditorThemeMode] = useState(() =>
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'light'
      ? 'light'
      : 'dark'
  );
  const lintTimer = useRef(null);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
      return undefined;
    const root = document.documentElement;
    const syncTheme = () =>
      setEditorThemeMode(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  // Map file extensions or language aliases to valid Monaco language IDs
  const getLanguage = useCallback(
    langOrExt => resolveMonacoLanguage(langOrExt, documentPath || ''),
    [documentPath]
  );

  // Live pixoscript diagnostics (finding A5.1).
  /** Run the linter and push markers into Monaco. */
  const runLint = useCallback(
    (value, editor, monacoInstance) => {
      if (!editor || !monacoInstance) return;
      const language = getLanguage(lang);
      if (language !== 'pixoscript' && language !== 'lua') {
        monacoInstance.editor.setModelMarkers(editor.getModel(), 'pixolint', []);
        setDiagCounts({ errors: 0, warnings: 0 });
        return;
      }
      const diags = lintPixoScript(value || '');
      monacoInstance.editor.setModelMarkers(
        editor.getModel(),
        'pixolint',
        toMonacoMarkers(diags, monacoInstance)
      );
      setDiagCounts({
        errors: diags.filter(d => d.severity === 'error').length,
        warnings: diags.filter(d => d.severity === 'warning').length,
      });
    },
    [lang, getLanguage]
  );

  const scheduleLint = useCallback(
    value => {
      if (lintTimer.current) clearTimeout(lintTimer.current);
      lintTimer.current = setTimeout(() => {
        runLint(value, editorRef.current, monacoRef.current);
      }, 400);
    },
    [runLint]
  );

  useEffect(
    () => () => {
      if (lintTimer.current) clearTimeout(lintTimer.current);
    },
    []
  );

  // Update content when props change
  const resetHistory = history.reset;
  useEffect(() => {
    if (initialContent !== undefined) {
      resetHistory(initialContent);
      setHasChanges(false);
    }
  }, [initialContent, resetHistory]);

  useEffect(() => {
    setViewMode(
      String(initialContent || '').includes(VISUAL_EVENT_MARKER.trim()) ? 'split' : 'code'
    );
  }, [documentPath, initialContent]);

  // Update lang when props or documentPath change
  useEffect(() => {
    setLang(getLanguage(initialLang));
  }, [initialLang, getLanguage]);

  /**
   * Handle content changes in the editor
   */
  const commitHistory = history.commit;
  const handleEditorChange = useCallback(
    (value, opts) => {
      const immediate = Boolean(opts && opts.immediate);
      const nextValue = value || '';
      commitHistory(nextValue, { debounced: !immediate });
      setHasChanges(true);
      scheduleLint(nextValue);
    },
    [commitHistory, scheduleLint]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: documentPath ? `Script: ${documentPath.split('/').pop()}` : 'Script Editor',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'Script edit' : null,
    redoLabel: history.canRedo ? 'Script edit' : null,
    undo: () => {
      const prev = history.undo();
      if (prev !== null) {
        setHasChanges(true);
        scheduleLint(prev);
      }
    },
    redo: () => {
      const next = history.redo();
      if (next !== null) {
        setHasChanges(true);
        scheduleLint(next);
      }
    },
  });

  /**
   * Handle editor mount - store reference for future use
   */
  const handleEditorMount = useCallback(
    (editor, monacoInstance) => {
      editorRef.current = editor;
      monacoRef.current = monacoInstance;
      monacoInstance.editor.setTheme(getMonacoTheme(editorThemeMode));
      // Initial lint pass.
      runLint(editor.getValue(), editor, monacoInstance);
      if (Number.isFinite(Number(initialLine)) && Number(initialLine) > 0) {
        const ln = Number(initialLine);
        editor.revealLineInCenter?.(ln);
        editor.setPosition?.({ lineNumber: ln, column: 1 });
      }
      // Register PixoSpritz Studio contextual actions into Monaco's right-click menu.
      if (typeof editor.addAction === 'function') {
        editor.addAction({
          id: 'pixospritz.save-script',
          label: 'PixoSpritz: Save Script',
          contextMenuGroupId: 'pixospritz',
          contextMenuOrder: 1,
          run: () => {
            document.dispatchEvent(new CustomEvent('px:save-active'));
          },
        });
        if (effectiveTabId) {
          editor.addAction({
            id: 'pixospritz.copy-script-path',
            label: `PixoSpritz: Copy Path (${effectiveTabId})`,
            contextMenuGroupId: 'pixospritz',
            contextMenuOrder: 2,
            run: () => {
              navigator.clipboard?.writeText?.(effectiveTabId).catch(() => {});
            },
          });
        }
        if (lang === 'pixoscript' || String(effectiveTabId || '').endsWith('.pxs')) {
          editor.addAction({
            id: 'pixospritz.insert-bubble',
            label: 'PixoSpritz: Insert Speech Bubble Snippet',
            contextMenuGroupId: 'pixospritz',
            contextMenuOrder: 3,
            run: ed => {
              const sel = ed.getSelection?.();
              if (!sel) return;
              ed.executeEdits('pixospritz-snippet', [
                {
                  range: sel,
                  text: 'pixos.show_bubble("hero", "Hello!", 1500)\n',
                  forceMoveMarkers: true,
                },
              ]);
            },
          });
          editor.addAction({
            id: 'pixospritz.insert-log',
            label: 'PixoSpritz: Insert Debug Log',
            contextMenuGroupId: 'pixospritz',
            contextMenuOrder: 4,
            run: ed => {
              const sel = ed.getSelection?.();
              if (!sel) return;
              ed.executeEdits('pixospritz-snippet', [
                {
                  range: sel,
                  text: 'pixos.log("[debug] ", value)\n',
                  forceMoveMarkers: true,
                },
              ]);
            },
          });
        }
      }
    },
    [editorThemeMode, runLint, initialLine, effectiveTabId, lang]
  );

  useEffect(() => {
    if (!effectiveTabId) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: effectiveTabId, dirty: hasChanges } })
    );
  }, [effectiveTabId, hasChanges]);

  useEffect(() => {
    const ed = editorRef.current;
    const ln = Number(initialLine);
    if (ed && Number.isFinite(ln) && ln > 0) {
      ed.revealLineInCenter?.(ln);
      ed.setPosition?.({ lineNumber: ln, column: 1 });
    }
  }, [initialLine]);

  /**
   * Saves the current content state by invoking the onSave callback if provided.
   */
  const handleFormat = useCallback(() => {
    const language = getLanguage(lang);
    if (language === 'json') {
      try {
        const formatted = JSON.stringify(JSON.parse(content), null, 2);
        handleEditorChange(formatted, { immediate: true });
        setRunStatus({ ok: true, text: 'Formatted JSON' });
      } catch (err) {
        setRunStatus({ ok: false, text: `JSON error: ${err.message}` });
      }
      return;
    }
    if (language === 'pixoscript' || language === 'lua') {
      let indent = 0;
      const formatted = (content || '')
        .split(/\r?\n/)
        .map(raw => {
          const line = raw.trim();
          if (!line) return '';
          if (/^(?:end|else|elseif|until)\b/.test(line)) indent = Math.max(0, indent - 1);
          const out = `${'  '.repeat(indent)}${line}`;
          if (
            /^(?:function\b|local\s+function\b|if\b.*\bthen\s*$|for\b.*\bdo\s*$|while\b.*\bdo\s*$|else\b|elseif\b.*\bthen\s*$|repeat\b)/.test(
              line
            )
          ) {
            indent += 1;
          }
          return out;
        })
        .join('\n');
      handleEditorChange(formatted, { immediate: true });
      setRunStatus({ ok: true, text: 'Formatted PixoScript' });
      return;
    }
    const ed = editorRef.current;
    ed?.getAction?.('editor.action.formatDocument')?.run?.();
  }, [content, lang, getLanguage, handleEditorChange]);

  const handleRunCheck = useCallback(() => {
    const language = getLanguage(lang);
    if (language === 'json') {
      try {
        JSON.parse(content || '{}');
        setRunStatus({ ok: true, text: 'Valid JSON' });
      } catch (err) {
        setRunStatus({ ok: false, text: `JSON error: ${err.message}` });
      }
      return;
    }
    if (language !== 'pixoscript' && language !== 'lua') {
      setRunStatus({ ok: true, text: `Editing ${language.toUpperCase()} document` });
      return;
    }
    runLint(content, editorRef.current, monacoRef.current);
    const diags = lintPixoScript(content || '');
    const errs = diags.filter(d => d.severity === 'error');
    if (errs.length > 0) {
      setRunStatus({ ok: false, text: `Line ${errs[0].line}: ${errs[0].message}` });
    } else if (diags.length > 0) {
      setRunStatus({
        ok: true,
        text: `Checked (${diags.length} warning${diags.length > 1 ? 's' : ''})`,
      });
    } else {
      setRunStatus({ ok: true, text: 'Script syntax & APIs verified' });
    }
  }, [content, lang, getLanguage, runLint]);

  const saveChanges = useCallback(async () => {
    if (onSave) {
      try {
        await onSave(content);
        setHasChanges(false);
        setRunStatus({ ok: true, text: 'Saved' });
        toast.success(documentPath ? `Saved ${documentPath}` : 'Saved script');
      } catch (err) {
        console.error('Save failed:', err);
        setRunStatus({ ok: false, text: `Save failed: ${err?.message || err}` });
      }
    } else {
      console.warn('ScriptEditor: No onSave callback provided');
    }
  }, [content, onSave, documentPath, toast]);

  // Save via shell command (Ctrl+S). Listens for 'px:shell-save' dispatched by
  // the shell's command system, instead of a rogue window-level listener.
  // Only saves when the event targets this tab (detail.tabId matches the
  // tabId prop) and there are actual unsaved changes — an empty document
  // that was never touched has hasChanges === false, so it is never written.
  useShellSave(effectiveTabId, () => (hasChanges ? saveChanges() : undefined));

  return (
    <div className="script-editor">
      <div className="script-editor__shell">
        {(isPixoScript || modeScriptMatch) && (
          <div className="script-editor__header">
            <div className="script-editor__header-group">
              {isPixoScript && (
                <div
                  role="group"
                  aria-label="Script editor mode"
                  className="script-editor__mode-tabs"
                >
                  {[
                    { id: 'code', label: 'Code' },
                    { id: 'visual', label: 'Visual' },
                    { id: 'split', label: 'Split' },
                  ].map(m => (
                    <Button
                      key={m.id}
                      variant={viewMode === m.id ? 'primary' : 'ghost'}
                      size="xs"
                      onClick={() => setViewMode(m.id)}
                    >
                      {m.label}
                    </Button>
                  ))}
                </div>
              )}
              {modeScriptMatch && (
                <>
                  <span>
                    Mode: <strong>{modeScriptMatch[1]}</strong>
                  </span>
                  {onOpenAsset &&
                    ['setup.pxs', 'update.pxs', 'mode.json'].map(sibling => (
                      <Button
                        key={sibling}
                        size="xs"
                        variant={modeScriptMatch[2].toLowerCase() === sibling ? 'primary' : 'ghost'}
                        onClick={() =>
                          onOpenAsset(`modes/${modeScriptMatch[1]}/${sibling}`, { openRaw: true })
                        }
                      >
                        {sibling}
                      </Button>
                    ))}
                </>
              )}
            </div>
            {modeScriptMatch && onOpenMode && (
              <Button size="xs" variant="primary" onClick={() => onOpenMode(modeScriptMatch[1])}>
                Open in Mode Studio
              </Button>
            )}
          </div>
        )}
        <div className="script-editor__workspace">
          {isPixoScript && (viewMode === 'visual' || viewMode === 'split') && (
            <div className={`script-editor__visual-pane${viewMode === 'split' ? ' is-split' : ''}`}>
              <VisualEventBuilder content={content} onChangeCode={handleEditorChange} />
            </div>
          )}
          {(!isPixoScript || viewMode !== 'visual') && (
            <div className="script-editor__code-pane">
              {/* Display-only placeholder: Monaco has no placeholder prop, so the
                  hint is an overlay shown only when the document is empty. It is
                  never part of editor state, so it can never be saved. */}
              {content === '' && (
                <div className="script-editor__placeholder">
                  {EMPTY_PLACEHOLDERS[lang] || '-- Start writing PixoScript… (Ctrl+S to save)'}
                </div>
              )}
              <Editor
                theme={getMonacoTheme(editorThemeMode)}
                height="100%"
                value={content}
                language={lang}
                onChange={handleEditorChange}
                onMount={handleEditorMount}
                loading={<div className="script-editor__loading">Loading editor…</div>}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  wordWrap: 'on',
                  automaticLayout: true,
                  quickSuggestions: true,
                  suggestOnTriggerCharacters: true,
                  parameterHints: { enabled: true },
                }}
              />
            </div>
          )}
        </div>
        <div className="script-editor__footer">
          <Button variant="primary" size="sm" onClick={saveChanges} disabled={!hasChanges}>
            {hasChanges ? 'Save Changes *' : 'Save Changes'}
          </Button>
          <Button variant="ghost" size="sm" onClick={handleFormat} title="Format code indentation">
            Format
          </Button>
          {(lang === 'pixoscript' || lang === 'lua' || lang === 'json') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleRunCheck}
              title="Run syntax & API check"
            >
              ▶ Run Check
            </Button>
          )}
          {hasChanges && (
            <span className="script-editor__status-muted">Unsaved changes (Ctrl+S)</span>
          )}
          {runStatus && (
            <span
              role="status"
              className={`script-editor__run-status${runStatus.ok ? ' is-ok' : ' is-error'}`}
            >
              {runStatus.text}
            </span>
          )}
          {(lang === 'pixoscript' || lang === 'lua') && (
            <FlagQuickInsert
              content={content}
              onInsert={snippet => {
                const ed = editorRef.current;
                if (ed && typeof ed.trigger === 'function') {
                  ed.trigger('keyboard', 'type', { text: snippet });
                } else {
                  handleEditorChange(`${content}${content.endsWith('\n') ? '' : '\n'}${snippet}`, {
                    immediate: true,
                  });
                }
              }}
            />
          )}
          {/* (UX Phase 2) Live validation pill (finding A5.1/A5.2) — the
              manual "click to validate" ritual is replaced by continuous
              linting; the pill reflects the current marker counts. */}
          <span className="script-editor__footer-right">
            <Badge color="blue">{lang}</Badge>
            {(lang === 'pixoscript' || lang === 'lua') && diagCounts.errors > 0 && (
              <Badge color="red">
                {diagCounts.errors} error{diagCounts.errors === 1 ? '' : 's'}
              </Badge>
            )}
            {(lang === 'pixoscript' || lang === 'lua') && diagCounts.warnings > 0 && (
              <Badge color="yellow">
                {diagCounts.warnings} warning{diagCounts.warnings === 1 ? '' : 's'}
              </Badge>
            )}
            {(lang === 'pixoscript' || lang === 'lua') &&
              diagCounts.errors === 0 &&
              diagCounts.warnings === 0 && <Badge color="green">✓ clean</Badge>}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * @param {{ content: string, onInsert: Function }} props - Component props.
 * @returns {JSX.Element}
 */
function FlagQuickInsert({ content, onInsert }) {
  const flags = useMemo(() => {
    const found = new Set();
    const re = /pixos\.(?:set_flag|get_flag|has_flag)\(["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(content || '')) !== null) found.add(m[1]);
    return Array.from(found);
  }, [content]);

  return (
    <select
      aria-label="Insert PixoScript snippet or flag"
      className="script-editor__snippet-select ps-input"
      value=""
      onChange={e => {
        if (e.target.value) onInsert(e.target.value);
      }}
    >
      <option value="">Insert Preset / Hook / API…</option>
      <optgroup label="Behavior Presets (.pxs)">
        {BEHAVIOR_PRESETS.map(p => (
          <option key={p.id} value={p.buildSource()}>
            [{p.category}] {p.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Lifecycle Hooks">
        <option value={'function onStart()\n  -- runs when scene starts\nend\n'}>onStart()</option>
        <option value={'function onUpdate(dt)\n  -- runs every frame\nend\n'}>onUpdate(dt)</option>
        <option value={'function onInteract(actor)\n  -- runs on player interaction\nend\n'}>
          onInteract(actor)
        </option>
        <option value={'function onEnter(zone)\n  -- runs when entering trigger\nend\n'}>
          onEnter(zone)
        </option>
      </optgroup>
      <optgroup label="World, Entities & Cutscenes">
        <option value='pixos.sprite_dialogue("npc", "Hello!")'>
          pixos.sprite_dialogue(id, text)
        </option>
        <option value='pixos.move_sprite("hero", 0, 0, 0)'>pixos.move_sprite(id, x, y, z)</option>
        <option value='pixos.load_zone("maps/main/map.json")'>pixos.load_zone(mapPath)</option>
        <option value='pixos.play_cutscene("cutscenes/intro.pxc")'>
          pixos.play_cutscene(path)
        </option>
      </optgroup>
      <optgroup label="Menus, Flags & Audio">
        <option value='pixos.open_menu("pause")'>pixos.open_menu(menuId)</option>
        <option value='pixos.toast("Item acquired!", { duration = 2000 })'>
          pixos.toast(text, opts)
        </option>
        <option value='pixos.set_flag("flag_name", true)'>pixos.set_flag(key, val)</option>
        <option value='pixos.has_flag("flag_name")'>pixos.has_flag(key)</option>
        <option value='pixos.has_item("potion", 1)'>pixos.has_item(itemId, qty)</option>
        <option value='pixos.play_sfx("audio/sfx.wav")'>pixos.play_sfx(path)</option>
        <option value='pixos.play_bgm("audio/theme.ogg")'>pixos.play_bgm(path)</option>
        <option value="pixos.stop_bgm()">pixos.stop_bgm()</option>
      </optgroup>
      <optgroup label="Camera, Atmosphere & VFX">
        <option value='pixos.camera_focus("hero", 400)'>pixos.camera_focus(target, ms)</option>
        <option value="pixos.screen_shake(0.35, 300)">pixos.screen_shake(intensity, ms)</option>
        <option value='pixos.set_atmosphere_preset("sunset")'>
          pixos.set_atmosphere_preset(preset)
        </option>
        <option value='pixos.flash_screen("#ffffff", 220)'>pixos.flash_screen(color, ms)</option>
        <option value='pixos.play_pixel_vfx("sparkle", { count = 24 })'>
          pixos.play_pixel_vfx(preset, opts)
        </option>
        <option value="pixos.hit_stop(120)">pixos.hit_stop(ms)</option>
        <option value="pixos.set_time_scale(0.35, 600)">pixos.set_time_scale(scale, ms)</option>
      </optgroup>
      {flags.length > 0 && (
        <optgroup label="Detected Flags">
          {flags.map(f => (
            <option key={f} value={`pixos.has_flag("${f}")`}>
              Flag: {f}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

export default ScriptEditor;
