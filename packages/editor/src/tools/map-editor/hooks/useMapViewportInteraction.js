/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Viewport Interaction Hook
 * ---------------------------------------------------------------
 * Handles cell hover, drag-painting strokes, ray-box cell picking,
 * and entity/tile click dispatch for MapCanvas.
 */

import { useCallback } from 'react';
import { paintStart, paintMove, paintEnd } from '../mapEditorMachines.js';
import { screenToCell } from '../render/mapWebGLRenderer.js';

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
  viewMode,
  glStateRef,
  setHoveredCell,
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
}) {
  const handleCellHover = useCallback(
    (screenX, screenY, camera, event) => {
      if (!cells.length) return;
      const cellCoords = screenToCell(screenX, screenY, camera, glStateRef.current?.gl?.canvas, {
        cells,
        heights,
        tiles,
        geometry,
        viewMode,
      });
      let cellChanged = false;
      setHoveredCell(prev => {
        if (prev?.x === cellCoords?.x && prev?.y === cellCoords?.y) return prev;
        cellChanged = true;
        return cellCoords;
      });

      if (
        paintingMachine.matches('painting') &&
        event &&
        typeof event.buttons === 'number' &&
        !(event.buttons & 1)
      ) {
        strokeActiveRef.current = false;
        paintEnd(paintingMachine);
        return;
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
        }
      }
      return cellChanged;
    },
    [
      cells,
      heights,
      tiles,
      geometry,
      viewMode,
      glStateRef,
      setHoveredCell,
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
      const cellCoords = screenToCell(screenX, screenY, camera, glStateRef.current?.gl?.canvas, {
        cells,
        heights,
        tiles,
        geometry,
        viewMode,
      });
      if (!cellCoords) return;

      const { x, y } = cellCoords;
      const forceSelect = currentTool === 'select' || event?.altKey || event?.metaKey;
      if (forceSelect) {
        selectPickedEntity(findEntityAtCell(x, y), x, y);
        return;
      }

      if (editorModeMachine.matches('portals')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'portals');
          if (existing) selectPickedEntity(existing, x, y);
          else cellCallbacksRef.current.addPortal(x, y);
        }
        return;
      }
      if (editorModeMachine.matches('sprites')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'sprites');
          if (existing) selectPickedEntity(existing, x, y);
          else cellCallbacksRef.current.addSprite(x, y);
        }
        return;
      }
      if (editorModeMachine.matches('objects')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'objects');
          if (existing) selectPickedEntity(existing, x, y);
          else cellCallbacksRef.current.addObject(x, y);
        }
        return;
      }
      if (editorModeMachine.matches('animatedTiles')) {
        if (event.type === 'click' && event.button === 0) {
          cellCallbacksRef.current.addAnimatedTile(x, y);
        }
        return;
      }
      if (editorModeMachine.matches('attributes')) {
        if (event.type === 'click' && event.button === 0) setSelectedCell({ x, y });
        return;
      }
      if (editorModeMachine.matches('lights')) {
        if (event.type === 'click' && event.button === 0) {
          const existing = findEntityAtCell(x, y, 'lights');
          if (existing) selectPickedEntity(existing, x, y);
          else cellCallbacksRef.current.addLight(x, y);
        }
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
    ]
  );

  return { handleCellHover, handleCellClick };
}
