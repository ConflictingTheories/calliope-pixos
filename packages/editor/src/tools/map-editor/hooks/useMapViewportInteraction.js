/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Viewport Interaction Hook
 * ---------------------------------------------------------------
 * Handles cell hover, drag-painting strokes, 3D ray-box picking for
 * tiles/objects/sprites/lights, and entity/tile click dispatch.
 */

import { useCallback, useEffect } from 'react';
import { paintStart, paintMove, paintEnd } from '../mapEditorMachines.js';
import { pickViewportTarget } from '../render/mapWebGLRenderer.js';

/**
 * React hook that manages map viewport interaction.
 * @param {{ cells: any, heights: any, tiles: any, geometry: any, [key: string]: any }} options - Options object.
 * @returns {{ handleCellHover: any, handleCellClick: any }}
 */
export function useMapViewportInteraction({
  cells,
  heights,
  tiles,
  geometry,
  sprites = [],
  objects = [],
  lights = [],
  modelMeshCacheRef = null,
  spritePreviewCacheRef = null,
  viewMode,
  glStateRef,
  setHoveredCell,
  setHoveredEntity = null,
  setSelectedCell,
  currentTool,
  rectStart,
  setRectStart,
  lineStart,
  setLineStart,
  editorModeMachine,
  paintingMachine,
  lastPaintedCell,
  strokeActiveRef,
  cellCallbacksRef,
  findEntityAtCell,
  selectPickedEntity,
  onOpenContextMenu = null,
}) {
  // Safety teardown: prevent stuck paint strokes if window loses focus mid-drag.
  useEffect(() => {
    const endActiveStroke = () => {
      if (paintingMachine.matches('painting') || strokeActiveRef.current) {
        strokeActiveRef.current = false;
        paintEnd(paintingMachine);
      }
    };
    window.addEventListener('blur', endActiveStroke);
    return () => window.removeEventListener('blur', endActiveStroke);
  }, [paintingMachine, strokeActiveRef]);

  const handleCellHover = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return false;
      const picked = pickViewportTarget(screenX, screenY, camera, glStateRef.current?.gl?.canvas, {
        cells,
        heights,
        tiles,
        geometry,
        sprites,
        objects,
        lights,
        modelMeshCache: modelMeshCacheRef?.current || null,
        spritePreviewCache: spritePreviewCacheRef?.current || null,
        viewMode,
      });
      const cellCoords = picked.cell;
      const entityHit = picked.entity;
      let hoverChanged = false;
      setHoveredCell(prev => {
        if (prev?.x === cellCoords?.x && prev?.y === cellCoords?.y) return prev;
        hoverChanged = true;
        return cellCoords;
      });
      if (setHoveredEntity) {
        setHoveredEntity(prev => {
          if (prev?.kind === entityHit?.kind && prev?.index === entityHit?.index) return prev;
          hoverChanged = true;
          return entityHit;
        });
      }

      if (
        paintingMachine.matches('painting') &&
        event &&
        typeof event.buttons === 'number' &&
        !(event.buttons & 1)
      ) {
        strokeActiveRef.current = false;
        paintEnd(paintingMachine);
        return hoverChanged;
      }

      if (
        editorModeMachine.matches('tiles') &&
        (currentTool === 'paint' || currentTool === 'erase' || currentTool === 'height') &&
        paintingMachine.matches('painting') &&
        cellCoords
      ) {
        const { x, y } = cellCoords;
        if (!lastPaintedCell || lastPaintedCell.x !== x || lastPaintedCell.y !== y) {
          const isErase = currentTool === 'erase';
          const opts = { replaceTop: strokeActiveRef.current };
          if (currentTool === 'height') {
            if (lastPaintedCell) {
              cellCallbacksRef.current.paintHeightLine(
                lastPaintedCell.x,
                lastPaintedCell.y,
                x,
                y,
                opts
              );
            } else {
              cellCallbacksRef.current.paintHeightCell(x, y, opts);
            }
          } else if (isErase) {
            if (lastPaintedCell) {
              cellCallbacksRef.current.eraseLine(lastPaintedCell.x, lastPaintedCell.y, x, y, opts);
            } else {
              cellCallbacksRef.current.eraseCell(x, y, opts);
            }
          } else if (lastPaintedCell) {
            cellCallbacksRef.current.paintLine(lastPaintedCell.x, lastPaintedCell.y, x, y, opts);
          } else {
            cellCallbacksRef.current.paintCell(x, y, opts);
          }
          strokeActiveRef.current = true;
          paintMove(paintingMachine, { x, y });
          hoverChanged = true;
        }
      }
      return hoverChanged;
    },
    [
      cells,
      heights,
      tiles,
      geometry,
      sprites,
      objects,
      lights,
      modelMeshCacheRef,
      spritePreviewCacheRef,
      viewMode,
      glStateRef,
      setHoveredCell,
      setHoveredEntity,
      paintingMachine,
      lastPaintedCell,
      currentTool,
      editorModeMachine,
      strokeActiveRef,
      cellCallbacksRef,
    ]
  );

  const handleCellClick = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return;
      const picked = pickViewportTarget(screenX, screenY, camera, glStateRef.current?.gl?.canvas, {
        cells,
        heights,
        tiles,
        geometry,
        sprites,
        objects,
        lights,
        modelMeshCache: modelMeshCacheRef?.current || null,
        spritePreviewCache: spritePreviewCacheRef?.current || null,
        viewMode,
      });
      const cellCoords = picked.cell;
      const rayEntity = picked.entity;
      if (!cellCoords && !rayEntity) return;

      const x = cellCoords?.x ?? rayEntity?.x ?? 0;
      const y = cellCoords?.y ?? rayEntity?.y ?? 0;
      const isRight = event.button === 2 || event.type === 'contextmenu';
      if (event.type === 'contextmenu' && onOpenContextMenu) {
        const hitEntity = rayEntity || findEntityAtCell(x, y);
        if (hitEntity) {
          selectPickedEntity(hitEntity, hitEntity.x ?? x, hitEntity.y ?? y);
        } else if (cellCoords) {
          setSelectedCell(cellCoords);
        }
        onOpenContextMenu({
          x: event.clientX ?? 240,
          y: event.clientY ?? 240,
          cell: cellCoords,
          entity: hitEntity,
        });
        return;
      }
      const forceSelect = currentTool === 'select' || event?.altKey || event?.metaKey;
      if (forceSelect) {
        selectPickedEntity(rayEntity || findEntityAtCell(x, y), x, y);
        return;
      }

      const handleEntityTool = (preferredKind, rayMatches, onPlace) => {
        if (currentTool === 'pick' || (isRight && currentTool !== 'erase')) {
          const hit = rayMatches(rayEntity)
            ? rayEntity
            : findEntityAtCell(x, y, preferredKind) || rayEntity || findEntityAtCell(x, y);
          if (!cellCallbacksRef.current.pickEntityAtCell?.(hit, x, y)) {
            cellCallbacksRef.current.pickCell?.(x, y);
          }
          return true;
        }
        if (currentTool === 'erase') {
          if (event.type === 'click' && event.button === 0) {
            const hit = rayMatches(rayEntity) ? rayEntity : findEntityAtCell(x, y, preferredKind);
            cellCallbacksRef.current.eraseEntityAtCell?.(hit);
          }
          return true;
        }
        if (event.type === 'click' && event.button === 0) {
          const existing = rayMatches(rayEntity)
            ? rayEntity
            : findEntityAtCell(x, y, preferredKind);
          if (existing) selectPickedEntity(existing, existing.x ?? x, existing.y ?? y);
          else onPlace(x, y);
        }
        return true;
      };

      if (editorModeMachine.matches('portals')) {
        handleEntityTool(
          'portals',
          r => r?.kind === 'portal',
          (cx, cy) => cellCallbacksRef.current.addPortal(cx, cy)
        );
        return;
      }
      if (editorModeMachine.matches('sprites')) {
        handleEntityTool(
          'sprites',
          r => r && (r.kind === 'sprite' || r.kind === 'portal'),
          (cx, cy) => cellCallbacksRef.current.addSprite(cx, cy)
        );
        return;
      }
      if (editorModeMachine.matches('objects')) {
        handleEntityTool(
          'objects',
          r => r?.kind === 'object',
          (cx, cy) => cellCallbacksRef.current.addObject(cx, cy)
        );
        return;
      }
      if (editorModeMachine.matches('animatedTiles')) {
        handleEntityTool(
          'animatedTiles',
          r => r?.kind === 'animatedTile',
          (cx, cy) => cellCallbacksRef.current.addAnimatedTile(cx, cy)
        );
        return;
      }
      if (editorModeMachine.matches('attributes')) {
        if (currentTool === 'pick' || isRight) {
          cellCallbacksRef.current.pickCell?.(x, y);
        } else if (event.type === 'click' && event.button === 0) {
          setSelectedCell({ x, y });
        }
        return;
      }
      if (editorModeMachine.matches('lights')) {
        handleEntityTool(
          'lights',
          r => r?.kind === 'light',
          (cx, cy) => cellCallbacksRef.current.addLight(cx, cy)
        );
        return;
      }

      if (editorModeMachine.matches('tiles')) {
        const isLeft = event.button === 0;
        const isRight = event.button === 2 || event.type === 'contextmenu';
        if (currentTool === 'pick' || (isRight && currentTool !== 'erase')) {
          cellCallbacksRef.current.pickCell(x, y);
        } else if (currentTool === 'fill' && isLeft) {
          cellCallbacksRef.current.fillCell(x, y);
        } else if (currentTool === 'rect' && isLeft) {
          if (!rectStart) {
            setRectStart({ x, y });
            setSelectedCell({ x, y });
          } else {
            cellCallbacksRef.current.paintRect(rectStart.x, rectStart.y, x, y);
            setRectStart(null);
          }
        } else if (currentTool === 'line' && isLeft) {
          if (!lineStart) {
            setLineStart({ x, y });
            setSelectedCell({ x, y });
          } else {
            cellCallbacksRef.current.paintLine(lineStart.x, lineStart.y, x, y);
            setLineStart(null);
          }
        } else if (currentTool === 'height' && isLeft) {
          cellCallbacksRef.current.paintHeightCell(x, y);
          if (event.type === 'pointerdown') {
            strokeActiveRef.current = true;
            paintStart(paintingMachine, { x, y });
          }
        } else if (currentTool === 'erase') {
          cellCallbacksRef.current.eraseCell(x, y);
          if (event.type === 'pointerdown') {
            strokeActiveRef.current = true;
            paintStart(paintingMachine, { x, y });
          }
        } else if (currentTool === 'paint' && isLeft) {
          cellCallbacksRef.current.paintCell(x, y);
          if (event.type === 'pointerdown') {
            strokeActiveRef.current = true;
            paintStart(paintingMachine, { x, y });
          }
        }
      }
    },
    [
      cells,
      heights,
      tiles,
      geometry,
      sprites,
      objects,
      lights,
      modelMeshCacheRef,
      spritePreviewCacheRef,
      viewMode,
      glStateRef,
      currentTool,
      rectStart,
      setRectStart,
      lineStart,
      setLineStart,
      setSelectedCell,
      editorModeMachine,
      paintingMachine,
      strokeActiveRef,
      cellCallbacksRef,
      findEntityAtCell,
      selectPickedEntity,
      onOpenContextMenu,
    ]
  );

  return { handleCellHover, handleCellClick };
}
