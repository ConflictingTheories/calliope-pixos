/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – 3D-to-2.5HD Sprite Baker
 * ---------------------------------------------------------------
 * Brings the Blender `RPG Maker Character-Pixeled.blend` workflow
 * directly into the PixoSpritz Editor IDE with a 100% offline
 * WebGL2 GLB / GLTF 2.0 renderer (no external <model-viewer> CDN):
 *  - Tab 1: In-Browser 3D Bake (load any .glb / .gltf + optional
 *    external colormap texture, pick size 32px..256px, 4/8 dirs,
 *    N frames per clip, pixelate + cel-quantize + 1px dark outline
 *    + ground shadow, bake & import directly into active .pxz with
 *    canonical action animation links & PixoScript declarations)
 *  - Tab 2: Blender Pipeline (.blend / .fbx headless CLI generator)
 *  - Tab 3: Import Baked Pair (drop PNG + JSON from Blender)
 */

import { useMemo, useRef, useState } from 'react';
import { Camera, FolderUp, Sparkles, Terminal } from 'lucide-react';
import { useToast } from '../../shared/components/Toast.jsx';
import { buildBlenderCommand, getDirectionList } from './spriteBakerEngine.js';
import SpriteBakerControlsColumn from './SpriteBakerControlsColumn.jsx';
import { SpriteBakerStage } from './SpriteBakerStage.jsx';
import { useSpriteBakerParams } from './useSpriteBakerParams.js';
import { useSpriteBakerViewer } from './useSpriteBakerViewer.js';
import { useSpriteBakerActions } from './useSpriteBakerActions.js';
import './SpriteBaker.css';

