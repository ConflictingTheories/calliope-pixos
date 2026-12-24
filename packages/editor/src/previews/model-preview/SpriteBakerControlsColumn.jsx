/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { CheckCircle2, Download, Image as ImageIcon, Play, Upload } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import { SpriteBakerImportCard, SpriteBakerModularControls } from './SpriteBakerPanels.jsx';
import { SpriteBakerSettingsCards } from './SpriteBakerSettingsCards.jsx';

export default function SpriteBakerControlsColumn({
  activeTab,
  modelFileRef,
  modelName,
  handleLoadModelFiles,
  parsedAsset,
  needsExternalTexture,
  textureFileRef,
  attachedTextures,
  externalTextureHints,
  handleAttachTexture,
  spriteId,
  setSpriteId,
  bakeMode,
  setBakeMode,
  meshNodes,
  toggleMeshNode,
  setMeshNodeSlot,
  attachmentFileRef,
  handleAttach3DPart,
  attachments,
  rigBones,
  handleUpdateAttachment,
  handleRemoveAttachment,
  blendFile,
  setBlendFile,
  blenderActions,
  setBlenderActions,
  blenderOutDir,
  setBlenderOutDir,
  importPngRef,
  importPngFile,
  setImportPngFile,
  importJsonRef,
  importJsonFile,
  setImportJsonFile,
  hasPackage,
  handleImportExternalPair,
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
  availableClips,
  selectedClips,
  setSelectedClips,
  setPreviewClip,
  toggleClip,
  pixelate,
  setPixelate,
  outline,
  setOutline,
  groundShadow,
  setGroundShadow,
  posterizeLevels,
  setPosterizeLevels,
  handleBake,
  baking,
  progress,
  sheetSummary,
  bakedCanvas,
  bakedLayerResults,
  handleImportToPackage,
  handleDownloadOutputs,
}) {
  return (
    <aside className="sprite-baker__controls">
      {activeTab === 'browser' && (
        <section className="sprite-baker__card">
          <h3>1. 3D Character Source</h3>
          <div className="sprite-baker__row">
            <Button variant="secondary" size="sm" onClick={() => modelFileRef.current?.click()}>
              <Upload size={13} /> Load .glb / .gltf / .obj
            </Button>
            <span className="sprite-baker__filename">{modelName || 'No model loaded yet'}</span>
          </div>
          <input
            ref={modelFileRef}
            type="file"
            accept=".glb,.gltf,.obj,.mtl,.png,.jpg,.jpeg,.webp"
            multiple
            hidden
            onChange={e => {
              const files = e.target.files;
              if (files?.length) handleLoadModelFiles(files);
              e.target.value = '';
            }}
          />
          {parsedAsset && (
            <div className="sprite-baker__row">
              <Button
                variant={needsExternalTexture ? 'primary' : 'ghost'}
                size="sm"
                onClick={() => textureFileRef.current?.click()}
              >
                <ImageIcon size={13} />{' '}
                {attachedTextures.length > 0 ? 'Change Texture' : 'Attach Texture'}
              </Button>
              <span className="sprite-baker__filename">
                {attachedTextures.length > 0
                  ? attachedTextures.join(', ')
                  : needsExternalTexture
                    ? `Needs: ${externalTextureHints.join(', ')}`
                    : 'Embedded / vertex color'}
              </span>
              <input
                ref={textureFileRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/*"
                hidden
                onChange={e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) handleAttachTexture(f);
                }}
              />
            </div>
          )}
          <label className="sprite-baker__field">
            <span>Sprite ID</span>
            <Input
              value={spriteId}
              onChange={e => setSpriteId(e.target.value)}
              placeholder="e.g. knight_hero"
            />
          </label>
          {parsedAsset && (
            <SpriteBakerModularControls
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
            />
          )}
        </section>
      )}

      {activeTab === 'blender' && (
        <section className="sprite-baker__card">
          <h3>1. Blender Source (.blend / .fbx)</h3>
          <label className="sprite-baker__field">
            <span>Sprite ID</span>
            <Input
              value={spriteId}
              onChange={e => setSpriteId(e.target.value)}
              placeholder="hero"
            />
          </label>
          <label className="sprite-baker__field">
            <span>Blend file path</span>
            <Input
              value={blendFile}
              onChange={e => setBlendFile(e.target.value)}
              placeholder="characterMedium.blend"
            />
          </label>
          <label className="sprite-baker__field">
            <span>Actions (comma-separated, blank = all)</span>
            <Input
              value={blenderActions}
              onChange={e => setBlenderActions(e.target.value)}
              placeholder="Idle,Walk,Attack"
            />
          </label>
          <label className="sprite-baker__field">
            <span>Output folder</span>
            <Input
              value={blenderOutDir}
              onChange={e => setBlenderOutDir(e.target.value)}
              placeholder="./baked_sprites"
            />
          </label>
        </section>
      )}

      {activeTab === 'import' && (
        <SpriteBakerImportCard
          spriteId={spriteId}
          setSpriteId={setSpriteId}
          importPngRef={importPngRef}
          importPngFile={importPngFile}
          setImportPngFile={setImportPngFile}
          importJsonRef={importJsonRef}
          importJsonFile={importJsonFile}
          setImportJsonFile={setImportJsonFile}
          hasPackage={hasPackage}
          handleImportExternalPair={handleImportExternalPair}
        />
      )}

      <SpriteBakerSettingsCards
        activeTab={activeTab}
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
      />

      {activeTab === 'browser' && (
        <div className="sprite-baker__actions">
          <Button
            variant="primary"
            size="md"
            onClick={handleBake}
            disabled={baking || !parsedAsset}
            loading={baking}
          >
            <Play size={14} />{' '}
            {baking && progress
              ? `Baking ${progress.step}/${progress.total} (${progress.dir})…`
              : `Bake Sprite Sheet (${sheetSummary.width}×${sheetSummary.height}px)`}
          </Button>
          {bakedCanvas && (
            <div className="sprite-baker__row">
              <Button
                variant="primary"
                size="sm"
                disabled={!hasPackage}
                onClick={handleImportToPackage}
                title={
                  hasPackage
                    ? 'Save baked sprite / modular layers into active .pxz'
                    : 'Open a package first to import directly'
                }
              >
                <CheckCircle2 size={14} />{' '}
                {bakedLayerResults.length > 1
                  ? `Import All ${bakedLayerResults.length} Layers`
                  : 'Import into Package'}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleDownloadOutputs}>
                <Download size={14} /> Download PNG + JSON + PXS
              </Button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
