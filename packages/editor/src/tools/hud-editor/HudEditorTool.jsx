/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – HUD & UI Theme Studio
 * ---------------------------------------------------------------
 * First-class studio editor for `manifest.json -> theme` and
 * `manifest.json -> hud` (ornate framing, presets, colors, bars,
 * typography, padding, anchor positions, scaling & zone themes).
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_HUD_LAYOUT,
  DEFAULT_HUD_THEME,
  HUD_THEME_PRESETS,
  resolveHudLayout,
  stripThemePresetMeta,
} from '@pixospritz/ui/runtime';
import { Button, ShellInspectorPortal } from '@pixospritz/ui';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import ThemeControlsPanel from './ThemeControlsPanel.jsx';
import HudLayoutPanel from './HudLayoutPanel.jsx';
import HudMobileControllerPanel, { DEFAULT_TOUCH_CONFIG } from './HudMobileControllerPanel.jsx';
import HudStagePreview from './HudStagePreview.jsx';
import './hud-editor.css';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';

const LazyMenuEditor = lazy(() => import('../menu-editor/MenuEditor.jsx'));
const DEFAULT_MENUS_JSON = JSON.stringify(
  {
    menus: {
      main: {
        title: 'Main Menu',
        items: [{ id: 'start', label: 'Start Game', action: 'close_menu' }],
      },
    },
  },
  null,
  2
);

