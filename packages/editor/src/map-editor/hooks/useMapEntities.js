/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Entities Controller Hook
 * ---------------------------------------------------------------
 * Owns entity selection, placement form state, cell hit-testing,
 * and CRUD operations for sprites, portals, objects, animated tiles,
 * and lights in UnifiedMapEditor.
 */

import { useState, useCallback } from 'react';
import { setEditorMode } from '../mapEditorMachines.js';
import { normalizeLight } from '../model/mapDocument.js';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';

export function useMapEntities({
  cells,
  heights,
  attributes,
  currentHeight,
  sprites,
  setSprites,
  objects,
  setObjects,
  animatedTiles,
  setAnimatedTiles,
  lights,
  setLights,
  setSelectedCell,
  availableSprites,
  availableObjects,
  availableModelAssets,
  gltfAnimationsByType,
  manifest,
  editorModeMachine,
  pushHistory,
  toast,
}) {
  const [selectedSprite, setSelectedSprite] = useState(null);
  const [selectedObject, setSelectedObject] = useState(null);
  const [selectedLight, setSelectedLight] = useState(null);
  const [spriteTypeInput, setSpriteTypeInput] = useState('');
  const [objectTypeInput, setObjectTypeInput] = useState('');
  const [objectAnimInput, setObjectAnimInput] = useState('');
  const [objectAnimLoop, setObjectAnimLoop] = useState(true);
  const [objectAnimSpeed, setObjectAnimSpeed] = useState(1);
  const [spriteIdInput, setSpriteIdInput] = useState('');
  const [spriteFacing, setSpriteFacing] = useState('Down');
  const [portalTargetMapInput, setPortalTargetMapInput] = useState('');
  const [portalTargetPortalInput, setPortalTargetPortalInput] = useState('');
  const [entityFilter, setEntityFilter] = useState('');

  const findEntityAtCell = useCallback(
    (x, y, preferredKind = null) => {
      const atCell = pos =>
        Array.isArray(pos) && Math.floor(pos[0]) === x && Math.floor(pos[1]) === y;

      if (preferredKind === 'portals') {
        const idx = sprites.findIndex(s => isPortalSprite(s) && atCell(s.pos));
        if (idx >= 0) return { kind: 'portals', index: idx };
      }
      if (preferredKind === 'sprites') {
        const idx = sprites.findIndex(s => atCell(s.pos));
        if (idx >= 0) return { kind: 'sprites', index: idx };
      }
      if (preferredKind === 'objects') {
        const idx = objects.findIndex(o => atCell(o.pos));
        if (idx >= 0) return { kind: 'objects', index: idx };
      }
      if (preferredKind === 'lights') {
        const idx = lights.findIndex(l => atCell(l.pos));
        if (idx >= 0) return { kind: 'lights', index: idx };
      }

      const portalIdx = sprites.findIndex(s => isPortalSprite(s) && atCell(s.pos));
      if (portalIdx >= 0) return { kind: 'portals', index: portalIdx };

      const spriteIdx = sprites.findIndex(s => atCell(s.pos));
      if (spriteIdx >= 0) return { kind: 'sprites', index: spriteIdx };

      const objIdx = objects.findIndex(o => atCell(o.pos));
      if (objIdx >= 0) return { kind: 'objects', index: objIdx };

      const lightIdx = lights.findIndex(l => atCell(l.pos));
      if (lightIdx >= 0) return { kind: 'lights', index: lightIdx };

      return null;
    },
    [sprites, objects, lights]
  );

  const selectPickedEntity = useCallback(
    (picked, cellX, cellY) => {
      setSelectedCell({ x: cellX, y: cellY });
      if (!picked) {
        setSelectedSprite(null);
        setSelectedObject(null);
        setSelectedLight(null);
        return false;
      }
      if (picked.kind === 'portals' || picked.kind === 'sprites') {
        setSelectedSprite(picked.index);
        setSelectedObject(null);
        setSelectedLight(null);
        setEditorMode(editorModeMachine, picked.kind);
        return true;
      }
      if (picked.kind === 'objects') {
        setSelectedObject(picked.index);
        setSelectedSprite(null);
        setSelectedLight(null);
        setEditorMode(editorModeMachine, 'objects');
        return true;
      }
      if (picked.kind === 'lights') {
        setSelectedLight(picked.index);
        setSelectedSprite(null);
        setSelectedObject(null);
        setEditorMode(editorModeMachine, 'lights');
        return true;
      }
      return false;
    },
    [editorModeMachine, setSelectedCell]
  );

  function addSprite(x, y) {
    const id = spriteIdInput.trim() || `sprite_${sprites.length + 1}`;
    const type = spriteTypeInput || availableSprites[0] || 'characters/male';
    const newSprite = {
      id,
      type,
      pos: [x, y, currentHeight],
      facing: spriteFacing,
    };
    const newSprites = [...sprites, newSprite];
    setSprites(newSprites);
    setSelectedSprite(newSprites.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Sprite "${id}" placed at [${x}, ${y}, ${currentHeight}]`);
  }

  function addPortal(x, y) {
    const portalCount = sprites.filter(isPortalSprite).length;
    const id = spriteIdInput.trim() || `portal_${portalCount + 1}`;
    const targetMap = portalTargetMapInput || manifest?.maps?.[0] || '';
    const newPortal = {
      id,
      type: 'furniture/portal',
      pos: [x, y, currentHeight],
      facing: 'Down',
      zones: targetMap ? [targetMap] : [],
      ...(portalTargetPortalInput ? { targetPortal: portalTargetPortalInput } : {}),
    };
    const newSprites = [...sprites, newPortal];
    setSprites(newSprites);
    setSelectedSprite(newSprites.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Portal "${id}" placed at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeSprite(index) {
    const newSprites = sprites.filter((_, i) => i !== index);
    setSprites(newSprites);
    setSelectedSprite(null);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  function updateSprite(index, updates) {
    const newSprites = [...sprites];
    newSprites[index] = { ...newSprites[index], ...updates };
    setSprites(newSprites);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  function addObject(x, y) {
    const id = spriteIdInput.trim() || `object_${objects.length + 1}`;
    const type =
      objectTypeInput || availableModelAssets[0]?.type || availableObjects[0] || 'furniture/chest';
    const matchedModel = availableModelAssets.find(m => m.type === type);
    const isGltf = matchedModel?.format === 'gltf' || matchedModel?.format === 'glb';
    const clips = isGltf ? gltfAnimationsByType[type] || [] : [];
    const chosenAnim = isGltf ? objectAnimInput || clips[0]?.name || '' : '';
    const newObject = {
      id,
      type,
      pos: [x, y, currentHeight],
      facing: spriteFacing,
      ...(matchedModel?.mtl ? { mtl: matchedModel.mtl } : {}),
      ...(chosenAnim
        ? {
            animation: chosenAnim,
            animationAutoplay: true,
            animationLoop: objectAnimLoop,
            animationSpeed: objectAnimSpeed,
          }
        : {}),
    };
    const newObjects = [...objects, newObject];
    setObjects(newObjects);
    setSelectedObject(newObjects.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { objects: newObjects });
    toast.success(`Object "${id}" placed at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeObject(index) {
    const newObjects = objects.filter((_, i) => i !== index);
    setObjects(newObjects);
    setSelectedObject(null);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  function updateObject(index, updates) {
    const newObjects = [...objects];
    newObjects[index] = { ...newObjects[index], ...updates };
    setObjects(newObjects);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  function addAnimatedTile(x, y) {
    const type = spriteTypeInput || availableSprites[0] || 'effects/fire';
    const newAnimatedTile = {
      type,
      pos: [x, y, currentHeight],
    };
    const newTiles = [...animatedTiles, newAnimatedTile];
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
    toast.success(`Animated tile added at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeAnimatedTile(index) {
    const newTiles = animatedTiles.filter((_, i) => i !== index);
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
  }

  function addLight(x, y) {
    const newLight = normalizeLight(
      {
        id: `light-${lights.length + 1}`,
        pos: [x, y, currentHeight],
        color: [255, 255, 255],
        density: 1,
        enabled: true,
      },
      lights.length
    );
    const newLights = [...lights, newLight];
    setLights(newLights);
    setSelectedLight(newLights.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { lights: newLights });
    toast.success(`Light "${newLight.id}" added at [${x}, ${y}, ${currentHeight}]`);
  }

  function removeLight(index) {
    const newLights = lights.filter((_, i) => i !== index);
    setLights(newLights);
    setSelectedLight(null);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  function updateLight(index, updates) {
    const newLights = [...lights];
    newLights[index] = { ...newLights[index], ...updates };
    setLights(newLights);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  function duplicateEntity(item, kind) {
    const pos = Array.isArray(item.pos) ? item.pos : [0, 0, 0];
    const cloned = JSON.parse(JSON.stringify(item));
    cloned.id = `${item.id || kind}_copy`;
    cloned.pos = [
      Math.min((cells[0]?.length || 1) - 1, (pos[0] ?? 0) + 1),
      pos[1] ?? 0,
      pos[2] ?? 0,
    ];
    if (kind === 'objects') {
      const next = [...objects, cloned];
      setObjects(next);
      setSelectedObject(next.length - 1);
      pushHistory(cells, heights, attributes, { objects: next });
    } else {
      const next = [...sprites, cloned];
      setSprites(next);
      setSelectedSprite(next.length - 1);
      pushHistory(cells, heights, attributes, { sprites: next });
    }
    toast.success(`Duplicated "${item.id}"`);
  }

  return {
    selectedSprite,
    setSelectedSprite,
    selectedObject,
    setSelectedObject,
    selectedLight,
    setSelectedLight,
    spriteTypeInput,
    setSpriteTypeInput,
    objectTypeInput,
    setObjectTypeInput,
    objectAnimInput,
    setObjectAnimInput,
    objectAnimLoop,
    setObjectAnimLoop,
    objectAnimSpeed,
    setObjectAnimSpeed,
    spriteIdInput,
    setSpriteIdInput,
    spriteFacing,
    setSpriteFacing,
    portalTargetMapInput,
    setPortalTargetMapInput,
    portalTargetPortalInput,
    setPortalTargetPortalInput,
    entityFilter,
    setEntityFilter,
    findEntityAtCell,
    selectPickedEntity,
    addSprite,
    addPortal,
    removeSprite,
    updateSprite,
    addObject,
    removeObject,
    updateObject,
    addAnimatedTile,
    removeAnimatedTile,
    addLight,
    removeLight,
    updateLight,
    duplicateEntity,
  };
}
