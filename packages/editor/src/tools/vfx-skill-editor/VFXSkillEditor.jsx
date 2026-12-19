import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Play, Pause, RotateCcw, ExternalLink } from 'lucide-react';
import {
  DEFAULT_TRACKS,
  VFX_PRESETS,
  TIMELINE_LANES,
  compileTracksToPxc,
  parsePxcToTracks,
  parseBracketArgs,
  renderVfxPreviewFrame,
} from './vfxTimelineUtils.js';

export { compileTracksToPxc, parsePxcToTracks };
import {
  BUILTIN_VFX_DEFINITIONS,
  buildVfxArgs,
} from 'pixospritz-core/engine/core/vfx/builtinVfxDefinitions.js';
import { Button } from '@pixospritz/ui';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToast } from '../../shared/components/Toast.jsx';
import TypedArgsEditor from './TypedArgsEditor.jsx';
import VfxEffectLibraryPanel from './VfxEffectLibraryPanel.jsx';
import './VFXSkillEditor.css';

const EMPTY_FILES = [];

/**
 * @param {{ documentPath?: string, initialSkillName?: string, initialTracks?: Array<any>, initialPxcContent?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function VFXSkillEditor({
  documentPath = null,
  initialSkillName = 'Crimson Flame',
  initialTracks = null,
  initialPxcContent = '',
  initialMetadata = null,
  packageFiles = EMPTY_FILES,
  usedBy = EMPTY_FILES,
  onSave,
  onExportPxc,
  onOpenAsset = null,
  onSelectVfxFile = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const parsedPxc = useMemo(
    () => (initialPxcContent ? parsePxcToTracks(initialPxcContent) : null),
    [initialPxcContent]
  );
  const initialTracksResolved = useMemo(() => {
    if (Array.isArray(initialTracks) && initialTracks.length > 0) return initialTracks;
    if (Array.isArray(initialMetadata?.tracks) && initialMetadata.tracks.length > 0) {
      return initialMetadata.tracks;
    }
    if (parsedPxc?.tracks?.length > 0) return parsedPxc.tracks;
    return DEFAULT_TRACKS;
  }, [initialTracks, initialMetadata, parsedPxc]);

  const initialResolvedName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const vfxHistory = useUndoHistory(
    {
      skillName: initialResolvedName,
      tracks: initialTracksResolved,
    },
    { maxHistory: 40, debounceMs: 300 }
  );
  const {
    reset: resetVfxHistory,
    commit: commitVfxHistory,
    undo: undoVfxHistory,
    redo: redoVfxHistory,
  } = vfxHistory;
  const skillName = vfxHistory.current.skillName;
  const tracks = vfxHistory.current.tracks;
  const history = vfxHistory.entries;
  const historyIndex = vfxHistory.index;
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [rawMode, setRawMode] = useState(false);
  const [showDsl, setShowDsl] = useState(true);
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [playheadMs, setPlayheadMs] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewCaster, setPreviewCaster] = useState('hero');
  const [casterCoord, setCasterCoord] = useState({ x: 2, y: 5 });
  const [targetCoord, setTargetCoord] = useState({ x: 5, y: 5 });
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const lastFrameRef = useRef(null);

  // Re-sync editor state when switching VFX files or receiving updated props
  useEffect(() => {
    const nextName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
    resetVfxHistory({
      skillName: nextName,
      tracks: structuredClone(initialTracksResolved),
    });
    setSelectedTrackId(null);
    setDirty(false);
  }, [
    documentPath,
    initialSkillName,
    initialTracksResolved,
    initialMetadata?.name,
    parsedPxc?.skillName,
    resetVfxHistory,
  ]);

  const buildSavePayload = useCallback(() => {
    const baseMeta = initialMetadata && typeof initialMetadata === 'object' ? initialMetadata : {};
    const maxMs = Math.max(600, ...tracks.map(t => (Number(t.timeMs) || 0) + 450));
    return {
      ...baseMeta,
      id: baseMeta.id || skillName || 'vfx',
      name: skillName,
      durationMs: maxMs,
      tracks,
    };
  }, [initialMetadata, skillName, tracks]);

  const commitState = useCallback(
    (nextName, nextTracks, { debounced = false } = {}) => {
      commitVfxHistory(
        {
          skillName: nextName,
          tracks: structuredClone(nextTracks),
        },
        { debounced }
      );
      setSaveError('');
      setDirty(true);
    },
    [commitVfxHistory]
  );

  const undo = useCallback(() => {
    if (!vfxHistory.canUndo) return;
    undoVfxHistory();
    setDirty(true);
  }, [vfxHistory.canUndo, undoVfxHistory]);

  const redo = useCallback(() => {
    if (!vfxHistory.canRedo) return;
    redoVfxHistory();
    setDirty(true);
  }, [vfxHistory.canRedo, redoVfxHistory]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `vfx_u_${historyIndex - i}`,
        label: `VFX timeline edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `vfx_r_${historyIndex + 1 + i}`,
        label: `VFX timeline edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'VFX & Skill Editor',
    canUndo: vfxHistory.canUndo,
    canRedo: vfxHistory.canRedo,
    undoLabel: vfxHistory.canUndo ? 'VFX timeline edit' : null,
    redoLabel: vfxHistory.canRedo ? 'VFX timeline edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('vfx.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
      keymap.register('vfx.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useShellSave(documentPath, async () => {
    if (!dirty || !onSave) return;
    try {
      await onSave(buildSavePayload());
      setSaveError('');
      setDirty(false);
      toast.success(documentPath ? `Saved ${documentPath}` : 'Saved VFX timeline');
    } catch (err) {
      setSaveError(err?.message || 'Failed to save VFX file.');
    }
  });

  const vfxFiles = useMemo(
    () => (packageFiles || []).filter(p => p.endsWith('.vfx.json')).sort(),
    [packageFiles]
  );
  const spriteIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^sprites\/[^/]+\.json$/i.test(p))
        .map(p => p.replace(/^sprites\//, '').replace(/\.json$/i, ''))
        .sort(),
    [packageFiles]
  );
  const audioFiles = useMemo(
    () => (packageFiles || []).filter(p => /\.(ogg|wav|mp3)$/i.test(p)).sort(),
    [packageFiles]
  );
  const scriptFiles = useMemo(
    () => (packageFiles || []).filter(p => p.endsWith('.pxs')).sort(),
    [packageFiles]
  );
  const characterIds = useMemo(
    () =>
      (packageFiles || [])
        .filter(p => /^characters\/[^/]+\.json$/i.test(p))
        .map(p => p.replace(/^characters\//, '').replace(/\.json$/i, ''))
        .sort(),
    [packageFiles]
  );
  const companionPxc = useMemo(() => {
    const slug =
      String(skillName || '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'skill';
    const byDoc = documentPath?.endsWith('.vfx.json')
      ? documentPath.replace(/\.vfx\.json$/i, '.pxc')
      : null;
    const candidates = [byDoc, `vfx/${slug}.pxc`, `cutscenes/${slug}.pxc`].filter(Boolean);
    return candidates.find(c => (packageFiles || []).includes(c)) || null;
  }, [documentPath, skillName, packageFiles]);
  const hasSkillsDb = (packageFiles || []).includes('data/skills.json');
  const hasItemsDb = (packageFiles || []).includes('data/items.json');

  const pxcSource = useMemo(() => compileTracksToPxc(skillName, tracks), [skillName, tracks]);
  const maxTimeMs = useMemo(
    () => Math.max(1000, ...tracks.map(t => (t.timeMs || 0) + 450)),
    [tracks]
  );

  useEffect(() => {
    if (!isPlaying) {
      lastFrameRef.current = null;
      return undefined;
    }
    let rafId = null;
    const tick = now => {
      if (lastFrameRef.current == null) lastFrameRef.current = now;
      const dt = now - lastFrameRef.current;
      lastFrameRef.current = now;
      setPlayheadMs(prev => {
        const next = prev + dt;
        if (next >= maxTimeMs) return 0;
        return Math.round(next);
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, maxTimeMs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderVfxPreviewFrame(ctx, canvas.width, canvas.height, tracks, playheadMs, {
      casterCoord,
      targetCoord,
      casterLabel: previewCaster || 'hero',
    });
  }, [tracks, playheadMs, casterCoord, targetCoord, previewCaster]);

  const addKeyframe = useCallback(
    command => {
      const DEFAULT_ARGS_BY_CMD = {
        '@hitstop': '120',
        '@timescale': '0.35 [duration=400]',
        '@vfx': 'sparks [x=5] [y=5] [z=1] [count=36]',
        '@camera': 'zoom [distance=12] [pitch=24] [duration=350]',
        '@damage': '999 [x=5] [y=5]',
        '@transition': 'bayer_fade [duration=600] [color=#090d1a] [direction=out]',
        '@audio': `sfx ${audioFiles[0] || 'audio/sfx/impact.ogg'}`,
        '@effect': 'flash 180',
        '@atmosphere': 'dusk [duration=600]',
        '@bloom': '[intensity=0.8] [threshold=0.6]',
        '@focal': '[distance=12] [blur=2.5]',
        '@light': '[color=#fbbf24] [intensity=1.2]',
        '@skybox': 'twilight',
        '@script': `${scriptFiles[0] || 'scripts/skill.pxs'}`,
        '@sprite': 'hero anim [name=skill]',
      };
      const nextTracks = [
        ...tracks,
        {
          id: `t_${Date.now()}_${tracks.length}`,
          timeMs: playheadMs,
          command,
          args: DEFAULT_ARGS_BY_CMD[command] ?? 'hero anim [name=skill]',
        },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState, audioFiles, scriptFiles]
  );

  // Insert a library effect (built-in definition or raw effect id) as an @vfx keyframe.
  const insertLibraryEffect = useCallback(
    (effectId, def = null) => {
      const args = def
        ? buildVfxArgs(def.id, { ...(def.overrides || {}), x: 5, y: 5, z: 1 })
        : buildVfxArgs(effectId, { x: 5, y: 5, z: 1, count: 48 });
      const nextTracks = [
        ...tracks,
        { id: `lib_${Date.now()}_${tracks.length}`, timeMs: playheadMs, command: '@vfx', args },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState]
  );

  // Clone the selected @vfx keyframe into a new timeline track with a tinted palette.
  const cloneSelectedVfx = useCallback(() => {
    const step =
      tracks.find(t => t.id === selectedTrackId) || tracks.find(t => t.command === '@vfx');
    if (!step) return;
    const parsed = parseBracketArgs(step.args);
    const kind = parsed.positional[0] || 'fire';
    const copy = {
      id: `clone_${Date.now()}`,
      timeMs: (step.timeMs || 0) + 120,
      command: '@vfx',
      args: buildVfxArgs(kind, {
        ...parsed,
        x: parsed.x ?? 5,
        y: parsed.y ?? 5,
        z: parsed.z ?? 1,
        seed: (Number(parsed.seed) || 0) + 17,
      }),
    };
    commitState(skillName, [...tracks, copy]);
    setSelectedTrackId(copy.id);
  }, [tracks, selectedTrackId, skillName, commitState]);

  const libraryEffects = useMemo(() => {
    const defs = BUILTIN_VFX_DEFINITIONS;
    const filtered =
      libraryCategory === 'all' ? defs : defs.filter(d => d.category === libraryCategory);
    return filtered;
  }, [libraryCategory]);

  const libraryCategories = useMemo(
    () => ['all', ...Array.from(new Set(BUILTIN_VFX_DEFINITIONS.map(d => d.category)))],
    []
  );

  return (
    <div ref={rootRef} className="vfx-skill-editor">
      <div className="vfx-skill-editor__topbar">
        <div className="vfx-skill-editor__identity">
          <span className="vfx-skill-editor__title">VFX &amp; Skill Timeline</span>
          {vfxFiles.length > 0 && (
            <select
              aria-label="Switch VFX file"
              value={vfxFiles.includes(documentPath) ? documentPath : ''}
              onChange={e => {
                const next = e.target.value;
                if (next) (onSelectVfxFile || onOpenAsset)?.(next);
              }}
              className="ps-input vfx-input--id-155"
            >
              <option value="">VFX Files ({vfxFiles.length})</option>
              {vfxFiles.map(vf => (
                <option key={vf} value={vf}>
                  {vf.replace(/^vfx\//, '')}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            aria-label="Skill name"
            value={skillName}
            onChange={e => commitState(e.target.value, tracks, { debounced: true })}
            className="ps-input vfx-input--id-180"
          />
          <select
            aria-label="Load VFX preset"
            value=""
            onChange={e => {
              const presetName = e.target.value;
              const preset = VFX_PRESETS[presetName];
              if (preset) {
                commitState(
                  presetName,
                  preset.map((step, i) => ({ ...step, id: `p_${Date.now()}_${i}` }))
                );
                setPlayheadMs(0);
                setIsPlaying(true);
              }
            }}
            className="ps-input vfx-input--id-148"
          >
            <option value="">Load preset…</option>
            {Object.keys(VFX_PRESETS).map(name => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="vfx-skill-editor__actions">
          <Button size="small" variant="secondary" disabled={!vfxHistory.canUndo} onClick={undo}>
            Undo
          </Button>
          <Button size="small" variant="secondary" disabled={!vfxHistory.canRedo} onClick={redo}>
            Redo
          </Button>
          {onSave && (
            <Button
              size="small"
              variant="primary"
              onClick={async () => {
                try {
                  await onSave(buildSavePayload());
                  setSaveError('');
                  setDirty(false);
                  toast.success(documentPath ? `Saved ${documentPath}` : 'Saved VFX timeline');
                } catch (err) {
                  setSaveError(err?.message || 'Failed to save VFX file.');
                }
              }}
            >
              {dirty ? 'Save .vfx.json*' : 'Save .vfx.json'}
            </Button>
          )}
          <Button
            size="small"
            variant={onSave ? 'secondary' : 'primary'}
            onClick={() => onExportPxc?.(pxcSource, skillName)}
          >
            Export .pxc
          </Button>
          {onSave && (
            <Button
              size="small"
              variant="secondary"
              title="Save this timeline as a new vfx/<name>.vfx.json file"
              onClick={async () => {
                const payload = buildSavePayload();
                const slug =
                  String(payload.name || 'effect')
                    .toLowerCase()
                    .replace(/[^a-z0-9_-]+/g, '_')
                    .replace(/^_+|_+$/g, '') || 'effect';
                try {
                  await onSave({ ...payload, id: `vfx_${slug}`, newPath: `vfx/${slug}.vfx.json` });
                  setSaveError('');
                  setDirty(false);
                  toast.success(`Saved vfx/${slug}.vfx.json`);
                } catch (err) {
                  setSaveError(err?.message || 'Failed to save new VFX file.');
                }
              }}
            >
              Save as new…
            </Button>
          )}
          {saveError && (
            <span role="alert" className="vfx-skill-editor__error">
              {saveError}
            </span>
          )}
        </div>
      </div>

      <div className="vfx-skill-editor__subbar">
        <div className="vfx-skill-editor__keyframes-add">
          <span className="vfx-skill-editor__subbar-label">Add keyframe</span>
          {[
            '@camera',
            '@sprite',
            '@vfx',
            '@transition',
            '@hitstop',
            '@timescale',
            '@damage',
            '@audio',
            '@effect',
            '@atmosphere',
            '@bloom',
            '@focal',
            '@light',
            '@skybox',
            '@script',
          ].map(cmd => (
            <Button key={cmd} size="small" variant="secondary" onClick={() => addKeyframe(cmd)}>
              + {cmd}
            </Button>
          ))}
        </div>
        <div className="vfx-skill-editor__actions">
          <Button
            size="small"
            variant={showLibrary ? 'primary' : 'secondary'}
            aria-pressed={showLibrary}
            onClick={() => setShowLibrary(v => !v)}
          >
            {showLibrary ? 'Hide Library' : 'Effect Library'}
          </Button>
          <Button
            size="small"
            variant="ghost"
            onClick={cloneSelectedVfx}
            title="Clone the selected @vfx keyframe with a new seed"
          >
            Clone VFX
          </Button>
          {onOpenAsset && companionPxc && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset(companionPxc)}
              title={`Open ${companionPxc}`}
            >
              <ExternalLink size={11} /> Cutaway .pxc
            </Button>
          )}
          {onOpenAsset && hasSkillsDb && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset('data/skills.json')}
              title="Open Skills Database"
            >
              <ExternalLink size={11} /> Skills DB
            </Button>
          )}
          {onOpenAsset && hasItemsDb && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => onOpenAsset('data/items.json')}
              title="Open Items Database"
            >
              <ExternalLink size={11} /> Items DB
            </Button>
          )}
          <Button
            size="small"
            variant={rawMode ? 'primary' : 'secondary'}
            aria-pressed={rawMode}
            onClick={() => setRawMode(v => !v)}
          >
            {rawMode ? 'Typed' : 'Raw'}
          </Button>
          <Button
            size="small"
            variant="ghost"
            aria-pressed={showDsl}
            onClick={() => setShowDsl(v => !v)}
          >
            {showDsl ? 'Hide .pxc' : 'Show .pxc'}
          </Button>
        </div>
      </div>

      <div className="vfx-skill-editor__body">
        {usedBy && usedBy.length > 0 && (
          <div className="vfx-skill-editor__used-by">
            <span className="vfx-skill-editor__used-by-label">Used by:</span>
            {usedBy.map(ref => {
              const refPath = typeof ref === 'string' ? ref : ref.path;
              const refLabel = typeof ref === 'string' ? ref : ref.label || ref.path;
              return (
                <Button
                  key={refPath}
                  size="small"
                  variant="ghost"
                  disabled={!onOpenAsset}
                  onClick={() => onOpenAsset?.(refPath)}
                  title={`Open ${refPath}`}
                >
                  <ExternalLink size={11} /> {refLabel}
                </Button>
              );
            })}
          </div>
        )}
        {showLibrary && (
          <VfxEffectLibraryPanel
            category={libraryCategory}
            categories={libraryCategories}
            effects={libraryEffects}
            playheadMs={playheadMs}
            onChangeCategory={setLibraryCategory}
            onInsert={insertLibraryEffect}
          />
        )}
        <div className="vfx-skill-editor__stage-card">
          <div className="vfx-skill-editor__canvas-wrap">
            <canvas
              ref={canvasRef}
              width={560}
              height={220}
              aria-label="VFX Live Preview"
              className="vfx-skill-editor__canvas"
            />
          </div>
          <div className="vfx-skill-editor__stage-bar">
            <label className="ps-row-xs">
              Caster:
              <select
                aria-label="Preview caster sprite"
                className="ps-input vfx-input--compact-120"
                value={previewCaster}
                onChange={e => setPreviewCaster(e.target.value)}
              >
                <option value="hero">hero</option>
                {characterIds.length > 0 && (
                  <optgroup label="Characters">
                    {characterIds
                      .filter(id => id !== 'hero')
                      .map(id => (
                        <option key={`char-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </optgroup>
                )}
                {spriteIds.filter(id => id !== 'hero' && !characterIds.includes(id)).length > 0 && (
                  <optgroup label="Sprites">
                    {spriteIds
                      .filter(id => id !== 'hero' && !characterIds.includes(id))
                      .map(id => (
                        <option key={`spr-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </label>
            <label className="vfx-skill-editor__coord-label">
              Caster XY:
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview caster X"
                value={casterCoord.x}
                onChange={e =>
                  setCasterCoord(c => ({
                    ...c,
                    x: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview caster Y"
                value={casterCoord.y}
                onChange={e =>
                  setCasterCoord(c => ({
                    ...c,
                    y: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
            </label>
            <label className="vfx-skill-editor__coord-label">
              Target XY:
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview target X"
                value={targetCoord.x}
                onChange={e =>
                  setTargetCoord(c => ({
                    ...c,
                    x: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
              <input
                type="number"
                min={0}
                max={7}
                aria-label="Preview target Y"
                value={targetCoord.y}
                onChange={e =>
                  setTargetCoord(c => ({
                    ...c,
                    y: Math.max(0, Math.min(7, Number(e.target.value) || 0)),
                  }))
                }
                className="ps-input vfx-input--compact-42"
              />
            </label>
          </div>
          <div className="vfx-skill-editor__transport">
            <Button
              size="small"
              variant="primary"
              onClick={() => setIsPlaying(p => !p)}
              aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              {isPlaying ? 'Pause' : 'Play'}
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                setIsPlaying(false);
                setPlayheadMs(0);
              }}
              aria-label="Replay preview"
            >
              <RotateCcw size={12} />
              Reset
            </Button>
            <span className="vfx-skill-editor__playhead">Playhead: {playheadMs}ms</span>
            <input
              type="range"
              min={0}
              max={maxTimeMs}
              step={25}
              value={playheadMs}
              onChange={e => {
                setIsPlaying(false);
                setPlayheadMs(Number(e.target.value));
              }}
              className="ps-flex-1"
            />
          </div>
          {/* Visual multi-lane keyframe timeline */}
          <div className="vfx-skill-editor__timeline" aria-label="Visual keyframe timeline">
            {TIMELINE_LANES.filter(
              lane =>
                tracks.some(t => t.command === lane.cmd) ||
                ['@camera', '@vfx', '@damage'].includes(lane.cmd)
            ).map(lane => {
              const laneSteps = tracks.filter(t => t.command === lane.cmd);
              const playheadPct = Math.min(100, Math.max(0, (playheadMs / maxTimeMs) * 100));
              return (
                <div key={lane.cmd} className="vfx-skill-editor__timeline-lane">
                  <span className="vfx-skill-editor__lane-label">{lane.label}</span>
                  <div
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                    className="vfx-skill-editor__lane-bar"
                    onClick={e => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      setIsPlaying(false);
                      setPlayheadMs(Math.round((pct * maxTimeMs) / 25) * 25);
                    }}
                  >
                    <div
                      className="vfx-skill-editor__lane-playhead"
                      style={{ left: `${playheadPct}%` }}
                    />
                    {laneSteps.map(step => {
                      const pct = Math.min(98, Math.max(2, ((step.timeMs || 0) / maxTimeMs) * 100));
                      const isSel = selectedTrackId === step.id;
                      return (
                        <button
                          key={step.id}
                          type="button"
                          className={`vfx-skill-editor__kf-pill${isSel ? ' is-selected' : ''}`}
                          style={{ left: `${pct}%`, background: lane.color }}
                          title={`${step.command} @ ${step.timeMs}ms: ${step.args}`}
                          onClick={e => {
                            e.stopPropagation();
                            setIsPlaying(false);
                            setSelectedTrackId(step.id);
                            setPlayheadMs(Number(step.timeMs) || 0);
                          }}
                        >
                          {step.timeMs}ms
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className={`vfx-skill-editor__split${showDsl ? '' : ' is-single'}`}>
          <div className="vfx-skill-editor__tracks">
            {tracks.map((step, idx) => {
              const active =
                selectedTrackId === step.id ||
                (playheadMs >= (step.timeMs || 0) && playheadMs <= (step.timeMs || 0) + 350);
              return (
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  key={step.id}
                  onClick={() => setSelectedTrackId(step.id)}
                  className={`vfx-skill-editor__track-row${active ? ' is-active' : ''}`}
                >
                  <input
                    type="number"
                    aria-label="Time in ms"
                    value={step.timeMs}
                    onChange={e =>
                      commitState(
                        skillName,
                        tracks.map((t, i) =>
                          i === idx ? { ...t, timeMs: Number(e.target.value) } : t
                        )
                      )
                    }
                    className="ps-input vfx-input--track-cmd"
                  />
                  <code className="vfx-skill-editor__cmd-badge">{step.command}</code>
                  {rawMode ? (
                    <input
                      type="text"
                      value={step.args}
                      onChange={e =>
                        commitState(
                          skillName,
                          tracks.map((t, i) => (i === idx ? { ...t, args: e.target.value } : t))
                        )
                      }
                      className="ps-input vfx-input--track-args"
                    />
                  ) : (
                    <TypedArgsEditor
                      step={step}
                      spriteIds={spriteIds}
                      audioFiles={audioFiles}
                      scriptFiles={scriptFiles}
                      onOpenAsset={onOpenAsset}
                      onChangeArgs={nextArgs =>
                        commitState(
                          skillName,
                          tracks.map((t, i) => (i === idx ? { ...t, args: nextArgs } : t))
                        )
                      }
                    />
                  )}
                  <Button
                    size="small"
                    variant="ghost"
                    aria-label="Duplicate keyframe"
                    title="Duplicate keyframe (+100ms)"
                    onClick={() => {
                      const copy = {
                        ...step,
                        id: `t_${Date.now()}_${tracks.length}`,
                        timeMs: (step.timeMs || 0) + 100,
                      };
                      const next = [...tracks];
                      next.splice(idx + 1, 0, copy);
                      commitState(skillName, next);
                    }}
                  >
                    ⧉
                  </Button>
                  <Button
                    size="small"
                    variant="danger"
                    aria-label="Delete keyframe"
                    onClick={() =>
                      commitState(
                        skillName,
                        tracks.filter((_, i) => i !== idx)
                      )
                    }
                  >
                    ×
                  </Button>
                </div>
              );
            })}
          </div>
          {spriteIds.length > 0 && (
            <datalist id="vfx-sprite-ids">
              {spriteIds.map(id => (
                <option key={id} value={id} />
              ))}
            </datalist>
          )}
          {audioFiles.length > 0 && (
            <datalist id="vfx-audio-files">
              {audioFiles.map(af => (
                <option key={af} value={af} />
              ))}
            </datalist>
          )}
          {scriptFiles.length > 0 && (
            <datalist id="vfx-script-files">
              {scriptFiles.map(sf => (
                <option key={sf} value={sf} />
              ))}
            </datalist>
          )}

          {showDsl && <pre className="vfx-skill-editor__pxc">{pxcSource}</pre>}
        </div>
      </div>
    </div>
  );
}

VFXSkillEditor.propTypes = {
  documentPath: PropTypes.string,
  initialSkillName: PropTypes.string,
  initialTracks: PropTypes.array,
  initialPxcContent: PropTypes.string,
  initialMetadata: PropTypes.object,
  packageFiles: PropTypes.arrayOf(PropTypes.string),
  usedBy: PropTypes.array,
  onSave: PropTypes.func,
  onExportPxc: PropTypes.func,
  onOpenAsset: PropTypes.func,
  onSelectVfxFile: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