/**
 * @param {{ initialModelUrl?: string, initialModelName?: string, initialMtlContent?: string, initialTextures?: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function SpriteBaker({
  embedded = false,
  initialModelUrl = null,
  initialModelName = '',
  initialMtlContent = '',
  initialTextures = null,
  hasPackage = false,
  onImportBakedSprite = null,
  onImportBakedLayerSet = null,
}) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('browser'); // 'browser' | 'blender' | 'import'
  const [bakeMode, setBakeMode] = useState('single'); // 'single' | 'modular'
  const [importPngFile, setImportPngFile] = useState(null);
  const [importJsonFile, setImportJsonFile] = useState(null);

  const canvasRef = useRef(null);
  const viewerRef = useRef(null);
  const modelFileRef = useRef(null);
  const textureFileRef = useRef(null);
  const attachmentFileRef = useRef(null);
  const importPngRef = useRef(null);
  const importJsonRef = useRef(null);
  const resetBakedOutputsRef = useRef(null);

  const {
    cellWidth,
    setCellWidth,
    cellHeight,
    setCellHeight,
    dirCount,
    setDirCount,
    framesPerClip,
    setFramesPerClip,
    fps,
    setFps,
    pitchDeg,
    setPitchDeg,
    pixelate,
    setPixelate,
    outline,
    setOutline,
    groundShadow,
    setGroundShadow,
    posterizeLevels,
    setPosterizeLevels,
    blendFile,
    setBlendFile,
    blenderActions,
    setBlenderActions,
    blenderOutDir,
    setBlenderOutDir,
  } = useSpriteBakerParams();

  const [baking, setBaking] = useState(false);

  const {
    modelName,
    spriteId,
    setSpriteId,
    parsedAsset,
    attachedTextures,
    loadError,
    meshNodes,
    rigBones,
    attachments,
    availableClips,
    selectedClips,
    setSelectedClips,
    previewClip,
    setPreviewClip,
    previewPlaying,
    setPreviewPlaying,
    handleLoadModelFiles,
    handleAttachTexture,
    handleAttach3DPart,
    handleUpdateAttachment,
    handleRemoveAttachment,
    toggleMeshNode,
    setMeshNodeSlot,
    toggleClip,
  } = useSpriteBakerViewer({
    initialModelUrl,
    initialModelName,
    initialMtlContent,
    initialTextures,
    pitchDeg,
    baking,
    canvasRef,
    viewerRef,
    toast,
    onResetBakedOutputs: () => resetBakedOutputsRef.current?.(),
  });

  const activeClipSpecs = useMemo(() => {
    if (selectedClips.length > 0) {
      return selectedClips.map(name => ({
        name,
        frameCount: framesPerClip,
        fps,
      }));
    }
    return [{ name: 'idle', frameCount: framesPerClip, fps, loop: true }];
  }, [selectedClips, framesPerClip, fps]);

  const sheetSummary = useMemo(() => {
    const dirs = getDirectionList(dirCount);
    const totalCols = activeClipSpecs.reduce((s, c) => s + c.frameCount, 0);
    return {
      dirs: dirs.length,
      cols: totalCols,
      width: totalCols * cellWidth,
      height: dirs.length * cellHeight,
      totalFrames: totalCols * dirs.length,
    };
  }, [activeClipSpecs, cellHeight, cellWidth, dirCount]);

  const {
    progress,
    bakedCanvas,
    bakedDataUrl,
    bakedJson,
    bakedLayerResults,
    resetBakedOutputs,
    handleBake,
    handleImportToPackage,
    handleDownloadOutputs,
    handleImportExternalPair,
  } = useSpriteBakerActions({
    viewerRef,
    parsedAsset,
    modelName,
    spriteId,
    bakeMode,
    meshNodes,
    attachments,
    selectedClips,
    activeClipSpecs,
    sheetSummary,
    cellWidth,
    cellHeight,
    dirCount,
    framesPerClip,
    fps,
    pitchDeg,
    pixelate,
    outline,
    groundShadow,
    posterizeLevels,
    importPngFile,
    importJsonFile,
    onImportBakedSprite,
    onImportBakedLayerSet,
    setBaking,
    toast,
  });

  resetBakedOutputsRef.current = resetBakedOutputs;

  const blenderCmd = useMemo(
    () =>
      buildBlenderCommand({
        blendFile,
        spriteId,
        cellWidth,
        cellHeight,
        dirCount,
        framesPerClip,
        actions: blenderActions
          .split(',')
          .map(s => s.trim())
          .filter(Boolean),
        pitchDeg,
        fps,
        pixelate,
        outline,
        posterizeLevels,
        outDir: blenderOutDir,
      }),
    [
      blendFile,
      blenderActions,
      blenderOutDir,
      cellHeight,
      cellWidth,
      dirCount,
      fps,
      framesPerClip,
      outline,
      pitchDeg,
      pixelate,
      posterizeLevels,
      spriteId,
    ]
  );

  const externalTextureHints = parsedAsset?.externalTextures || [];
  const needsExternalTexture = externalTextureHints.length > 0 && attachedTextures.length === 0;

  return (
    <div
      className="sprite-baker"
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault();
        if (e.dataTransfer?.files?.length) handleLoadModelFiles(e.dataTransfer.files);
      }}
    >
      <header
        className={`sprite-baker__header${embedded ? ' sprite-baker__header--embedded' : ''}`}
      >
        {!embedded && (
          <div className="sprite-baker__title">
            <Camera size={18} aria-hidden="true" />
            <div>
              <h2>3D-to-2.5HD Sprite Baker</h2>
              <p>
                Offline WebGL2 baker: capture any 3D character (.glb / .gltf) into a pixelated,
                outlined 4/8-direction sprite sheet with auto-linked PixoScript action declarations.
              </p>
            </div>
          </div>
        )}
        <div className="sprite-baker__tabs" role="tablist" aria-label="Baker modes">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'browser'}
            className={`sprite-baker__tab${activeTab === 'browser' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('browser')}
          >
            <Sparkles size={13} /> In-Browser Bake (GLB/GLTF/OBJ)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'blender'}
            className={`sprite-baker__tab${activeTab === 'blender' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('blender')}
          >
            <Terminal size={13} /> Blender Pipeline (.blend/.fbx)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'import'}
            className={`sprite-baker__tab${activeTab === 'import' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('import')}
          >
            <FolderUp size={13} /> Import Baked PNG + JSON
          </button>
        </div>
      </header>

      <div className="sprite-baker__body">
        <SpriteBakerControlsColumn
          activeTab={activeTab}
          modelFileRef={modelFileRef}
          modelName={modelName}
          handleLoadModelFiles={handleLoadModelFiles}
          parsedAsset={parsedAsset}
          needsExternalTexture={needsExternalTexture}
          textureFileRef={textureFileRef}
          attachedTextures={attachedTextures}
          externalTextureHints={externalTextureHints}
          handleAttachTexture={handleAttachTexture}
          spriteId={spriteId}
          setSpriteId={setSpriteId}
          bakeMode={bakeMode}
          setBakeMode={setBakeMode}
          meshNodes={meshNodes}
          toggleMeshNode={toggleMeshNode}
          setMeshNodeSlot={setMeshNodeSlot}
          attachmentFileRef={attachmentFileRef}
          handleAttach3DPart={handleAttach3DPart}
          attachments={attachments}
          rigBones={rigBones}
          handleUpdateAttachment={handleUpdateAttachment}
          handleRemoveAttachment={handleRemoveAttachment}
          blendFile={blendFile}
          setBlendFile={setBlendFile}
          blenderActions={blenderActions}
          setBlenderActions={setBlenderActions}
          blenderOutDir={blenderOutDir}
          setBlenderOutDir={setBlenderOutDir}
          importPngRef={importPngRef}
          importPngFile={importPngFile}
          setImportPngFile={setImportPngFile}
          importJsonRef={importJsonRef}
          importJsonFile={importJsonFile}
          setImportJsonFile={setImportJsonFile}
          hasPackage={hasPackage}
          handleImportExternalPair={handleImportExternalPair}
          cellWidth={cellWidth}
          setCellWidth={setCellWidth}
          cellHeight={cellHeight}
          setCellHeight={setCellHeight}
          dirCount={dirCount}
          setDirCount={setDirCount}
          framesPerClip={framesPerClip}
          setFramesPerClip={setFramesPerClip}
          fps={fps}
          setFps={setFps}
          pitchDeg={pitchDeg}
          setPitchDeg={setPitchDeg}
          availableClips={availableClips}
          selectedClips={selectedClips}
          setSelectedClips={setSelectedClips}
          setPreviewClip={setPreviewClip}
          toggleClip={toggleClip}
          pixelate={pixelate}
          setPixelate={setPixelate}
          outline={outline}
          setOutline={setOutline}
          groundShadow={groundShadow}
          setGroundShadow={setGroundShadow}
          posterizeLevels={posterizeLevels}
          setPosterizeLevels={setPosterizeLevels}
          handleBake={handleBake}
          baking={baking}
          progress={progress}
          sheetSummary={sheetSummary}
          bakedCanvas={bakedCanvas}
          bakedLayerResults={bakedLayerResults}
          handleImportToPackage={handleImportToPackage}
          handleDownloadOutputs={handleDownloadOutputs}
        />

        <SpriteBakerStage
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          blenderCmd={blenderCmd}
          sheetSummary={sheetSummary}
          cellWidth={cellWidth}
          cellHeight={cellHeight}
          parsedAsset={parsedAsset}
          canvasRef={canvasRef}
          modelName={modelName}
          spriteId={spriteId}
          availableClips={availableClips}
          previewPlaying={previewPlaying}
          setPreviewPlaying={setPreviewPlaying}
          previewClip={previewClip}
          setPreviewClip={setPreviewClip}
          loadError={loadError}
          modelFileRef={modelFileRef}
          bakedDataUrl={bakedDataUrl}
          bakedCanvas={bakedCanvas}
          bakedJson={bakedJson}
          bakedLayerResults={bakedLayerResults}
          onCopyBlenderCmd={() => {
            navigator.clipboard?.writeText(blenderCmd);
            toast.success('Copied Blender CLI command');
          }}
        />
      </div>
    </div>
  );
}
