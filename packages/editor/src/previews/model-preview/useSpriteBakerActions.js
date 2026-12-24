/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useState } from 'react';
import {
  bakeFromGltfViewer,
  bakeModularLayerSet,
  buildBakedSpriteDefinition,
  buildSpritePixoscriptDeclaration,
  sanitizeSpriteId,
} from './spriteBakerEngine.js';
import { downloadBlob } from '../../shared/utils/downloadBlob.js';

/**
 * Encodes an HTMLCanvasElement to a PNG Blob.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Blob>}
 */
function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG sprite sheet'));
    }, 'image/png');
  });
}

/**
 * Manages baking execution (single-sheet & modular layer sets), package
 * import, external PNG+JSON pair import, and ZIP/file downloads for
 * `SpriteBaker`.
 *
 * @param {object} params
 * @returns {object}
 */
export function useSpriteBakerActions({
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
}) {
  const [progress, setProgress] = useState(null);
  const [bakedCanvas, setBakedCanvas] = useState(null);
  const [bakedDataUrl, setBakedDataUrl] = useState('');
  const [bakedJson, setBakedJson] = useState(null);
  const [bakedLayerResults, setBakedLayerResults] = useState([]);

  const resetBakedOutputs = useCallback(() => {
    setBakedCanvas(null);
    setBakedDataUrl('');
    setBakedJson(null);
    setBakedLayerResults([]);
  }, []);

  const handleBake = useCallback(async () => {
    if (!parsedAsset || !viewerRef.current) {
      toast.warning('Load a .glb or .gltf 3D character model first.');
      return;
    }
    setBaking(true);
    setProgress({ step: 0, total: sheetSummary.totalFrames, dir: 'S', clip: '' });
    try {
      const clipsForCapture =
        selectedClips.length > 0
          ? selectedClips.map(name => ({ name, frameCount: framesPerClip, fps }))
          : [{ name: '', frameCount: framesPerClip, fps }];

      if (bakeMode === 'modular') {
        const descriptors = [];
        const enabledNodes = meshNodes.filter(n => n.enabled);
        const bySlot = new Map();
        for (const n of enabledNodes) {
          const s = n.slot || 'body';
          if (!bySlot.has(s)) bySlot.set(s, []);
          bySlot.get(s).push(n.index);
        }
        if (bySlot.size === 0) {
          descriptors.push({ id: sanitizeSpriteId(spriteId), slot: 'body', kind: 'base' });
        } else {
          for (const [slot, nodeIndices] of bySlot.entries()) {
            descriptors.push({
              id:
                slot === 'body'
                  ? sanitizeSpriteId(spriteId)
                  : `${sanitizeSpriteId(spriteId)}_${slot}`,
              slot,
              kind: 'nodes',
              nodeIndices,
            });
          }
        }
        for (const att of attachments) {
          if (!att.visible) continue;
          descriptors.push({
            id: sanitizeSpriteId(att.id),
            slot: att.slot || 'weapon',
            kind: 'attachment',
            attachmentId: att.id,
          });
        }

        const modResult = await bakeModularLayerSet(viewerRef.current, {
          baseId: spriteId,
          cellWidth,
          cellHeight,
          dirCount,
          clips: clipsForCapture,
          pitchDeg,
          filterOpts: { pixelate, outline, groundShadow, posterizeLevels },
          layerDescriptors: descriptors,
          sourceModel: modelName || null,
          onProgress: setProgress,
        });

        const formattedLayers = modResult.layers.map(l => ({
          ...l,
          dataUrl: l.canvas.toDataURL('image/png'),
        }));
        setBakedLayerResults(formattedLayers);
        const primary = formattedLayers.find(l => l.isBody) || formattedLayers[0];
        if (primary) {
          setBakedCanvas(primary.canvas);
          setBakedDataUrl(primary.dataUrl);
          setBakedJson(primary.spriteJson);
        }
        toast.success(
          `Baked ${formattedLayers.length} aligned modular sprite layer(s) under rig ${modResult.rigProfile.id}`
        );
      } else {
        setBakedLayerResults([]);
        const canvas = await bakeFromGltfViewer(viewerRef.current, {
          cellWidth,
          cellHeight,
          dirCount,
          clips: clipsForCapture,
          pitchDeg,
          filterOpts: { pixelate, outline, groundShadow, posterizeLevels },
          onProgress: setProgress,
        });

        const def = buildBakedSpriteDefinition({
          spriteId,
          cellWidth,
          cellHeight,
          dirCount,
          clips: activeClipSpecs,
          sourceModel: modelName || null,
          cameraPitch: pitchDeg,
        });

        setBakedCanvas(canvas);
        setBakedDataUrl(canvas.toDataURL('image/png'));
        setBakedJson(def);
        const linkedActions = Object.keys(def.actions || {});
        toast.success(
          `Baked ${sheetSummary.totalFrames} frames (${canvas.width}×${canvas.height}px) · linked actions: ${linkedActions.join(', ') || 'idle'}`
        );
      }
    } catch (err) {
      toast.error(`Bake failed: ${err?.message || err}`);
    } finally {
      setBaking(false);
      setProgress(null);
    }
  }, [
    activeClipSpecs,
    attachments,
    bakeMode,
    cellHeight,
    cellWidth,
    dirCount,
    fps,
    framesPerClip,
    groundShadow,
    meshNodes,
    modelName,
    outline,
    parsedAsset,
    pitchDeg,
    pixelate,
    posterizeLevels,
    selectedClips,
    sheetSummary.totalFrames,
    spriteId,
    toast,
    viewerRef,
  ]);

  const handleImportToPackage = useCallback(async () => {
    if (bakedLayerResults.length > 0 && onImportBakedLayerSet) {
      try {
        const layersPayload = await Promise.all(
          bakedLayerResults.map(async l => ({
            id: l.id,
            slot: l.slot,
            isBody: l.isBody,
            pngBlob: await canvasToBlob(l.canvas),
            spriteJson: l.spriteJson,
          }))
        );
        await onImportBakedLayerSet({
          baseId: sanitizeSpriteId(spriteId),
          layers: layersPayload,
        });
        return;
      } catch (err) {
        toast.error(`Modular import failed: ${err?.message || err}`);
        return;
      }
    }
    if (!bakedCanvas || !bakedJson) {
      toast.warning('Bake a sprite sheet first.');
      return;
    }
    if (!onImportBakedSprite) {
      toast.warning('Open or create a .pxz package first to import directly.');
      return;
    }
    try {
      const id = sanitizeSpriteId(spriteId);
      const pngBlob = await canvasToBlob(bakedCanvas);
      const pixoscriptDecl = buildSpritePixoscriptDeclaration(id, bakedJson);
      await onImportBakedSprite({
        spriteId: id,
        pngBlob,
        spriteJson: bakedJson,
        pixoscriptDecl,
      });
    } catch (err) {
      toast.error(`Import failed: ${err?.message || err}`);
    }
  }, [
    bakedCanvas,
    bakedJson,
    bakedLayerResults,
    onImportBakedLayerSet,
    onImportBakedSprite,
    spriteId,
    toast,
  ]);

  const handleDownloadOutputs = useCallback(async () => {
    if (!bakedCanvas || !bakedJson) return;
    const id = sanitizeSpriteId(spriteId);
    const pngBlob = await canvasToBlob(bakedCanvas);
    const decl = buildSpritePixoscriptDeclaration(id, bakedJson);
    const triggerDownload = (blob, filename) => downloadBlob(blob, filename, { revokeMs: 5000 });
    triggerDownload(pngBlob, `${id}.png`);
    triggerDownload(
      new Blob([`${JSON.stringify(bakedJson, null, 2)}\n`], { type: 'application/json' }),
      `${id}.json`
    );
    triggerDownload(new Blob([decl], { type: 'text/plain' }), `${id}.pxs`);
    toast.success(`Downloaded ${id}.png + ${id}.json + ${id}.pxs`);
  }, [bakedCanvas, bakedJson, spriteId, toast]);

  const handleImportExternalPair = useCallback(async () => {
    if (!importPngFile) {
      toast.warning('Choose the baked PNG sprite sheet first.');
      return;
    }
    if (!onImportBakedSprite) {
      toast.warning('Open or create a .pxz package first to import.');
      return;
    }
    try {
      const id = sanitizeSpriteId(spriteId || importPngFile.name);
      let spriteJsonObj;
      if (importJsonFile) {
        spriteJsonObj = JSON.parse(await importJsonFile.text());
      } else {
        spriteJsonObj = buildBakedSpriteDefinition({
          spriteId: id,
          cellWidth,
          cellHeight,
          dirCount,
          clips: [{ name: 'idle', frameCount: framesPerClip, fps, loop: true }],
        });
      }
      const pixoscriptDecl = buildSpritePixoscriptDeclaration(id, spriteJsonObj);
      await onImportBakedSprite({
        spriteId: id,
        pngBlob: importPngFile,
        spriteJson: spriteJsonObj,
        pixoscriptDecl,
      });
    } catch (err) {
      toast.error(`Import failed: ${err?.message || err}`);
    }
  }, [
    cellHeight,
    cellWidth,
    dirCount,
    fps,
    framesPerClip,
    importJsonFile,
    importPngFile,
    onImportBakedSprite,
    spriteId,
    toast,
  ]);

  return {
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
  };
}
