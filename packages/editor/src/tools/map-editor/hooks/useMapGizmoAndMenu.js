/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { setEditorMode } from '../mapEditorMachines.js';
import {
  SNAP_MODES,
  selectEntitiesInMarquee,
  snapEntityPosition,
} from '../model/transformAndMarquee.js';

/**
 * Resolves the active 3D Transform Gizmo target, binds W/E/R transform hotkeys,
 * and builds right-click context menu action handlers for UnifiedMapEditor.
 */
export function useMapGizmoAndMenu({
  editorMode,
  editorModeMachine,
  entities,
  brush,
  sprites,
  setSprites,
  objects,
  setObjects,
  lights,
  setLights,
  animatedTiles,
  cells,
  heights,
  attributes,
  setAttributes,
  setMap,
  setDirty,
  setGizmoMode,
  setLeftPanelOpen,
  setSidebarTab,
  pushHistory,
  onCreateAsset,
  onOpenAsset,
  toast,
}) {
  const [snapMode, setSnapMode] = useState(SNAP_MODES.GRID);
  const cycleSnapMode = useCallback(() => {
    setSnapMode(prev =>
      prev === SNAP_MODES.GRID
        ? SNAP_MODES.HALF_GRID
        : prev === SNAP_MODES.HALF_GRID
          ? SNAP_MODES.FREE
          : SNAP_MODES.GRID
    );
  }, []);

  const wrapSnappedUpdate = useCallback(
    updateFn => (idx, updates) => {
      if (updates && Array.isArray(updates.pos)) {
        return updateFn(idx, {
          ...updates,
          pos: snapEntityPosition(updates.pos, { snapMode }),
        });
      }
      return updateFn(idx, updates);
    },
    [snapMode]
  );

  const selectMarqueeEntities = useCallback(
    (marqueeRect, projectFn) =>
      selectEntitiesInMarquee(marqueeRect, { sprites, objects, lights }, projectFn),
    [sprites, objects, lights]
  );

  const activeGizmoTarget = useMemo(() => {
    if (
      (editorMode === 'sprites' || editorMode === 'portals') &&
      entities.selectedSprite != null &&
      sprites[entities.selectedSprite]
    ) {
      return {
        entity: sprites[entities.selectedSprite],
        kind: editorMode,
        index: entities.selectedSprite,
        update: wrapSnappedUpdate(entities.updateSprite),
      };
    }
    if (
      editorMode === 'objects' &&
      entities.selectedObject != null &&
      objects[entities.selectedObject]
    ) {
      return {
        entity: objects[entities.selectedObject],
        kind: 'objects',
        index: entities.selectedObject,
        update: wrapSnappedUpdate(entities.updateObject),
      };
    }
    if (
      editorMode === 'lights' &&
      entities.selectedLight != null &&
      lights[entities.selectedLight]
    ) {
      return {
        entity: lights[entities.selectedLight],
        kind: 'light',
        index: entities.selectedLight,
        update: wrapSnappedUpdate(entities.updateLight),
      };
    }
    if (
      editorMode === 'animatedTiles' &&
      entities.selectedAnimatedTile != null &&
      animatedTiles[entities.selectedAnimatedTile]
    ) {
      return {
        entity: animatedTiles[entities.selectedAnimatedTile],
        kind: 'animatedTile',
        index: entities.selectedAnimatedTile,
        update: wrapSnappedUpdate(entities.updateAnimatedTile),
      };
    }
    return null;
  }, [editorMode, entities, sprites, objects, lights, animatedTiles, wrapSnappedUpdate]);

  useEffect(() => {
    if (!activeGizmoTarget) return undefined;
    const onKey = e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        e.target?.isContentEditable
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'w') {
        e.preventDefault();
        e.stopPropagation();
        setGizmoMode('translate');
      } else if (k === 'e' && activeGizmoTarget.kind === 'objects') {
        e.preventDefault();
        e.stopPropagation();
        setGizmoMode('rotate');
      } else if (k === 'r' && activeGizmoTarget.kind === 'objects') {
        e.preventDefault();
        e.stopPropagation();
        setGizmoMode('scale');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGizmoTarget, setGizmoMode]);

  const contextMenuActions = useMemo(
    () => ({
      setTransformMode: mode => setGizmoMode(mode),
      pickTile: (cx, cy) => brush.pickCell(cx, cy),
      toggleCellBlocked: (cx, cy) => {
        if (!setAttributes || !attributes?.[cy]) return;
        const nextAttrs = structuredClone(attributes);
        const cur = nextAttrs[cy][cx] || {};
        const nextBlocked = !(cur.blocked || cur.solid);
        nextAttrs[cy][cx] = { ...cur, blocked: nextBlocked };
        setAttributes(nextAttrs);
        pushHistory(cells, heights, nextAttrs);
        toast.info(
          nextBlocked ? `Marked (${cx}, ${cy}) blocked` : `Marked (${cx}, ${cy}) walkable`
        );
      },
      placeSprite: (cx, cy) => {
        setEditorMode(editorModeMachine, 'sprites');
        entities.addSprite(cx, cy);
      },
      placePortal: (cx, cy) => {
        setEditorMode(editorModeMachine, 'portals');
        entities.addPortal(cx, cy);
      },
      placeObject: (cx, cy) => {
        setEditorMode(editorModeMachine, 'objects');
        entities.addObject(cx, cy);
      },
      placeLight: (cx, cy) => {
        setEditorMode(editorModeMachine, 'lights');
        entities.addLight(cx, cy);
      },
      addTriggerVolume: (cx, cy) => {
        const cz = heights[cy]?.[cx] ?? 0;
        const nextVol = {
          id: `volume_${Date.now()}`,
          shape: 'aabb',
          min: [cx, cy, cz],
          max: [cx + 2, cy + 2, cz + 2],
          onEnter: '',
          onExit: '',
          onlyAvatar: true,
        };
        setMap(prev => ({
          ...(prev || {}),
          triggerVolumes: [...(prev?.triggerVolumes || []), nextVol],
        }));
        setEditorMode(editorModeMachine, 'triggers');
        setDirty(true);
        toast.success(`Added trigger volume at (${cx}, ${cy})`);
      },
      addCallbackScript: async hit => {
        const cleanId = String(hit.id || `${hit.kind}_${hit.index}`)
          .replace(/[^a-z0-9_-]+/gi, '_')
          .toLowerCase();
        const scriptPath = `scripts/${cleanId}_interact.pxs`;
        if (hit.kind === 'object') {
          entities.updateObject(hit.index, { selectTrigger: scriptPath });
        } else if (hit.kind === 'sprite' || hit.kind === 'portal') {
          entities.updateSprite(hit.index, { selectTrigger: scriptPath });
        }
        if (onCreateAsset) {
          try {
            await onCreateAsset(scriptPath);
          } catch {
            onOpenAsset?.(scriptPath);
          }
        } else {
          onOpenAsset?.(scriptPath);
        }
        toast.success(`Linked callback ${scriptPath}`);
      },
      attachCutscene: async hit => {
        const cleanId = String(hit.id || `${hit.kind}_${hit.index}`)
          .replace(/[^a-z0-9_-]+/gi, '_')
          .toLowerCase();
        const pxcPath = `cutscenes/${cleanId}_scene.pxc`;
        if (hit.kind === 'object') {
          entities.updateObject(hit.index, { cutscene: pxcPath });
        } else if (hit.kind === 'sprite' || hit.kind === 'portal') {
          entities.updateSprite(hit.index, { cutscene: pxcPath });
        }
        if (onCreateAsset) {
          try {
            await onCreateAsset(pxcPath);
          } catch {
            onOpenAsset?.(pxcPath);
          }
        } else {
          onOpenAsset?.(pxcPath);
        }
        toast.success(`Attached cutscene ${pxcPath}`);
      },
      applyZoneShader: () => {
        setEditorMode(editorModeMachine, 'skybox');
        setLeftPanelOpen(true);
        setSidebarTab('tools');
        toast.info('Opened Atmosphere, Skybox & Shaders panel for this zone.');
      },
      duplicateEntity: hit => {
        if (hit.kind === 'object' && objects[hit.index]) {
          const copy = structuredClone(objects[hit.index]);
          copy.id = `${copy.id || 'obj'}_copy`;
          copy.pos = [(copy.pos?.[0] ?? 0) + 1, copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
          const next = [...objects, copy];
          setObjects(next);
          entities.setSelectedObject(next.length - 1);
          pushHistory(cells, heights, attributes, { objects: next });
        } else if (hit.kind === 'light' && lights[hit.index]) {
          const copy = structuredClone(lights[hit.index]);
          copy.id = `${copy.id || 'light'}_copy`;
          copy.pos = [(copy.pos?.[0] ?? 0) + 1, copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
          const next = [...lights, copy];
          setLights(next);
          entities.setSelectedLight(next.length - 1);
          pushHistory(cells, heights, attributes, { lights: next });
        } else if (sprites[hit.index]) {
          const copy = structuredClone(sprites[hit.index]);
          copy.id = `${copy.id || 'sprite'}_copy`;
          copy.pos = [(copy.pos?.[0] ?? 0) + 1, copy.pos?.[1] ?? 0, copy.pos?.[2] ?? 0];
          const next = [...sprites, copy];
          setSprites(next);
          entities.setSelectedSprite(next.length - 1);
          pushHistory(cells, heights, attributes, { sprites: next });
        }
      },
      deleteEntity: hit => {
        entities.eraseEntityAtCell?.(hit);
      },
    }),
    [
      brush,
      editorModeMachine,
      entities,
      heights,
      cells,
      attributes,
      setAttributes,
      sprites,
      setSprites,
      objects,
      setObjects,
      lights,
      setLights,
      setMap,
      setDirty,
      setGizmoMode,
      setLeftPanelOpen,
      setSidebarTab,
      pushHistory,
      onCreateAsset,
      onOpenAsset,
      toast,
    ]
  );

  return {
    activeGizmoTarget,
    contextMenuActions,
    snapMode,
    setSnapMode,
    cycleSnapMode,
    selectMarqueeEntities,
  };
}
