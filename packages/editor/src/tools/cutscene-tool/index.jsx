/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Cutscene Tool
 * The CutsceneTool allows authors to construct simple scripted
 * sequences for storytelling. A cutscene consists of an ordered
 * list of events such as dialogue lines, waits, or actions.
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { debug } from '../../shared/debugLogger.js';
import { Video } from 'lucide-react';
import { Button, Message, Nav } from '@pixospritz/ui';
import Editor, { loader } from '@monaco-editor/react';

// Import Monaco with pre-configured web workers
import { monaco } from '../../monacoSetup.js';
import { getMonacoTheme, registerAllEditorLanguages } from '../../shared/monacoLanguages.js';
import { parsePxcScript } from 'pixospritz-core/engine/core/cutscene/PxcParser.js';
import CutscenePlayer from './CutscenePlayer';
import CutsceneTimelinePanel from './CutsceneTimelinePanel.jsx';
import CutsceneStageHeader from './CutsceneStageHeader.jsx';
import CutsceneQuickInsertDrawer from './CutsceneQuickInsertDrawer.jsx';
import FlowView from './FlowView.jsx';
import StoryboardEditor from './StoryboardEditor.jsx';
import { exportSubtitlesSrt, exportSubtitlesVtt } from './model/subtitleExport.js';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';
import './CutsceneTool.css';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useToast } from '../../shared/components/Toast.jsx';
import {
  parsePxcToVisualEvents as parseDSLToEvents,
  serializeVisualEventsToPxc as serializeEvents,
} from './model/pxcAdapter.js';

// Configure Monaco to use local bundle
loader.config({ monaco });

// Register all custom languages and unified themes
registerAllEditorLanguages(monaco);

