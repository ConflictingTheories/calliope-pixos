import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  DEFAULT_TRACKS,
  compileTracksToPxc,
  parsePxcToTracks,
  parseBracketArgs,
} from './vfxTimelineUtils.js';
import { buildVfxArgs } from 'pixospritz-core/engine/core/vfx/builtinVfxDefinitions.js';
import { keymap } from '../../shell/commands/keymap.js';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';

export const DEFAULT_TARGETING = {
  anchor: 'target',
  aoeShape: 'single',
  aoeRadius: 1,
  staggerMs: 55,
};

/**
 * Manages document hydration, undo/redo history, shell save & dirty tracking,
 * keyboard shortcuts, package asset indexes, and timeline mutation actions for
 * `VFXSkillEditor`.
 *
 * @param {object} params
 * @returns {object} State, derived asset lists, and mutation handlers.
 */
export function useVfxSkillState({
  documentPath,
  initialSkillName,
  initialTracks,
  initialPxcContent,
  initialMetadata,
  packageFiles,
  onSave,
  onRegisterUndoHandler,
  toast,
  rootRef,
  playheadMs,
  setIsPlaying,
  setPlayheadMs,
}) {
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

  const [selectedTrackId, setSelectedTrackId] = useState(
    () => initialTracksResolved[0]?.id || null
  );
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
  const [newTriggerHook, setNewTriggerHook] = useState('onSkillHit');
  const [newTriggerSource, setNewTriggerSource] = useState('');

  useEffect(() => {
    const nextName = initialMetadata?.name || parsedPxc?.skillName || initialSkillName;
    resetVfxHistory({
      skillName: nextName,
      tracks: structuredClone(initialTracksResolved),
      targeting: structuredClone(initialTargeting),
      triggers: structuredClone(initialTriggers),
    });
    setSelectedTrackId(initialTracksResolved[0]?.id || null);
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

  const activeStepIndex = useMemo(() => {
    if (!tracks.length) return -1;
    const idx = tracks.findIndex(t => t.id === selectedTrackId);
    return idx >= 0 ? idx : 0;
  }, [tracks, selectedTrackId]);
  const activeStep = activeStepIndex >= 0 ? tracks[activeStepIndex] : null;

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

  const handleSave = useCallback(async () => {
    if (!onSave) return;
    try {
      await onSave(buildSavePayload());
      setSaveError('');
      setDirty(false);
      toast.success(documentPath ? `Saved ${documentPath}` : 'Saved VFX timeline');
    } catch (err) {
      setSaveError(err?.message || 'Failed to save VFX file.');
    }
  }, [onSave, buildSavePayload, documentPath, toast]);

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
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('vfx.play-toggle', 'space', () => setIsPlaying(p => !p), {
        when: isActive,
        priority: 10,
      }),
      keymap.register(
        'vfx.stop',
        'escape',
        () => {
          setIsPlaying(false);
          setPlayheadMs(0);
        },
        { when: isActive, priority: 10 }
      ),
    ];
    if (typeof onRegisterUndoHandler !== 'function') {
      offs.push(
        keymap.register('vfx.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
        keymap.register('vfx.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
        keymap.register('vfx.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive })
      );
    }
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler, rootRef, setIsPlaying, setPlayheadMs]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useShellSave(documentPath, async () => {
    if (!dirty || !onSave) return;
    await handleSave();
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
  const pxfxPackageFiles = useMemo(
    () => (packageFiles || []).filter(p => p.toLowerCase().endsWith('.pxfx')).sort(),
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

  const addKeyframe = useCallback(
    (command, explicitTimeMs = null) => {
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
      const newStep = {
        id: `t_${Date.now()}_${tracks.length}`,
        timeMs: explicitTimeMs !== null ? explicitTimeMs : playheadMs,
        command,
        args: DEFAULT_ARGS_BY_CMD[command] ?? '$caster anim [name=skill]',
      };
      commitState(skillName, [...tracks, newStep]);
      setSelectedTrackId(newStep.id);
    },
    [playheadMs, tracks, skillName, commitState, audioFiles, scriptFiles, targeting.anchor]
  );

  const insertLibraryEffect = useCallback(
    (effectId, def = null) => {
      const baseArgs = def
        ? buildVfxArgs(def.id, { ...(def.overrides || {}) })
        : buildVfxArgs(effectId, { count: 48 });
      const args = `${baseArgs} [anchor=${targeting.anchor || 'target'}] [seed=random]`;
      const newStep = {
        id: `lib_${Date.now()}_${tracks.length}`,
        timeMs: playheadMs,
        command: '@vfx',
        args,
      };
      commitState(skillName, [...tracks, newStep]);
      setSelectedTrackId(newStep.id);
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

  return {
    skillName,
    tracks,
    targeting,
    triggers,
    activeStep,
    activeStepIndex,
    setSelectedTrackId,
    dirty,
    saveError,
    canUndo: vfxHistory.canUndo,
    canRedo: vfxHistory.canRedo,
    undo,
    redo,
    handleSave,
    commitState,
    updateTargeting,
    addKeyframe,
    insertLibraryEffect,
    cloneSelectedVfx,
    handleAddTrigger,
    newTriggerHook,
    setNewTriggerHook,
    newTriggerSource,
    setNewTriggerSource,
    vfxFiles,
    spriteIds,
    audioFiles,
    scriptFiles,
    characterIds,
    pxfxPackageFiles,
    companionPxc,
    hasSkillsDb,
    hasItemsDb,
    pxcSource,
    maxTimeMs,
  };
}