/**
 * @param {{ manifest?: Record<string, any>, onSaveManifest?: Function, onSaveUiTheme?: Function, tabId?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function HudEditorTool({
  manifest = null,
  onSaveManifest = null,
  onSaveUiTheme = null,
  readPackageText = null,
  onSaveMenus = null,
  initialSection = 'hud',
  tabId = 'hud-editor',
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const [liveManifest, setLiveManifest] = useState(manifest);
  const resolveInitialTouch = m => ({
    ...DEFAULT_TOUCH_CONFIG,
    ...(m?.hud?.touchControls || m?.controls?.touch || {}),
  });
  const history = useUndoHistory(
    {
      theme: stripThemePresetMeta(manifest?.theme),
      hud: resolveHudLayout(manifest?.hud),
      touch: resolveInitialTouch(manifest),
    },
    { debounceMs: 250 }
  );
  const themeDraft = history.current.theme;
  const hudDraft = history.current.hud;
  const touchDraft = history.current.touch || DEFAULT_TOUCH_CONFIG;
  const [studioSection, setStudioSection] = useState(initialSection === 'menus' ? 'menus' : 'hud');
  const [menuContent, setMenuContent] = useState(DEFAULT_MENUS_JSON);
  const [menuLoaded, setMenuLoaded] = useState(false);
  const [inspectorTab, setInspectorTab] = useState('theme');
  const [showControllerPreview, setShowControllerPreview] = useState(false);

  useEffect(() => {
    const onSectionSwitch = e => {
      const next = e?.detail?.section;
      if (next === 'hud' || next === 'menus') setStudioSection(next);
    };
    document.addEventListener('px:hud-studio-section', onSectionSwitch);
    return () => document.removeEventListener('px:hud-studio-section', onSectionSwitch);
  }, []);

  useEffect(() => {
    if (studioSection !== 'menus' || menuLoaded || typeof readPackageText !== 'function') return;
    let cancelled = false;
    Promise.resolve(readPackageText('menus.json'))
      .then(txt => txt || readPackageText('menu.json'))
      .then(txt => {
        if (!cancelled && txt) setMenuContent(txt);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setMenuLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [studioSection, menuLoaded, readPackageText]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewOverride, setPreviewOverride] = useState(null);
  const [previewZoneName, setPreviewZoneName] = useState(null);
  const [ioNotice, setIoNotice] = useState('');
  const importInputRef = useRef(null);

  const setThemeDraft = useCallback(
    next => {
      history.commit(prev => ({ ...prev, theme: next }), { debounced: true });
    },
    [history]
  );

  const setHudDraft = useCallback(
    next => {
      history.commit(prev => ({ ...prev, hud: next }), { debounced: true });
    },
    [history]
  );

  const setTouchDraft = useCallback(
    next => {
      history.commit(prev => ({ ...prev, touch: next }), { debounced: true });
    },
    [history]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'HUD & UI Studio',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'HUD/theme edit' : null,
    redoLabel: history.canRedo ? 'HUD/theme edit' : null,
    undo: () => {
      if (history.undo()) setDirty(true);
    },
    redo: () => {
      if (history.redo()) setDirty(true);
    },
  });

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    setLiveManifest(manifest);
    if (!dirtyRef.current) {
      history.reset({
        theme: stripThemePresetMeta(manifest?.theme),
        hud: resolveHudLayout(manifest?.hud),
        touch: resolveInitialTouch(manifest),
      });
      setPreviewOverride(null);
      setPreviewZoneName(null);
      setDirty(false);
    }
  }, [manifest]);

  // Keep synchronized when another tool (e.g. MenuEditor quick theme) saves manifest.json
  // without discarding unsaved local HUD edits.
  useEffect(() => {
    const onManifestUpdated = e => {
      const next = e.detail?.manifest;
      if (!next) return;
      setLiveManifest(next);
      if (!dirtyRef.current) {
        history.reset({
          theme: stripThemePresetMeta(next.theme),
          hud: resolveHudLayout(next.hud),
          touch: resolveInitialTouch(next),
        });
        setDirty(false);
      }
    };
    window.addEventListener('px:manifest-updated', onManifestUpdated);
    return () => window.removeEventListener('px:manifest-updated', onManifestUpdated);
  }, []);

  const handleSave = useCallback(async () => {
    if (!onSaveManifest) return;
    setSaving(true);
    try {
      const cleanTheme = stripThemePresetMeta(themeDraft);
      const cleanHud = { ...resolveHudLayout(hudDraft), touchControls: touchDraft };
      const baseManifest = liveManifest || {
        title: 'Untitled Game',
        version: '1.0.0',
        initialZones: ['main'],
        maps: ['main'],
        modes: ['explore'],
      };
      await onSaveManifest({
        ...baseManifest,
        theme: cleanTheme,
        hud: cleanHud,
        controls: { ...(baseManifest.controls || {}), touch: touchDraft },
      });
      if (typeof onSaveUiTheme === 'function') {
        await onSaveUiTheme({
          id: cleanTheme.preset || 'custom-theme',
          name: HUD_THEME_PRESETS[cleanTheme.preset]?.name || cleanTheme.preset || 'Custom Theme',
          ...cleanTheme,
          ...(themeDraft?.borderImage ? { borderImage: themeDraft.borderImage } : {}),
          ...(themeDraft?.nineSlice ? { nineSlice: themeDraft.nineSlice } : {}),
          ...(themeDraft?.cursorSprite ? { cursorSprite: themeDraft.cursorSprite } : {}),
          ...(themeDraft?.sfx ? { sfx: themeDraft.sfx } : {}),
        });
      }
      setDirty(false);
      const msg =
        typeof onSaveUiTheme === 'function'
          ? 'Saved HUD & theme to manifest.json and ui/theme.json'
          : 'Saved HUD & theme to manifest.json';
      setIoNotice(msg);
      toast.success(msg);
    } catch (err) {
      toast.error(`Failed to save HUD & theme: ${err?.message || err}`);
    } finally {
      setSaving(false);
    }
  }, [onSaveManifest, onSaveUiTheme, themeDraft, hudDraft, touchDraft, liveManifest, toast]);

  useEffect(() => {
    document.dispatchEvent(new CustomEvent('px:tool-dirty', { detail: { path: tabId, dirty } }));
  }, [tabId, dirty]);

  useShellSave(tabId, handleSave, { dirty });

  const handleResetAll = () => {
    history.commit({
      theme: stripThemePresetMeta(DEFAULT_HUD_THEME),
      hud: resolveHudLayout(DEFAULT_HUD_LAYOUT),
      touch: { ...DEFAULT_TOUCH_CONFIG },
    });
    setPreviewOverride(null);
    setPreviewZoneName(null);
    setDirty(true);
    setIoNotice('Reset HUD & theme draft to defaults');
    toast.info('Reset HUD & theme draft to defaults');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { theme: stripThemePresetMeta(themeDraft), hud: resolveHudLayout(hudDraft) },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    downloadBlob(blob, 'pixos-hud-theme.json');
    setIoNotice('Exported pixos-hud-theme.json');
  };

  const handleImportJson = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.theme) setThemeDraft(stripThemePresetMeta(parsed.theme));
      else if (parsed.panelBg || parsed.preset || parsed.frameStyle) {
        setThemeDraft(stripThemePresetMeta(parsed));
      }
      if (parsed.hud) setHudDraft(resolveHudLayout(parsed.hud));
      setDirty(true);
      setIoNotice(`Imported ${file.name}`);
    } catch {
      setIoNotice('Invalid JSON theme file');
    } finally {
      e.target.value = '';
    }
  };

  const activePresetLabel =
    HUD_THEME_PRESETS[themeDraft?.preset]?.name || themeDraft?.preset || 'Custom Theme';

  const stageTheme = previewOverride || themeDraft;

  return (
    <div className="ps-hud-studio">
      <header className="ps-hud-studio-header">
        <div className="ps-hud-studio-title">
          <strong>UI &amp; HUD Studio</strong>
          <div className="ps-hud-studio-mode-switch" role="group" aria-label="UI Studio section">
            <Button
              size="sm"
              variant={studioSection === 'hud' ? 'primary' : 'ghost'}
              aria-pressed={studioSection === 'hud'}
              onClick={() => setStudioSection('hud')}
            >
              HUD &amp; Theme
            </Button>
            <Button
              size="sm"
              variant={studioSection === 'menus' ? 'primary' : 'ghost'}
              aria-pressed={studioSection === 'menus'}
              onClick={() => setStudioSection('menus')}
            >
              Menus
            </Button>
          </div>
          <span className="ps-hud-studio-badge">{activePresetLabel}</span>
          {dirty && <span className="ps-hud-studio-dirty">Unsaved</span>}
          {ioNotice && <span className="ps-hud-studio-notice">{ioNotice}</span>}
        </div>
        <div className="ps-hud-studio-actions">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={handleImportJson}
          />
          <Button size="sm" variant="ghost" onClick={() => importInputRef.current?.click()}>
            Import JSON
          </Button>
          <Button size="sm" variant="ghost" onClick={handleExportJson}>
            Export JSON
          </Button>
          <Button size="sm" variant="ghost" onClick={handleResetAll}>
            Reset Defaults
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!onSaveManifest || saving}
            onClick={handleSave}
          >
            {saving ? 'Saving…' : 'Save HUD & Theme'}
          </Button>
        </div>
      </header>

      {studioSection === 'menus' ? (
        <div className="ps-hud-studio-menus-stage">
          <Suspense fallback={<div className="ps-hud-empty">Loading Menu Editor…</div>}>
            <LazyMenuEditor
              content={menuContent}
              theme={themeDraft}
              onSave={async nextMenu => {
                const serialized =
                  typeof nextMenu === 'string' ? nextMenu : JSON.stringify(nextMenu, null, 2);
                setMenuContent(serialized);
                if (typeof onSaveMenus === 'function') {
                  await onSaveMenus(serialized);
                }
              }}
              onSaveTheme={nextTheme => {
                setThemeDraft(stripThemePresetMeta(nextTheme));
                setDirty(true);
              }}
            />
          </Suspense>
        </div>
      ) : (
        <div className="ps-hud-studio-body">
          <ShellInspectorPortal title="UI & HUD Controls">
            <aside className="ps-hud-studio-sidebar">
              <div className="ps-hud-inspector-tabs" role="tablist" aria-label="HUD studio tabs">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'theme'}
                  className={`ps-hud-inspector-tab${inspectorTab === 'theme' ? ' is-active' : ''}`}
                  onClick={() => setInspectorTab('theme')}
                >
                  Theme &amp; Ornaments
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'layout'}
                  className={`ps-hud-inspector-tab${inspectorTab === 'layout' ? ' is-active' : ''}`}
                  onClick={() => setInspectorTab('layout')}
                >
                  HUD Layout &amp; Zones
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === 'mobile'}
                  className={`ps-hud-inspector-tab${inspectorTab === 'mobile' ? ' is-active' : ''}`}
                  onClick={() => {
                    setInspectorTab('mobile');
                    setShowControllerPreview(true);
                  }}
                >
                  Mobile Pad
                </button>
              </div>

              <div className="ps-hud-studio-scroll">
                {inspectorTab === 'theme' ? (
                  <ThemeControlsPanel
                    value={themeDraft}
                    onChange={next => {
                      setThemeDraft(next);
                      setPreviewOverride(null);
                      setPreviewZoneName(null);
                      setDirty(true);
                    }}
                  />
                ) : inspectorTab === 'layout' ? (
                  <HudLayoutPanel
                    layout={hudDraft}
                    availableMaps={liveManifest?.maps || []}
                    onChange={next => {
                      setHudDraft(next);
                      setDirty(true);
                    }}
                    onPreviewZoneTheme={(presetId, zoneId) => {
                      if (!presetId) {
                        setPreviewOverride(null);
                        setPreviewZoneName(null);
                      } else {
                        setPreviewOverride(stripThemePresetMeta(presetId));
                        setPreviewZoneName(zoneId);
                      }
                    }}
                  />
                ) : (
                  <HudMobileControllerPanel
                    value={touchDraft}
                    onChange={next => {
                      setTouchDraft(next);
                      setShowControllerPreview(true);
                      setDirty(true);
                    }}
                  />
                )}
              </div>
            </aside>
          </ShellInspectorPortal>

          <main className="ps-hud-studio-main" aria-label="HUD live stage preview">
            <HudStagePreview
              theme={stageTheme}
              hudLayout={hudDraft}
              touchConfig={touchDraft}
              showControllerPreview={showControllerPreview}
              onToggleControllerPreview={setShowControllerPreview}
              activeZoneLabel={previewZoneName}
            />
          </main>
        </div>
      )}
    </div>
  );
}
