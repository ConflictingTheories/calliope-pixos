import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  ExternalLink,
  Dices,
  Crosshair,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_TRACKS,
  VFX_PRESETS,
  TIMELINE_LANES,
  LANE_GROUPS,
  VFX_ANCHOR_MODES,
  VFX_AOE_SHAPES,
  VFX_TRIGGER_HOOKS,
  compileTracksToPxc,
  parsePxcToTracks,
  parseBracketArgs,
  renderVfxPreviewFrame,
  screenToIsoCell,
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

const DEFAULT_TARGETING = {
  anchor: 'target',
  aoeShape: 'single',
  aoeRadius: 1,
  staggerMs: 55,
};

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
  const initialTargeting = useMemo(
    () => ({ ...DEFAULT_TARGETING, ...(initialMetadata?.targeting || {}) }),
    [initialMetadata]
  );
  const initialTriggers = useMemo(
    () => (Array.isArray(initialMetadata?.triggers) ? initialMetadata.triggers : []),
    [initialMetadata]
  );

  const [selectedTrackId, setSelectedTrackId] = useState(null);
  const vfxHistory = useUndoHistory(
    {
      skillName: initialResolvedName,
      tracks: initialTracksResolved,
      targeting: initialTargeting,
      triggers: initialTriggers,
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
  const targeting = vfxHistory.current.targeting || DEFAULT_TARGETING;
  const triggers = vfxHistory.current.triggers || [];
  const history = vfxHistory.entries;
  const historyIndex = vfxHistory.index;

  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [rawMode, setRawMode] = useState(false);
  const [showDsl, setShowDsl] = useState(true);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showWiring, setShowWiring] = useState(false);
  const [libraryCategory, setLibraryCategory] = useState('all');
  const [playheadMs, setPlayheadMs] = useState(500);
  const [isPlaying, setIsPlaying] = useState(false);

  // Interactive stage & runtime simulator state
  const [previewCaster, setPreviewCaster] = useState('hero');
  const [casterCoord, setCasterCoord] = useState({ x: 2, y: 5 });
  const [targetCoord, setTargetCoord] = useState({ x: 5, y: 5 });
  const [stageDragMode, setStageDragMode] = useState('target'); // 'target' | 'caster'
  const [isDraggingStage, setIsDraggingStage] = useState(false);
  const [simDamage, setSimDamage] = useState(1420);
  const [simCrit, setSimCrit] = useState(false);
  const [simMultiTarget, setSimMultiTarget] = useState(false);
  const [simSeedRoll, setSimSeedRoll] = useState(101);
  const [newTriggerHook, setNewTriggerHook] = useState('onSkillHit');
  const [newTriggerSource, setNewTriggerSource] = useState('');

  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const lastFrameRef = useRef(null);

  useEffect(() => {
    const nextName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
    resetVfxHistory({
      skillName: nextName,
      tracks: structuredClone(initialTracksResolved),
      targeting: structuredClone(initialTargeting),
      triggers: structuredClone(initialTriggers),
    });
    setSelectedTrackId(null);
    setDirty(false);
  }, [
    documentPath,
    initialSkillName,
    initialTracksResolved,
    initialTargeting,
    initialTriggers,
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
      targeting,
      triggers,
      tracks,
    };
  }, [initialMetadata, skillName, targeting, triggers, tracks]);

  const commitState = useCallback(
    (nextName, nextTracks, { debounced = false, nextTargeting, nextTriggers } = {}) => {
      commitVfxHistory(
        {
          skillName: nextName,
          tracks: structuredClone(nextTracks),
          targeting: structuredClone(nextTargeting ?? targeting),
          triggers: structuredClone(nextTriggers ?? triggers),
        },
        { debounced }
      );
      setSaveError('');
      setDirty(true);
    },
    [commitVfxHistory, targeting, triggers]
  );

  const updateTargeting = useCallback(
    patch => {
      commitState(skillName, tracks, { nextTargeting: { ...targeting, ...patch } });
    },
    [commitState, skillName, tracks, targeting]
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
      targeting,
      runtimeContext: {
        damage: simDamage,
        isCrit: simCrit,
        multiTarget: simMultiTarget,
        seedRoll: simSeedRoll,
      },
    });
  }, [
    tracks,
    playheadMs,
    casterCoord,
    targetCoord,
    previewCaster,
    targeting,
    simDamage,
    simCrit,
    simMultiTarget,
    simSeedRoll,
  ]);

  const applyStagePointer = useCallback(
    e => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const cell = screenToIsoCell(px, py, canvas.width, canvas.height);
      const mode = e.shiftKey ? 'caster' : stageDragMode;
      if (mode === 'caster') setCasterCoord(cell);
      else setTargetCoord(cell);
    },
    [stageDragMode]
  );

  const rollRandomSimulation = useCallback(() => {
    const isCrit = Math.random() < 0.35;
    const base = Math.round(650 + Math.random() * 1850);
    setSimDamage(isCrit ? Math.round(base * 1.75) : base);
    setSimCrit(isCrit);
    setSimSeedRoll(Math.floor(Math.random() * 100_000));
    setPlayheadMs(0);
    setIsPlaying(true);
  }, []);

  const addKeyframe = useCallback(
    command => {
      const DEFAULT_ARGS_BY_CMD = {
        '@hitstop': '120',
        '@timescale': '0.35 [duration=400]',
        '@vfx': `sparks [anchor=${targeting.anchor || 'target'}] [count=36] [seed=random]`,
        '@camera': 'zoom [distance=12] [pitch=24] [duration=350]',
        '@damage': '$damage [anchor=target] [kind=$kind]',
        '@transition': 'bayer_fade [duration=600] [color=#090d1a] [direction=out]',
        '@audio': `sfx ${audioFiles[0] || 'audio/sfx/impact.ogg'}`,
        '@effect': 'flash 180',
        '@atmosphere': 'dusk [duration=600]',
        '@bloom': '[intensity=0.8] [threshold=0.6]',
        '@focal': '[distance=12] [blur=2.5]',
        '@light': '[color=#fbbf24] [intensity=1.2]',
        '@skybox': 'twilight',
        '@script': `${scriptFiles[0] || 'scripts/skill.pxs'}`,
        '@sprite': '$caster anim [name=skill]',
      };
      const nextTracks = [
        ...tracks,
        {
          id: `t_${Date.now()}_${tracks.length}`,
          timeMs: playheadMs,
          command,
          args: DEFAULT_ARGS_BY_CMD[command] ?? '$caster anim [name=skill]',
        },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState, audioFiles, scriptFiles, targeting.anchor]
  );

  const insertLibraryEffect = useCallback(
    (effectId, def = null) => {
      const baseArgs = def
        ? buildVfxArgs(def.id, { ...(def.overrides || {}) })
        : buildVfxArgs(effectId, { count: 48 });
      const args = `${baseArgs} [anchor=${targeting.anchor || 'target'}] [seed=random]`;
      const nextTracks = [
        ...tracks,
        { id: `lib_${Date.now()}_${tracks.length}`, timeMs: playheadMs, command: '@vfx', args },
      ];
      commitState(skillName, nextTracks);
    },
    [playheadMs, tracks, skillName, commitState, targeting.anchor]
  );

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
        seed: parsed.seed === 'random' ? 'random' : (Number(parsed.seed) || 0) + 17,
      }),
    };
    commitState(skillName, [...tracks, copy]);
    setSelectedTrackId(copy.id);
  }, [tracks, selectedTrackId, skillName, commitState]);

  const handleAddTrigger = useCallback(() => {
    const next = [
      ...triggers,
      {
        id: `trg_${Date.now()}`,
        hook: newTriggerHook,
        sourceId: newTriggerSource.trim() || skillName.toLowerCase().replace(/\s+/g, '_'),
      },
    ];
    commitState(skillName, tracks, { nextTriggers: next });
    setNewTriggerSource('');
  }, [triggers, newTriggerHook, newTriggerSource, skillName, tracks, commitState]);

  const libraryEffects = useMemo(() => {
    const defs = BUILTIN_VFX_DEFINITIONS;
    return libraryCategory === 'all' ? defs : defs.filter(d => d.category === libraryCategory);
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
          {saveError && (
            <span role="alert" className="vfx-skill-editor__error">
              {saveError}
            </span>
          )}
        </div>
      </div>

      {/* Reorganized 5-Category Grouped Beat Bar */}
      <div className="vfx-skill-editor__subbar">
        <div className="vfx-skill-editor__keyframes-add">
          <span className="vfx-skill-editor__subbar-label">Add beat</span>
          {LANE_GROUPS.map(group => (
            <select
              key={group.id}
              aria-label={`Add ${group.label} beat`}
              value=""
              onChange={e => {
                if (e.target.value) addKeyframe(e.target.value);
              }}
              className={`ps-input vfx-group-select vfx-group-select--${group.id}`}
            >
              <option value="">+ {group.label}…</option>
              {group.commands.map(cmd => (
                <option key={cmd} value={cmd}>
                  {cmd}
                </option>
              ))}
            </select>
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
            variant={showWiring ? 'primary' : 'secondary'}
            aria-pressed={showWiring}
            onClick={() => setShowWiring(v => !v)}
          >
            <Link2 size={11} /> Wiring ({triggers.length})
          </Button>
          <Button
            size="small"
            variant="ghost"
            onClick={cloneSelectedVfx}
            title="Clone selected @vfx keyframe"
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
        {showWiring && (
          <div className="vfx-wiring-panel">
            <div className="vfx-wiring-panel__head">
              <strong>Trigger Wiring &amp; Spec Links</strong>
              <div className="ps-row-xs">
                {onOpenAsset && companionPxc && (
                  <Button size="small" variant="ghost" onClick={() => onOpenAsset(companionPxc)}>
                    <ExternalLink size={11} /> Cutaway .pxc
                  </Button>
                )}
                {onOpenAsset && hasSkillsDb && (
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => onOpenAsset('data/skills.json')}
                  >
                    <ExternalLink size={11} /> Skills DB
                  </Button>
                )}
                {onOpenAsset && hasItemsDb && (
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => onOpenAsset('data/items.json')}
                  >
                    <ExternalLink size={11} /> Items DB
                  </Button>
                )}
              </div>
            </div>
            <div className="vfx-wiring-panel__add">
              <select
                aria-label="Trigger hook"
                className="ps-input"
                value={newTriggerHook}
                onChange={e => setNewTriggerHook(e.target.value)}
              >
                {VFX_TRIGGER_HOOKS.map(h => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Trigger source ID"
                className="ps-input"
                placeholder="skill_id / item_id / zone_trigger"
                value={newTriggerSource}
                onChange={e => setNewTriggerSource(e.target.value)}
              />
              <Button size="small" variant="secondary" onClick={handleAddTrigger}>
                <Plus size={11} /> Bind Trigger
              </Button>
            </div>
            {triggers.length > 0 && (
              <div className="vfx-wiring-panel__list">
                {triggers.map(tr => (
                  <span key={tr.id} className="vfx-wiring-chip">
                    <code>{tr.hook}</code> → <strong>{tr.sourceId}</strong>
                    <button
                      type="button"
                      aria-label={`Remove ${tr.hook} trigger`}
                      onClick={() =>
                        commitState(skillName, tracks, {
                          nextTriggers: triggers.filter(t => t.id !== tr.id),
                        })
                      }
                    >
                      <Trash2 size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {usedBy && usedBy.length > 0 && (
              <div className="vfx-skill-editor__used-by">
                <span className="vfx-skill-editor__used-by-label">Referenced by:</span>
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
                    >
                      <ExternalLink size={11} /> {refLabel}
                    </Button>
                  );
                })}
              </div>
            )}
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
              height={230}
              aria-label="VFX Live Preview — click or drag to position target or caster"
              className="vfx-skill-editor__canvas vfx-skill-editor__canvas--interactive"
              onPointerDown={e => {
                setIsDraggingStage(true);
                applyStagePointer(e);
              }}
              onPointerMove={e => {
                if (isDraggingStage) applyStagePointer(e);
              }}
              onPointerUp={() => setIsDraggingStage(false)}
              onPointerLeave={() => setIsDraggingStage(false)}
            />
          </div>

          {/* Spatial Targeting, AoE & Interactive Stage Controls */}
          <div className="vfx-skill-editor__stage-bar">
            <div className="ps-row-xs">
              <Button
                size="small"
                variant={stageDragMode === 'target' ? 'primary' : 'secondary'}
                onClick={() => setStageDragMode('target')}
                title="Click/drag grid to move Target"
              >
                <Crosshair size={11} /> Target ({targetCoord.x},{targetCoord.y})
              </Button>
              <Button
                size="small"
                variant={stageDragMode === 'caster' ? 'primary' : 'secondary'}
                onClick={() => setStageDragMode('caster')}
                title="Click/drag grid to move Caster (or Shift+Click)"
              >
                <Crosshair size={11} /> Caster ({casterCoord.x},{casterCoord.y})
              </Button>
            </div>

            <label className="ps-row-xs">
              Anchor:
              <select
                aria-label="Default VFX anchor"
                className="ps-input vfx-input--compact-120"
                value={targeting.anchor || 'target'}
                onChange={e => updateTargeting({ anchor: e.target.value })}
              >
                {VFX_ANCHOR_MODES.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="ps-row-xs">
              AoE:
              <select
                aria-label="Default AoE shape"
                className="ps-input vfx-input--compact-120"
                value={targeting.aoeShape || 'single'}
                onChange={e => updateTargeting({ aoeShape: e.target.value })}
              >
                {VFX_AOE_SHAPES.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            {targeting.aoeShape !== 'single' && targeting.aoeShape !== 'all_targets' && (
              <label className="vfx-skill-editor__coord-label">
                Radius:
                <input
                  type="number"
                  min={1}
                  max={5}
                  aria-label="AoE radius"
                  value={targeting.aoeRadius ?? 1}
                  onChange={e =>
                    updateTargeting({
                      aoeRadius: Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                    })
                  }
                  className="ps-input vfx-input--compact-42"
                />
              </label>
            )}

            <label className="ps-row-xs">
              Caster:
              <select
                aria-label="Preview caster sprite"
                className="ps-input vfx-input--compact-120"
                value={previewCaster}
                onChange={e => setPreviewCaster(e.target.value)}
              >
                <option value="hero">hero</option>
                {characterIds
                  .filter(id => id !== 'hero')
                  .map(id => (
                    <option key={`char-${id}`} value={id}>
                      {id}
                    </option>
                  ))}
                {spriteIds
                  .filter(id => id !== 'hero' && !characterIds.includes(id))
                  .map(id => (
                    <option key={`spr-${id}`} value={id}>
                      {id}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {/* Runtime Context Simulator Bar */}
          <div className="vfx-sim-bar">
            <span className="vfx-sim-bar__label">Runtime Sim:</span>
            <label className="ps-row-xs">
              $damage
              <input
                type="number"
                aria-label="Simulated damage value"
                value={simDamage}
                onChange={e => setSimDamage(Number(e.target.value) || 0)}
                className="ps-input vfx-input--compact-64"
              />
            </label>
            <label className="vfx-skill-editor__check">
              <input
                type="checkbox"
                checked={simCrit}
                onChange={e => setSimCrit(e.target.checked)}
              />
              Crit
            </label>
            <label className="vfx-skill-editor__check">
              <input
                type="checkbox"
                checked={simMultiTarget}
                onChange={e => setSimMultiTarget(e.target.checked)}
              />
              Multi-Target (3×)
            </label>
            <Button
              size="small"
              variant="secondary"
              onClick={rollRandomSimulation}
              title="Roll fresh random damage & RNG variation seed and replay"
            >
              <Dices size={12} /> Roll Random
            </Button>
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
                          className={`vfx-skill-editor__kf-pill vfx-kf-pill--${lane.group || 'vfx'}${isSel ? ' is-selected' : ''}`}
                          style={{ left: `${pct}%` }}
                          title={`${step.command} @ ${step.timeMs}ms (drag to retime): ${step.args}`}
                          onPointerDown={e => {
                            e.stopPropagation();
                            const bar = e.currentTarget.parentElement;
                            if (!bar) return;
                            const rect = bar.getBoundingClientRect();
                            setIsPlaying(false);
                            setSelectedTrackId(step.id);
                            const onMove = mv => {
                              const nextPct = Math.max(
                                0,
                                Math.min(1, (mv.clientX - rect.left) / rect.width)
                              );
                              const snappedMs = Math.round((nextPct * maxTimeMs) / 25) * 25;
                              setPlayheadMs(snappedMs);
                              commitState(
                                skillName,
                                tracks.map(t =>
                                  t.id === step.id ? { ...t, timeMs: snappedMs } : t
                                ),
                                { debounced: true }
                              );
                            };
                            const onUp = () => {
                              window.removeEventListener('pointermove', onMove);
                              window.removeEventListener('pointerup', onUp);
                            };
                            window.addEventListener('pointermove', onMove);
                            window.addEventListener('pointerup', onUp);
                          }}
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