/**
 * @param {{ content: string, documentPath?: string, onSave: Function, assets?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function CutsceneTool({
  content,
  documentPath = null,
  onSave,
  assets = [],
  packageFiles = [],
  fileExtension = '.pxc',
  assetLoader,
  liveMapData = null,
  liveMapName = null,
  onSelectLiveMap = null,
  onOpenAsset = null,
  onRegisterUndoHandler = null,
}) {
  const [resolvedLiveMap, setResolvedLiveMap] = useState(liveMapData);
  const [resolvedLiveMapName, setResolvedLiveMapName] = useState(liveMapName);
  useEffect(() => {
    if (liveMapData) {
      setResolvedLiveMap(liveMapData);
      setResolvedLiveMapName(liveMapData.name || liveMapData.id || liveMapName);
    } else if (typeof onSelectLiveMap === 'function') {
      let cancelled = false;
      onSelectLiveMap(liveMapName || null).then(bundle => {
        if (!cancelled && bundle) {
          setResolvedLiveMap(bundle);
          setResolvedLiveMapName(bundle.name || bundle.id || liveMapName);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [liveMapData, liveMapName, onSelectLiveMap]);
  const toast = useToast();
  const [events, setEvents] = useState([
    { type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} },
  ]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(null);

  const {
    index: historyIndex,
    entries: history,
    canUndo,
    canRedo,
    commit: commitHistory,
    reset: resetHistory,
    undo: historyUndo,
    redo: historyRedo,
  } = useUndoHistory([{ type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} }], {
    maxHistory: 60,
    debounceMs: 350,
  });

  const [speed, setSpeed] = useState(60);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [editorMode, setEditorMode] = useState('visual');
  const [editorThemeMode, setEditorThemeMode] = useState(() =>
    getMonacoTheme(
      typeof document !== 'undefined' &&
        document.documentElement.getAttribute('data-theme') === 'light'
        ? 'light'
        : 'dark'
    )
  );
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
      return undefined;
    const syncTheme = () => {
      setEditorThemeMode(
        getMonacoTheme(
          document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
        )
      );
    };
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  const [textContent, setTextContent] = useState('');
  const [selectedEventIndex, setSelectedEventIndex] = useState(null);
  const [exportAspect, setExportAspect] = useState('free');
  const [exportFormat, setExportFormat] = useState('auto');
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(null);
  const [splitRatio, setSplitRatio] = useState(74);
  const [stageMaximized, setStageMaximized] = useState(false);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const containerRef = useRef(null);
  const cutscenePlayerRef = useRef(null);
  const initialLoadDone = useRef(false);
  const exportResetTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (exportResetTimerRef.current) {
        clearTimeout(exportResetTimerRef.current);
        exportResetTimerRef.current = null;
      }
    },
    []
  );

  const handleSplitMouseDown = useCallback(e => {
    e.preventDefault();
    setIsDraggingSplit(true);
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;

    const handleMouseMove = e => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const percentage = (x / rect.width) * 100;
      setSplitRatio(Math.max(30, Math.min(88, percentage)));
    };

    const handleMouseUp = () => setIsDraggingSplit(false);

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplit]);

  const handleExportVideo = useCallback(async () => {
    if (!cutscenePlayerRef.current) return;

    setIsExporting(true);
    setExportProgress({ status: 'starting', progress: 0 });

    try {
      const result = await cutscenePlayerRef.current.exportVideo({
        aspect: exportAspect === 'free' ? '16:9' : exportAspect,
        format: exportFormat,
      });
      if (result?.success) {
        setExportProgress({ status: 'complete', progress: 100 });
        if (exportResetTimerRef.current) clearTimeout(exportResetTimerRef.current);
        exportResetTimerRef.current = setTimeout(() => {
          exportResetTimerRef.current = null;
          setIsExporting(false);
          setExportProgress(null);
        }, 2000);
      } else {
        setError('Export failed: ' + (result?.error || 'Unknown error'));
        setIsExporting(false);
        setExportProgress(null);
      }
    } catch (err) {
      setError('Export failed: ' + err.message);
      setIsExporting(false);
      setExportProgress(null);
    }
  }, [exportAspect, exportFormat]);

  const pushHistorySnapshot = useCallback(
    (nextEvents, { debounced = false } = {}) => {
      commitHistory(nextEvents, { debounced });
      setDirty(true);
    },
    [commitHistory]
  );

  const undo = useCallback(() => {
    const prevState = historyUndo();
    if (!prevState) return;
    setEvents(prevState);
    setTextContent(serializeEvents(prevState));
    setDirty(true);
  }, [historyUndo]);

  const redo = useCallback(() => {
    const nextState = historyRedo();
    if (!nextState) return;
    setEvents(nextState);
    setTextContent(serializeEvents(nextState));
    setDirty(true);
  }, [historyRedo]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  const saveRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `cut_u_${historyIndex - i}`,
        label: `Cutscene edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `cut_r_${historyIndex + 1 + i}`,
        label: `Cutscene edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Cutscene Editor',
    canUndo,
    canRedo,
    undoLabel: canUndo ? 'Cutscene edit' : null,
    redoLabel: canRedo ? 'Cutscene edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    const isActive = () => Boolean(containerRef.current?.offsetParent);
    const offs = [];
    if (typeof onRegisterUndoHandler !== 'function') {
      offs.push(
        keymap.register('cutscene.undo', 'ctrl+z', () => undoRef.current?.(), {
          when: isActive,
          priority: 10,
        }),
        keymap.register('cutscene.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
          when: isActive,
          priority: 10,
        }),
        keymap.register('cutscene.redo-alt', 'ctrl+y', () => redoRef.current?.(), {
          when: isActive,
          priority: 10,
        })
      );
    }
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  useEffect(() => {
    const nextContent = typeof content === 'string' ? content : '';
    try {
      setTextContent(nextContent);
      let parsed;
      try {
        const obj = JSON.parse(nextContent);
        if (Array.isArray(obj)) {
          parsed = obj;
        } else if (obj.events && Array.isArray(obj.events)) {
          parsed = obj.events;
        }
      } catch {
        parsed = parseDSLToEvents(nextContent);
      }

      if (!parsed || parsed.length === 0) {
        parsed = [{ type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} }];
      }

      setEvents(parsed);
      setSelectedEventIndex(null);
      resetHistory(parsed);
      setDirty(false);
      setError(null);
      initialLoadDone.current = true;
    } catch (err) {
      console.warn('Failed to parse cutscene content', err);
      setError(`Failed to parse cutscene: ${err.message}`);
      const defaultEvents = [
        { type: 'dialogue', speaker: '', content: '', portrait: '', meta: {} },
      ];
      setEvents(defaultEvents);
      setSelectedEventIndex(null);
      resetHistory(defaultEvents);
      setDirty(false);
      initialLoadDone.current = true;
    }
  }, [documentPath, content, resetHistory]);

  const portraitOptions = useMemo(() => {
    const seen = new Set();
    const opts = [];
    const isPortraitImage = p =>
      /\.(png|gif|jpg|jpeg|webp)$/i.test(p) &&
      (/(portrait|sprite|character|face)/i.test(p) || !/(tileset|atlas|backdrop|bg_|sky)/i.test(p));
    for (const a of assets || []) {
      const val = a?.path || a?.name || '';
      if (!val || !isPortraitImage(val) || seen.has(val)) continue;
      seen.add(val);
      opts.push({ label: a.path ? `${a.name} (${a.path})` : a.name, value: val });
    }
    for (const p of packageFiles || []) {
      if (!p || !isPortraitImage(p) || seen.has(p)) continue;
      seen.add(p);
      opts.push({ label: p, value: p });
    }
    return opts.sort((a, b) => a.label.localeCompare(b.label));
  }, [assets, packageFiles]);

  const vfxFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.(vfx\.json|pxfx)$/i.test(p)).sort(),
    [packageFiles]
  );
  const scriptFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.pxs$/i.test(p)).sort(),
    [packageFiles]
  );
  const audioFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.(ogg|wav|mp3)$/i.test(p)).sort(),
    [packageFiles]
  );
  const mapIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^maps\/[^/]+\/map\.json$/i.test(p))
        .map(p => p.replace(/^maps\//i, '').replace(/\/map\.json$/i, ''))
        .sort(),
    [packageFiles]
  );

  const handleSelectEvent = useCallback(idx => {
    setSelectedEventIndex(idx);
    if (idx !== null && idx !== undefined) {
      cutscenePlayerRef.current?.scrubToEvent?.(idx);
    }
  }, []);

  const handleStepEvent = useCallback(
    delta => {
      if (!events.length) return;
      const cur = selectedEventIndex ?? -1;
      const next = Math.max(0, Math.min(events.length - 1, cur + delta));
      handleSelectEvent(next);
    },
    [events.length, selectedEventIndex, handleSelectEvent]
  );

  const handleSwitchZone = useCallback(
    async zoneId => {
      if (!zoneId || typeof onSelectLiveMap !== 'function') return;
      try {
        const bundle = await onSelectLiveMap(zoneId);
        if (bundle) {
          setResolvedLiveMap(bundle);
          setResolvedLiveMapName(bundle.name || bundle.id || zoneId);
        }
      } catch {
        /* ignore missing zone map */
      }
    },
    [onSelectLiveMap]
  );

  const insertTemplate = useCallback(
    template => {
      const parsedInserted = parseDSLToEvents(template);
      const toInsert =
        parsedInserted.length > 0
          ? parsedInserted
          : [{ type: 'action', command: template, speaker: '', content: '' }];

      if (editorMode === 'text') {
        const newText = textContent + (textContent.endsWith('\n') ? '' : '\n') + template + '\n';
        setTextContent(newText);
        try {
          const parsed = parseDSLToEvents(newText);
          setEvents(parsed);
          pushHistorySnapshot(parsed);
          setSelectedEventIndex(Math.max(0, parsed.length - 1));
        } catch (err) {
          console.warn('Parse error:', err);
        }
        return;
      }

      const insertAt =
        selectedEventIndex !== null && selectedEventIndex >= 0 && selectedEventIndex < events.length
          ? selectedEventIndex + 1
          : events.length;
      const next = [...events.slice(0, insertAt), ...toInsert, ...events.slice(insertAt)];
      const serialized = serializeEvents(next);
      setEvents(next);
      setTextContent(serialized);
      pushHistorySnapshot(next);
      const targetIdx = insertAt + toInsert.length - 1;
      setSelectedEventIndex(targetIdx);
      cutscenePlayerRef.current?.scrubToEvent?.(targetIdx);
    },
    [editorMode, textContent, events, selectedEventIndex, pushHistorySnapshot]
  );

  const selectedEvent =
    selectedEventIndex !== null && selectedEventIndex >= 0 && selectedEventIndex < events.length
      ? events[selectedEventIndex]
      : null;

  const updateSelectedDirective = useCallback(
    nextCommand => {
      if (
        selectedEventIndex === null ||
        selectedEventIndex < 0 ||
        selectedEventIndex >= events.length
      ) {
        insertTemplate(nextCommand);
        return;
      }
      const parsedReplacement = parseDSLToEvents(nextCommand);
      const replacement = parsedReplacement[0] || {
        type: 'action',
        command: nextCommand,
        speaker: '',
        content: '',
      };
      const next = events.map((ev, idx) => (idx === selectedEventIndex ? replacement : ev));
      const serialized = serializeEvents(next);
      setEvents(next);
      setTextContent(serialized);
      pushHistorySnapshot(next);
      cutscenePlayerRef.current?.scrubToEvent?.(selectedEventIndex);
    },
    [events, selectedEventIndex, insertTemplate, pushHistorySnapshot]
  );

  const handleDuplicateEvent = useCallback(
    idx => {
      if (idx < 0 || idx >= events.length) return;
      const copy = structuredClone(events[idx]);
      const next = [...events.slice(0, idx + 1), copy, ...events.slice(idx + 1)];
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
      setSelectedEventIndex(idx + 1);
      cutscenePlayerRef.current?.scrubToEvent?.(idx + 1);
    },
    [events, pushHistorySnapshot]
  );

  const handleDeleteEvent = useCallback(
    idx => {
      if (idx < 0 || idx >= events.length || events.length <= 1) return;
      const next = events.filter((_, i) => i !== idx);
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
      const nextIdx = Math.max(0, Math.min(idx, next.length - 1));
      setSelectedEventIndex(nextIdx);
      cutscenePlayerRef.current?.scrubToEvent?.(nextIdx);
    },
    [events, pushHistorySnapshot]
  );

  const handleMoveEvent = useCallback(
    (idx, delta) => {
      const target = idx + delta;
      if (idx < 0 || idx >= events.length || target < 0 || target >= events.length) return;
      const next = [...events];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      setEvents(next);
      setTextContent(serializeEvents(next));
      pushHistorySnapshot(next);
      setSelectedEventIndex(target);
      cutscenePlayerRef.current?.scrubToEvent?.(target);
    },
    [events, pushHistorySnapshot]
  );

  const scriptText = useMemo(() => {
    return editorMode === 'text' ? textContent : serializeEvents(events);
  }, [events, textContent, editorMode]);

  const timelineAstEvents = useMemo(() => {
    try {
      return parsePxcScript(scriptText || '') || [];
    } catch {
      return [];
    }
  }, [scriptText]);

  const handleExportSubtitles = useCallback(
    kind => {
      const contentOut =
        kind === 'vtt'
          ? exportSubtitlesVtt(timelineAstEvents, { charsPerSec: speed })
          : exportSubtitlesSrt(timelineAstEvents, { charsPerSec: speed });
      const mime = kind === 'vtt' ? 'text/vtt;charset=utf-8' : 'application/x-subrip;charset=utf-8';
      const baseName =
        (documentPath || 'cutscene')
          .split('/')
          .pop()
          ?.replace(/\.[^.]+$/, '') || 'cutscene';
      downloadBlob(new Blob([contentOut], { type: mime }), `${baseName}.${kind}`, {
        revokeMs: 15000,
      });
      toast.success(`Exported ${baseName}.${kind}`);
    },
    [timelineAstEvents, speed, documentPath, toast]
  );

  const handleSave = useCallback(async () => {
    if (onSave) {
      if (fileExtension === '.pxc') {
        const dslScript = editorMode === 'text' ? textContent : serializeEvents(events);
        await onSave(dslScript);
      } else {
        const eventsToSave = editorMode === 'text' ? parseDSLToEvents(textContent) : events;
        await onSave(eventsToSave);
      }
      setDirty(false);
      toast.success(documentPath ? `Saved ${documentPath}` : 'Saved cutscene');
    } else {
      debug('CutsceneTool', 'Cutscene saved:', JSON.stringify(events, null, 2));
    }
  }, [onSave, fileExtension, editorMode, textContent, events, documentPath, toast]);

  saveRef.current = handleSave;

  useShellSave(documentPath, () => (dirty ? handleSave() : undefined), { dirty });

  const exportFillClass =
    exportProgress?.status === 'complete'
      ? 'cutscene-tool__export-fill cutscene-tool__export-fill--complete'
      : exportProgress?.status === 'error'
        ? 'cutscene-tool__export-fill cutscene-tool__export-fill--error'
        : 'cutscene-tool__export-fill';

  return (
    <div className="cutscene-tool">
      {error && (
        <div className="cutscene-tool__error">
          <Message type="error" description={error} closable onClose={() => setError(null)} />
        </div>
      )}

      <div
        ref={containerRef}
        className={`cutscene-tool__split${stageMaximized ? ' is-stage-maximized' : ''}`}
      >
        <div
          className="cutscene-tool__pane cutscene-tool__pane--stage"
          style={{ flex: stageMaximized ? '1 1 100%' : `0 0 ${splitRatio}%` }}
        >
          <CutsceneStageHeader
            mapIds={mapIds}
            onSelectLiveMap={onSelectLiveMap}
            resolvedLiveMap={resolvedLiveMap}
            resolvedLiveMapName={resolvedLiveMapName}
            setResolvedLiveMap={setResolvedLiveMap}
            setResolvedLiveMapName={setResolvedLiveMapName}
            speed={speed}
            setSpeed={setSpeed}
            autoAdvance={autoAdvance}
            setAutoAdvance={setAutoAdvance}
            exportAspect={exportAspect}
            setExportAspect={setExportAspect}
            exportFormat={exportFormat}
            setExportFormat={setExportFormat}
            isExporting={isExporting}
            exportProgress={exportProgress}
            showSafeZones={showSafeZones}
            setShowSafeZones={setShowSafeZones}
            handleExportSubtitles={handleExportSubtitles}
            handleExportVideo={handleExportVideo}
            stageMaximized={stageMaximized}
            setStageMaximized={setStageMaximized}
          />

          <div className="cutscene-tool__stage-wrap">
            <div className="cutscene-tool__stage-aspect" data-aspect={exportAspect}>
              <CutscenePlayer
                ref={cutscenePlayerRef}
                documentPath={documentPath}
                scriptText={scriptText}
                speed={speed}
                autoAdvance={autoAdvance}
                assetLoader={assetLoader}
                onExportProgress={setExportProgress}
                liveMapData={resolvedLiveMap}
                liveMapName={resolvedLiveMapName}
                onInsertDirective={insertTemplate}
                onUpdateSelectedDirective={updateSelectedDirective}
                selectedEvent={selectedEvent}
                onActiveEventChange={setSelectedEventIndex}
                onSwitchZone={handleSwitchZone}
                onStepEvent={handleStepEvent}
                showSafeZones={showSafeZones}
                exportAspect={exportAspect}
                vfxFiles={vfxFiles}
              />
            </div>

            {isExporting && exportProgress && (
              <div className="cutscene-tool__export-overlay">
                <div className="cutscene-tool__export-row">
                  <span className="ps-row-xs">
                    <Video size={13} aria-hidden="true" />
                    {exportProgress.status === 'complete'
                      ? 'Export Complete!'
                      : 'Exporting Video...'}
                  </span>
                  <span>{exportProgress.progress || 0}%</span>
                </div>

                <div className="cutscene-tool__export-track">
                  <div
                    className={exportFillClass}
                    style={{ width: `${exportProgress.progress || 0}%` }}
                  />
                </div>

                {exportProgress.message && (
                  <div className="cutscene-tool__export-msg">{exportProgress.message}</div>
                )}
              </div>
            )}
          </div>

          <CutsceneTimelinePanel
            events={timelineAstEvents}
            charsPerSec={speed}
            selectedEventIndex={selectedEventIndex}
            onSelectEvent={handleSelectEvent}
            onDuplicateEvent={handleDuplicateEvent}
            onDeleteEvent={handleDeleteEvent}
            onMoveEvent={handleMoveEvent}
            onInsertDirective={insertTemplate}
          />
        </div>

        {!stageMaximized && (
          <div
            className={`split-divider cutscene-tool__divider ${isDraggingSplit ? 'cutscene-tool__divider--active' : ''}`}
            onMouseDown={handleSplitMouseDown}
          >
            <div className="split-handle cutscene-tool__divider-handle" />
          </div>
        )}

        {!stageMaximized && (
          <div
            className="editor-panel cutscene-tool__pane cutscene-tool__pane--editor"
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && ['s', 'k', 'p', 't'].includes(e.key.toLowerCase())) {
                return;
              }
              e.stopPropagation();
            }}
            onKeyUp={e => e.stopPropagation()}
          >
            <div className="cutscene-tool__pane-header">
              <h4 className="cutscene-tool__pane-title">
                {editorMode === 'visual'
                  ? 'Storyboard Director'
                  : editorMode === 'flow'
                    ? 'Branching Flow'
                    : 'SpritzCut DSL'}
              </h4>
              <Nav
                appearance="subtle"
                activeKey={editorMode}
                onSelect={setEditorMode}
                className="cutscene-tool__mode-nav"
              >
                <Nav.Item eventKey="visual" className="cutscene-tool__mode-item">
                  Visual
                </Nav.Item>
                <Nav.Item eventKey="flow" className="cutscene-tool__mode-item">
                  Flow
                </Nav.Item>
                <Nav.Item eventKey="text" className="cutscene-tool__mode-item">
                  Code
                </Nav.Item>
              </Nav>
            </div>

            <CutsceneQuickInsertDrawer
              insertTemplate={insertTemplate}
              vfxFiles={vfxFiles}
              scriptFiles={scriptFiles}
              audioFiles={audioFiles}
              mapIds={mapIds}
              resolvedLiveMap={resolvedLiveMap}
              onOpenAsset={onOpenAsset}
            />

            <div className="cutscene-tool__body">
              {editorMode === 'text' && (
                <div className="cutscene-tool__monaco-wrap">
                  <Editor
                    theme={editorThemeMode}
                    height="100%"
                    value={textContent}
                    language="spritzcut"
                    onChange={value => {
                      const nextText = value || '';
                      setTextContent(nextText);
                      setDirty(true);
                      try {
                        const parsed = parseDSLToEvents(nextText);
                        setEvents(parsed);
                        pushHistorySnapshot(parsed, { debounced: true });
                      } catch (err) {
                        console.warn('Parse error:', err);
                      }
                    }}
                    loading={<div className="cutscene-tool__monaco-loading">Loading editor...</div>}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 12,
                      lineNumbers: 'on',
                      scrollBeyondLastLine: false,
                      wordWrap: 'on',
                      automaticLayout: true,
                      padding: { top: 8 },
                    }}
                  />
                </div>
              )}

              {editorMode === 'visual' && (
                <div className="cutscene-tool__editor-slot">
                  <StoryboardEditor
                    events={events}
                    setEvents={setEvents}
                    setTextContent={setTextContent}
                    serializeEvents={serializeEvents}
                    pushHistorySnapshot={pushHistorySnapshot}
                    portraitOptions={portraitOptions}
                    selectedIndex={selectedEventIndex}
                    onSelectEvent={handleSelectEvent}
                    onPreviewTransition={(effect, dir, dur) =>
                      cutscenePlayerRef.current?.previewTransition?.(effect, dir, dur)
                    }
                    onCaptureStageCamera={() => cutscenePlayerRef.current?.getCutsceneCamera?.()}
                  />
                </div>
              )}

              {editorMode === 'flow' && (
                <div className="cutscene-tool__editor-slot">
                  <FlowView
                    events={events}
                    selectedIndex={selectedEventIndex}
                    onSelectEvent={handleSelectEvent}
                  />
                </div>
              )}

              <div className="cutscene-tool__footer">
                <Button
                  variant="primary"
                  size="sm"
                  className="cutscene-tool__save-btn"
                  onClick={handleSave}
                >
                  Save
                </Button>
                {typeof onRegisterUndoHandler !== 'function' && (
                  <>
                    <Button variant="secondary" size="sm" onClick={undo} disabled={!canUndo}>
                      Undo
                    </Button>
                    <Button variant="secondary" size="sm" onClick={redo} disabled={!canRedo}>
                      Redo
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CutsceneTool;
