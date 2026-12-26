import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Copy, Download } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { useContextMenu } from '../../shared/components/ContextMenu.jsx';
import {
  VFX_SKILL_PRESETS,
  compileTracksToPxc,
  parsePxcToTracks,
  renderVfxPreviewFrame,
  screenToIsoCell,
} from './vfxTimelineUtils.js';

export { compileTracksToPxc, parsePxcToTracks };
import {
  getPixelVfxSource,
  listPixelVfx,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { useVfxSkillState } from './useVfxSkillState.js';
import VfxTopbar from './VfxTopbar.jsx';
import VfxStagePreviewCard from './VfxStagePreviewCard.jsx';
import VfxEffectLibraryPanel from './VfxEffectLibraryPanel.jsx';
import PxfxWorkshopPanel from './PxfxWorkshopPanel.jsx';
import VfxWiringPanel from './VfxWiringPanel.jsx';
import VfxTimelinePanel from './VfxTimelinePanel.jsx';
import VfxInspectorSidebar from './VfxInspectorSidebar.jsx';
import VfxContextMenu from './VfxContextMenu.jsx';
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
  initialPxfxSource = null,
  initialShowPxfx = false,
  onSave,
  onSavePxfx = null,
  onReadPackageText = null,
  onExportPxc,
  onOpenAsset = null,
  onSelectVfxFile = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();

  const [rawMode, setRawMode] = useState(false);
  const [showDsl, setShowDsl] = useState(false);
  const [studioTab, setStudioTab] = useState(() =>
    initialShowPxfx || initialPxfxSource ? 'pxfx' : 'timeline'
  ); // 'timeline' | 'pxfx' | 'wiring'
  const [showLibrary, setShowLibrary] = useState(false);
  const [pxfxDraftSource, setPxfxDraftSource] = useState(initialPxfxSource || null);
  const [pxfxVersion, setPxfxVersion] = useState(0);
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

  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const lastFrameRef = useRef(null);

  const {
    skillName,
    tracks,
    targeting,
    triggers,
    activeStep,
    activeStepIndex,
    setSelectedTrackId,
    dirty,
    saveError,
    canUndo,
    canRedo,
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
  } = useVfxSkillState({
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
  });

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
    if (studioTab !== 'timeline') return;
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
    studioTab,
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

  const handleSelectPreset = useCallback(
    presetName => {
      const preset = VFX_SKILL_PRESETS[presetName];
      if (!preset) return;
      const cloned = preset.map((step, i) => ({ ...step, id: `p_${Date.now()}_${i}` }));
      commitState(presetName, cloned);
      setSelectedTrackId(cloned[0]?.id || null);
      setStudioTab('timeline');
      setPlayheadMs(0);
      setIsPlaying(true);
    },
    [commitState, setSelectedTrackId]
  );

  const allPixelVfx = useMemo(() => listPixelVfx(), [pxfxVersion]);
  const libraryEffects = useMemo(
    () =>
      libraryCategory === 'all'
        ? allPixelVfx
        : allPixelVfx.filter(d => d.category === libraryCategory),
    [allPixelVfx, libraryCategory]
  );
  const libraryCategories = useMemo(
    () => ['all', ...Array.from(new Set(allPixelVfx.map(d => d.category))).sort()],
    [allPixelVfx]
  );

  return (
    <div ref={rootRef} className="vfx-skill-editor">
      <VfxTopbar
        documentPath={documentPath}
        vfxFiles={vfxFiles}
        skillName={skillName}
        tracks={tracks}
        triggersCount={triggers.length}
        companionPxc={companionPxc}
        hasSkillsDb={hasSkillsDb}
        hasItemsDb={hasItemsDb}
        studioTab={studioTab}
        onChangeStudioTab={setStudioTab}
        showLibrary={showLibrary}
        showDsl={showDsl}
        canUndo={canUndo}
        canRedo={canRedo}
        dirty={dirty}
        saveError={saveError}
        pxcSource={pxcSource}
        onSelectVfxFile={onSelectVfxFile}
        onOpenAsset={onOpenAsset}
        onCommitState={commitState}
        onSelectPreset={handleSelectPreset}
        onToggleLibrary={() => setShowLibrary(v => !v)}
        onToggleDsl={() => setShowDsl(v => !v)}
        showLocalUndoRedo={typeof onRegisterUndoHandler !== 'function'}
        onUndo={undo}
        onRedo={redo}
        onSave={onSave ? handleSave : null}
        onExportPxc={onExportPxc}
      />

      {studioTab === 'pxfx' && (
        <div className="vfx-skill-editor__full-tab" role="tabpanel" aria-label="PixoFX Workshop">
          <PxfxWorkshopPanel
            fullWorkspace
            initialSource={pxfxDraftSource}
            packagePxfxFiles={pxfxPackageFiles}
            onReadPackageText={onReadPackageText}
            onSavePxfx={async ({ id, path, source }) => {
              setPxfxVersion(v => v + 1);
              if (typeof onSavePxfx === 'function') {
                await onSavePxfx({ id, path, source });
                toast.success(`Saved ${path}`);
              } else {
                toast.success(`Registered ${id} in session`);
              }
            }}
            onAddBeat={({ id }) => {
              const newStep = {
                id: `pxfx_${Date.now()}_${tracks.length}`,
                timeMs: playheadMs,
                command: '@vfx',
                args: `${id} [anchor=${targeting.anchor || 'target'}] [scale=1]`,
              };
              commitState(skillName, [...tracks, newStep]);
              setSelectedTrackId(newStep.id);
              setStudioTab('timeline');
              toast.success(`Added PixoFX beat ${id} at ${playheadMs}ms`);
            }}
          />
        </div>
      )}

      {studioTab === 'wiring' && (
        <div className="vfx-skill-editor__wiring-tab" role="tabpanel" aria-label="Wiring & .pxc">
          <div className="vfx-skill-editor__wiring-col">
            <VfxWiringPanel
              triggers={triggers}
              usedBy={usedBy}
              companionPxc={companionPxc}
              hasSkillsDb={hasSkillsDb}
              hasItemsDb={hasItemsDb}
              newTriggerHook={newTriggerHook}
              newTriggerSource={newTriggerSource}
              onChangeHook={setNewTriggerHook}
              onChangeSource={setNewTriggerSource}
              onAddTrigger={handleAddTrigger}
              onRemoveTrigger={id =>
                commitState(skillName, tracks, {
                  nextTriggers: triggers.filter(t => t.id !== id),
                })
              }
              onOpenAsset={onOpenAsset}
            />
          </div>
          <div className="vfx-skill-editor__pxc-card">
            <div className="vfx-skill-editor__pxc-card-head">
              <strong>Compiled Cutaway Source (.pxc)</strong>
              <div className="ps-row-xs">
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => {
                    navigator.clipboard?.writeText(pxcSource);
                    toast.success('Copied .pxc source');
                  }}
                >
                  <Copy size={11} /> Copy
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => onExportPxc?.(pxcSource, skillName)}
                >
                  <Download size={11} /> Export .pxc
                </Button>
              </div>
            </div>
            <pre className="vfx-skill-editor__pxc vfx-skill-editor__pxc--full">{pxcSource}</pre>
          </div>
        </div>
      )}

      {studioTab === 'timeline' && (
        <div
          className={`vfx-skill-editor__workstation${showLibrary ? ' has-drawer has-drawer--library' : ''}`}
          role="tabpanel"
          aria-label="Timeline & Stage"
        >
          {showLibrary && (
            <aside className="vfx-skill-editor__drawer-col" aria-label="Effect Library">
              <VfxEffectLibraryPanel
                category={libraryCategory}
                categories={libraryCategories}
                effects={libraryEffects}
                playheadMs={playheadMs}
                onChangeCategory={setLibraryCategory}
                onInsert={insertLibraryEffect}
                onEditPxfx={id => {
                  const src = getPixelVfxSource(id);
                  if (src) {
                    setPxfxDraftSource(src);
                    setStudioTab('pxfx');
                  }
                }}
              />
            </aside>
          )}

          <div className="vfx-skill-editor__stage-col">
            <VfxStagePreviewCard
              canvasRef={canvasRef}
              stageDragMode={stageDragMode}
              setStageDragMode={setStageDragMode}
              casterCoord={casterCoord}
              targetCoord={targetCoord}
              isDraggingStage={isDraggingStage}
              setIsDraggingStage={setIsDraggingStage}
              applyStagePointer={applyStagePointer}
              openContextMenu={openContextMenu}
              rollRandomSimulation={rollRandomSimulation}
              isPlaying={isPlaying}
              setIsPlaying={setIsPlaying}
              playheadMs={playheadMs}
              setPlayheadMs={setPlayheadMs}
              maxTimeMs={maxTimeMs}
            />

            <VfxTimelinePanel
              skillName={skillName}
              tracks={tracks}
              activeStep={activeStep}
              playheadMs={playheadMs}
              maxTimeMs={maxTimeMs}
              showDsl={showDsl}
              pxcSource={pxcSource}
              setIsPlaying={setIsPlaying}
              setPlayheadMs={setPlayheadMs}
              setSelectedTrackId={setSelectedTrackId}
              addKeyframe={addKeyframe}
              commitState={commitState}
              openContextMenu={openContextMenu}
            />
          </div>

          <VfxInspectorSidebar
            skillName={skillName}
            tracks={tracks}
            activeStep={activeStep}
            activeStepIndex={activeStepIndex}
            rawMode={rawMode}
            setRawMode={setRawMode}
            cloneSelectedVfx={cloneSelectedVfx}
            commitState={commitState}
            spriteIds={spriteIds}
            audioFiles={audioFiles}
            scriptFiles={scriptFiles}
            characterIds={characterIds}
            onOpenAsset={onOpenAsset}
            targeting={targeting}
            updateTargeting={updateTargeting}
            previewCaster={previewCaster}
            setPreviewCaster={setPreviewCaster}
            simDamage={simDamage}
            setSimDamage={setSimDamage}
            simCrit={simCrit}
            setSimCrit={setSimCrit}
            simMultiTarget={simMultiTarget}
            setSimMultiTarget={setSimMultiTarget}
          />
        </div>
      )}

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

      <VfxContextMenu
        ctxMenu={ctxMenu}
        skillName={skillName}
        tracks={tracks}
        targeting={targeting}
        playheadMs={playheadMs}
        isPlaying={isPlaying}
        casterCoord={casterCoord}
        targetCoord={targetCoord}
        stageDragMode={stageDragMode}
        showLibrary={showLibrary}
        showDsl={showDsl}
        toast={toast}
        commitState={commitState}
        setIsPlaying={setIsPlaying}
        setSelectedTrackId={setSelectedTrackId}
        setPlayheadMs={setPlayheadMs}
        addKeyframe={addKeyframe}
        rollRandomSimulation={rollRandomSimulation}
        setStageDragMode={setStageDragMode}
        setShowLibrary={setShowLibrary}
        setShowDsl={setShowDsl}
        closeContextMenu={closeContextMenu}
      />
    </div>
  );
}
