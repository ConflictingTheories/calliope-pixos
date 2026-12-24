/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Entities Controller Hook
 * ---------------------------------------------------------------
 * Owns entity selection, placement form state, surface snapping,
 * cell hit-testing, and CRUD operations for sprites, portals,
 * objects, animated tiles/decor, and lights in UnifiedMapEditor.
 */

import { useState, useCallback } from 'react';
import { setEditorMode } from '../mapEditorMachines.js';
import { normalizeLight } from '../model/mapDocument.js';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';
import { computeSnappedPlacement } from '../model/placementSnap.js';
import { instantiatePrefab, syncPrefabInstances } from '../../../core/prefabs/prefabRegistry.js';

/**
 * React hook that manages map entities.
 * @param {{ cells: any, heights: any, attributes: any, currentHeight: number, [key: string]: any }} options - Options object.
 * @returns {Record<string, any>}
 */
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
  visibleSprites = null,
  visibleObjects = null,
  visibleAnimatedTiles = null,
  visibleLights = null,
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
  const [selectedAnimatedTile, setSelectedAnimatedTile] = useState(null);
  const [spriteTypeInput, setSpriteTypeInput] = useState('');
  const [objectTypeInput, setObjectTypeInput] = useState('');
  const [objectAnimInput, setObjectAnimInput] = useState('');
  const [objectAnimLoop, setObjectAnimLoop] = useState(true);
  const [objectAnimSpeed, setObjectAnimSpeed] = useState(1);
  const [spriteIdInput, setSpriteIdInput] = useState('');
  const [spriteFacing, setSpriteFacing] = useState('Down');
  const [placementSnapPreset, setPlacementSnapPreset] = useState('floor_center');
  const [animatedKindInput, setAnimatedKindInput] = useState('tile');
  const [portalTargetMapInput, setPortalTargetMapInput] = useState('');
  const [portalTargetPortalInput, setPortalTargetPortalInput] = useState('');
  const [entityFilter, setEntityFilter] = useState('');

  const pickSprites = visibleSprites || sprites;
  const pickObjects = visibleObjects || objects;
  const pickAnimatedTiles = visibleAnimatedTiles || animatedTiles;
  const pickLights = visibleLights || lights;

  const findEntityAtCell = useCallback(
    (x, y, preferredKind = null) => {
      const atCell = pos =>
        Array.isArray(pos) && Math.round(pos[0]) === x && Math.round(pos[1]) === y;

      if (preferredKind === 'portals') {
        const idx = pickSprites.findIndex(s => s && isPortalSprite(s) && atCell(s.pos));
        if (idx >= 0) return { kind: 'portals', index: idx };
      }
      if (preferredKind === 'sprites') {
        const idx = pickSprites.findIndex(s => s && atCell(s.pos));
        if (idx >= 0) return { kind: 'sprites', index: idx };
      }
      if (preferredKind === 'objects') {
        const idx = pickObjects.findIndex(o => o && atCell(o.pos));
        if (idx >= 0) return { kind: 'objects', index: idx };
      }
      if (preferredKind === 'animatedTiles') {
        const idx = pickAnimatedTiles.findIndex(a => a && atCell(a.pos));
        if (idx >= 0) return { kind: 'animatedTiles', index: idx };
      }
      if (preferredKind === 'lights') {
        const idx = pickLights.findIndex(l => l && atCell(l.pos));
        if (idx >= 0) return { kind: 'lights', index: idx };
      }

      const portalIdx = pickSprites.findIndex(s => s && isPortalSprite(s) && atCell(s.pos));
      if (portalIdx >= 0) return { kind: 'portals', index: portalIdx };

      const spriteIdx = pickSprites.findIndex(s => s && atCell(s.pos));
      if (spriteIdx >= 0) return { kind: 'sprites', index: spriteIdx };

      const objIdx = pickObjects.findIndex(o => o && atCell(o.pos));
      if (objIdx >= 0) return { kind: 'objects', index: objIdx };

      const animIdx = pickAnimatedTiles.findIndex(a => a && atCell(a.pos));
      if (animIdx >= 0) return { kind: 'animatedTiles', index: animIdx };

      const lightIdx = pickLights.findIndex(l => l && atCell(l.pos));
      if (lightIdx >= 0) return { kind: 'lights', index: lightIdx };

      return null;
    },
    [pickSprites, pickObjects, pickAnimatedTiles, pickLights]
  );

  const normalizeKind = kind => {
    if (kind === 'portal' || kind === 'portals') return 'portals';
    if (kind === 'sprite' || kind === 'sprites') return 'sprites';
    if (kind === 'object' || kind === 'objects') return 'objects';
    if (kind === 'animatedTile' || kind === 'animatedTiles') return 'animatedTiles';
    if (kind === 'light' || kind === 'lights') return 'lights';
    return kind;
  };

  const selectPickedEntity = useCallback(
    (picked, cellX, cellY) => {
      setSelectedCell({ x: cellX, y: cellY });
      if (!picked) {
        setSelectedSprite(null);
        setSelectedObject(null);
        setSelectedLight(null);
        setSelectedAnimatedTile(null);
        return false;
      }
      const kind = normalizeKind(picked.kind);
      if (kind === 'portals' || kind === 'sprites') {
        setSelectedSprite(picked.index);
        setSelectedObject(null);
        setSelectedLight(null);
        setSelectedAnimatedTile(null);
        setEditorMode(editorModeMachine, kind);
        return true;
      }
      if (kind === 'objects') {
        setSelectedObject(picked.index);
        setSelectedSprite(null);
        setSelectedLight(null);
        setSelectedAnimatedTile(null);
        setEditorMode(editorModeMachine, 'objects');
        return true;
      }
      if (kind === 'animatedTiles') {
        setSelectedAnimatedTile(picked.index);
        setSelectedSprite(null);
        setSelectedObject(null);
        setSelectedLight(null);
        setEditorMode(editorModeMachine, 'animatedTiles');
        return true;
      }
      if (kind === 'lights') {
        setSelectedLight(picked.index);
        setSelectedSprite(null);
        setSelectedObject(null);
        setSelectedAnimatedTile(null);
        setEditorMode(editorModeMachine, 'lights');
        return true;
      }
      return false;
    },
    [editorModeMachine, setSelectedCell]
  );

  /**
   * @param {number} x - X.
   * @param {number} y - Y.
   * @param {*} [presetOverride] - Preset override.
   */
  function snapForCell(x, y, presetOverride = null) {
    const cellAttr = attributes?.[y]?.[x];
    const groundZ = currentHeight || heights?.[y]?.[x] || 0;
    const upperZ = typeof cellAttr?.upperZ === 'number' ? cellAttr.upperZ : null;
    return computeSnappedPlacement({
      cellX: x,
      cellY: y,
      groundZ,
      upperZ,
      preset: presetOverride || placementSnapPreset || 'floor_center',
      facing: spriteFacing,
    });
  }

  /**
   * Adds sprite.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  function addSprite(x, y) {
    const id = spriteIdInput.trim() || `sprite_${sprites.length + 1}`;
    const type = spriteTypeInput || availableSprites[0] || 'characters/male';
    const snapped = snapForCell(x, y);
    const newSprite = {
      id,
      type,
      pos: snapped.pos,
      facing: snapped.facing,
      ...(snapped.snapPreset !== 'floor_center'
        ? {
            mountSurface: snapped.mountSurface,
            snapPreset: snapped.snapPreset,
            depthBias: snapped.depthBias,
          }
        : {}),
    };
    const newSprites = [...sprites, newSprite];
    setSprites(newSprites);
    setSelectedSprite(newSprites.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Sprite "${id}" placed at [${snapped.pos.join(', ')}]`);
  }

  /**
   * Adds portal.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  function addPortal(x, y) {
    const portalCount = sprites.filter(isPortalSprite).length;
    const id = spriteIdInput.trim() || `portal_${portalCount + 1}`;
    const targetMap = portalTargetMapInput || manifest?.maps?.[0] || '';
    const snapped = snapForCell(x, y);
    const newPortal = {
      id,
      type: 'furniture/portal',
      pos: snapped.pos,
      facing: snapped.facing,
      zones: targetMap ? [targetMap] : [],
      ...(snapped.snapPreset !== 'floor_center'
        ? {
            mountSurface: snapped.mountSurface,
            snapPreset: snapped.snapPreset,
            depthBias: snapped.depthBias,
          }
        : {}),
      ...(portalTargetPortalInput ? { targetPortal: portalTargetPortalInput } : {}),
    };
    const newSprites = [...sprites, newPortal];
    setSprites(newSprites);
    setSelectedSprite(newSprites.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: newSprites });
    toast.success(`Portal "${id}" placed at [${snapped.pos.join(', ')}]`);
  }

  /**
   * Removes sprite.
   * @param {number} index - Index.
   */
  function removeSprite(index) {
    const newSprites = sprites.filter((_, i) => i !== index);
    setSprites(newSprites);
    setSelectedSprite(null);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  /**
   * Updates sprite.
   * @param {number} index - Index.
   * @param {*} updates - Updates.
   */
  function updateSprite(index, updates) {
    const newSprites = [...sprites];
    newSprites[index] = { ...newSprites[index], ...updates };
    setSprites(newSprites);
    pushHistory(cells, heights, attributes, { sprites: newSprites });
  }

  /**
   * Adds object.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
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

  /**
   * Removes object.
   * @param {number} index - Index.
   */
  function removeObject(index) {
    const newObjects = objects.filter((_, i) => i !== index);
    setObjects(newObjects);
    setSelectedObject(null);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  /**
   * Updates object.
   * @param {number} index - Index.
   * @param {*} updates - Updates.
   */
  function updateObject(index, updates) {
    const newObjects = [...objects];
    newObjects[index] = { ...newObjects[index], ...updates };
    setObjects(newObjects);
    pushHistory(cells, heights, attributes, { objects: newObjects });
  }

  /**
   * Adds animated tile.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  function addAnimatedTile(x, y) {
    const type = spriteTypeInput || availableSprites[0] || 'effects/fire';
    const snapped = snapForCell(x, y);
    const newAnimatedTile = {
      id: spriteIdInput.trim() || `anim_${animatedTiles.length + 1}`,
      type,
      kind: animatedKindInput || 'tile',
      pos: snapped.pos,
      facing: snapped.facing,
      mountSurface: snapped.mountSurface,
      snapPreset: snapped.snapPreset,
      depthBias: snapped.depthBias,
      interactive: false,
    };
    const newTiles = [...animatedTiles, newAnimatedTile];
    setAnimatedTiles(newTiles);
    setSelectedAnimatedTile(newTiles.length - 1);
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
    toast.success(`Animated "${type}" placed at [${snapped.pos.join(', ')}]`);
  }

  /**
   * Removes animated tile.
   * @param {number} index - Index.
   */
  function removeAnimatedTile(index) {
    const newTiles = animatedTiles.filter((_, i) => i !== index);
    setAnimatedTiles(newTiles);
    setSelectedAnimatedTile(null);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
  }

  /**
   * Updates animated tile.
   * @param {number} index - Index.
   * @param {*} updates - Updates.
   */
  function updateAnimatedTile(index, updates) {
    const newTiles = [...animatedTiles];
    newTiles[index] = { ...newTiles[index], ...updates };
    setAnimatedTiles(newTiles);
    pushHistory(cells, heights, attributes, { animatedTiles: newTiles });
  }

  /**
   * Adds light.
   * @param {number} x - X.
   * @param {number} y - Y.
   */
  function addLight(x, y) {
    const newLight = normalizeLight(
      {
        id: `light-${lights.length + 1}`,
        pos: [x, y, currentHeight],
        color: [1, 1, 1],
        range: 10,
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

  /**
   * Removes light.
   * @param {number} index - Index.
   */
  function removeLight(index) {
    const newLights = lights.filter((_, i) => i !== index);
    setLights(newLights);
    setSelectedLight(null);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  /**
   * Updates light.
   * @param {number} index - Index.
   * @param {*} updates - Updates.
   */
  function updateLight(index, updates) {
    const newLights = [...lights];
    newLights[index] = { ...newLights[index], ...updates };
    setLights(newLights);
    pushHistory(cells, heights, attributes, { lights: newLights });
  }

  /**
   * @param {{ pos?: { x: number, y: number, z?: number }, id?: string }} item - Item.
   * @param {string} kind - Kind.
   */
  function duplicateEntity(item, kind) {
    const pos = Array.isArray(item.pos) ? item.pos : [0, 0, 0];
    const cloned = structuredClone(item);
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
    } else if (kind === 'animatedTiles') {
      const next = [...animatedTiles, cloned];
      setAnimatedTiles(next);
      setSelectedAnimatedTile(next.length - 1);
      pushHistory(cells, heights, attributes, { animatedTiles: next });
    } else {
      const next = [...sprites, cloned];
      setSprites(next);
      setSelectedSprite(next.length - 1);
      pushHistory(cells, heights, attributes, { sprites: next });
    }
    toast.success(`Duplicated "${item.id}"`);
  }

  /**
   * Samples an existing entity at the clicked cell into active placement inputs (Pick tool).
   * @param {{ kind: string, index: number }|null} picked - Ray-picked or cell-matched entity.
   * @param {number} x - Grid X.
   * @param {number} y - Grid Y.
   * @returns {boolean} True when an entity was sampled.
   */
  function pickEntityAtCell(picked, x, y) {
    if (!picked) return false;
    const kind = normalizeKind(picked.kind);
    if (kind === 'portals') {
      const p = sprites[picked.index];
      if (!p) return false;
      if (p.zones?.[0]) setPortalTargetMapInput(p.zones[0]);
      if (p.targetPortal) setPortalTargetPortalInput(p.targetPortal);
      if (p.facing) setSpriteFacing(p.facing);
      if (p.snapPreset) setPlacementSnapPreset(p.snapPreset);
      setSelectedSprite(picked.index);
      setSelectedCell({ x, y });
      toast.info(`Picked portal "${p.id}"`);
      return true;
    }
    if (kind === 'sprites') {
      const s = sprites[picked.index];
      if (!s) return false;
      if (s.type) setSpriteTypeInput(s.type);
      if (s.facing) setSpriteFacing(s.facing);
      if (s.snapPreset) setPlacementSnapPreset(s.snapPreset);
      setSelectedSprite(picked.index);
      setSelectedCell({ x, y });
      toast.info(`Picked sprite "${s.type || s.id}"`);
      return true;
    }
    if (kind === 'objects') {
      const o = objects[picked.index];
      if (!o) return false;
      if (o.type) setObjectTypeInput(o.type);
      if (o.facing) setSpriteFacing(o.facing);
      if (o.animation) setObjectAnimInput(o.animation);
      setSelectedObject(picked.index);
      setSelectedCell({ x, y });
      toast.info(`Picked object "${o.type || o.id}"`);
      return true;
    }
    if (kind === 'animatedTiles') {
      const a = animatedTiles[picked.index];
      if (!a) return false;
      if (a.type) setSpriteTypeInput(a.type);
      if (a.kind) setAnimatedKindInput(a.kind);
      if (a.facing) setSpriteFacing(a.facing);
      if (a.snapPreset) setPlacementSnapPreset(a.snapPreset);
      setSelectedAnimatedTile(picked.index);
      setSelectedCell({ x, y });
      toast.info(`Picked animated "${a.type || a.id}"`);
      return true;
    }
    if (kind === 'lights') {
      const l = lights[picked.index];
      if (!l) return false;
      setSelectedLight(picked.index);
      setSelectedCell({ x, y });
      toast.info(`Picked light "${l.id}"`);
      return true;
    }
    return false;
  }

  /**
   * Removes an existing entity at the clicked cell (Erase tool in entity sub-modes).
   * @param {{ kind: string, index: number }|null} picked - Ray-picked or cell-matched entity.
   * @returns {boolean} True when an entity was removed.
   */
  function eraseEntityAtCell(picked) {
    if (!picked) return false;
    const kind = normalizeKind(picked.kind);
    if (kind === 'portals' || kind === 'sprites') {
      removeSprite(picked.index);
      return true;
    }
    if (kind === 'objects') {
      removeObject(picked.index);
      return true;
    }
    if (kind === 'animatedTiles') {
      removeAnimatedTile(picked.index);
      return true;
    }
    if (kind === 'lights') {
      removeLight(picked.index);
      return true;
    }
    return false;
  }

  /**
   * Instantiates a reusable entity prefab (sprite + optional light) onto cell (x, y).
   * @param {object} prefab
   * @param {number} x
   * @param {number} y
   * @param {Record<string, any>} [overrides]
   */
  function placePrefabAtCell(prefab, x, y, overrides = {}) {
    const z = currentHeight || heights?.[y]?.[x] || 0;
    const inst = instantiatePrefab(prefab, { x, y, z, overrides });
    const nextSprites = inst.sprite ? [...sprites, inst.sprite] : sprites;
    const nextLights = inst.light ? [...lights, normalizeLight(inst.light, lights.length)] : lights;
    if (inst.sprite) {
      setSprites(nextSprites);
      setSelectedSprite(nextSprites.length - 1);
    }
    if (inst.light) {
      setLights(nextLights);
    }
    setSelectedCell({ x, y });
    pushHistory(cells, heights, attributes, { sprites: nextSprites, lights: nextLights });
    toast.success(`Placed prefab "${prefab?.name || prefab?.id || inst.instanceId}"`);
    return inst;
  }

  /**
   * Propagates updated prefab definitions across all linked map instances.
   * @param {Record<string, object>|Array<object>} prefabs
   */
  function syncMapPrefabs(prefabs) {
    const { mapDoc, updatedCount } = syncPrefabInstances({ sprites, lights }, prefabs);
    if (updatedCount > 0) {
      setSprites(mapDoc.sprites || sprites);
      setLights(mapDoc.lights || lights);
      pushHistory(cells, heights, attributes, {
        sprites: mapDoc.sprites || sprites,
        lights: mapDoc.lights || lights,
      });
      toast.info(`Synced ${updatedCount} prefab instance(s)`);
    }
    return updatedCount;
  }

  return {
    selectedSprite,
    setSelectedSprite,
    selectedObject,
    setSelectedObject,
    selectedLight,
    setSelectedLight,
    selectedAnimatedTile,
    setSelectedAnimatedTile,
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
    placementSnapPreset,
    setPlacementSnapPreset,
    animatedKindInput,
    setAnimatedKindInput,
    portalTargetMapInput,
    setPortalTargetMapInput,
    portalTargetPortalInput,
    setPortalTargetPortalInput,
    entityFilter,
    setEntityFilter,
    findEntityAtCell,
    selectPickedEntity,
    pickEntityAtCell,
    eraseEntityAtCell,
    addSprite,
    addPortal,
    removeSprite,
    updateSprite,
    addObject,
    removeObject,
    updateObject,
    addAnimatedTile,
    removeAnimatedTile,
    updateAnimatedTile,
    addLight,
    removeLight,
    updateLight,
    duplicateEntity,
    placePrefabAtCell,
    syncMapPrefabs,
  };
}
