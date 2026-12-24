import { useCallback } from 'react';
import {
  projectWorldToScreenPercent,
  screenToCell,
  getEffectiveCellTopZ,
} from 'pixospritz-core/engine/core/render/viewport/UnifiedWebGLRenderer.js';
import { buildDefaultMapCamera } from './cutscenePlayerHelpers.js';

/**
 * Provides interactive Director stage callbacks and 3D world/screen projection
 * helpers for `CutscenePlayer` and `CutsceneStageOverlay`.
 *
 * @param {object} params
 * @returns {object} Director action callbacks and 3D projection helpers.
 */
export function useCutsceneDirectorActions({
  hasWebGLMap,
  liveMapData,
  mapWidth,
  mapHeight,
  liveCameraBundle,
  webglStageCanvasRef,
  onInsertDirective,
  setLiveActors,
  setLiveBubbles,
  setBaseCamera,
  scheduleTimer,
}) {
  const handleMoveActor = useCallback(
    (actorId, { x, y, stageX, stageY, commit }) => {
      setLiveActors(prev => {
        const cur = prev[actorId] || { id: actorId, facing: 'S', anim: 'idle', visible: true };
        return { ...prev, [actorId]: { ...cur, x: stageX, y: stageY, mapX: x, mapY: y } };
      });
      if (commit && typeof onInsertDirective === 'function') {
        onInsertDirective(`@sprite ${actorId} walk ${x} ${y} [duration=550,ease=smoothstep]`);
      }
    },
    [onInsertDirective, setLiveActors]
  );

  const handleResetCamera = useCallback(() => {
    setBaseCamera(buildDefaultMapCamera(liveMapData, mapWidth, mapHeight));
  }, [liveMapData, mapWidth, mapHeight, setBaseCamera]);

  const handlePreviewActorAction = useCallback(
    ({ actorId, actionKind, animName, facing, x, y, bubbleText }) => {
      if (!actorId) return;
      if (actionKind === 'bubble') {
        setLiveBubbles(prev => ({ ...prev, [actorId]: bubbleText || '!' }));
        scheduleTimer(() => {
          setLiveBubbles(prev => {
            const next = { ...prev };
            delete next[actorId];
            return next;
          });
        }, 1600);
        return;
      }
      setLiveActors(prev => {
        const cur = prev[actorId] || {
          id: actorId,
          facing: 'S',
          anim: 'idle',
          visible: true,
        };
        return {
          ...prev,
          [actorId]: {
            ...cur,
            ...(actionKind === 'walk' || actionKind === 'teleport' ? { mapX: x, mapY: y } : {}),
            ...(actionKind === 'walk' || actionKind === 'anim' ? { anim: animName } : {}),
            ...(actionKind === 'face' ? { facing } : {}),
          },
        };
      });
    },
    [setLiveActors, setLiveBubbles, scheduleTimer]
  );

  const projectWorldPoint3D = useCallback(
    (mx, my, mz = 0) => {
      if (!hasWebGLMap) return null;
      const topZ =
        mz ||
        Math.max(
          0,
          getEffectiveCellTopZ(
            liveMapData.cells,
            liveMapData.heights || [],
            liveMapData.tiles || {},
            liveMapData.geometry || {},
            Math.floor(mx),
            Math.floor(my)
          )
        );
      const projected = projectWorldToScreenPercent(
        mx + 0.5,
        my + 0.5,
        topZ,
        liveCameraBundle.projectionMatrix,
        liveCameraBundle.viewMatrix
      );
      return projected ? { x: projected.x, y: projected.y } : null;
    },
    [hasWebGLMap, liveMapData, liveCameraBundle]
  );

  const unprojectStagePoint3D = useCallback(
    (stageX, stageY, rect) => {
      if (!hasWebGLMap || !webglStageCanvasRef.current || !rect?.width || !rect?.height) {
        return null;
      }
      const screenX = (stageX / 100) * rect.width;
      const screenY = (stageY / 100) * rect.height;
      const cell = screenToCell(
        screenX,
        screenY,
        liveCameraBundle.cam,
        webglStageCanvasRef.current,
        {
          cells: liveMapData.cells,
          heights: liveMapData.heights || [],
          tiles: liveMapData.tiles || {},
          geometry: liveMapData.geometry || {},
          viewMode: '3D',
        }
      );
      return cell ? { x: cell.x, y: cell.y } : null;
    },
    [hasWebGLMap, liveCameraBundle, liveMapData, webglStageCanvasRef]
  );

  return {
    handleMoveActor,
    handleResetCamera,
    handlePreviewActorAction,
    projectWorldPoint3D,
    unprojectStagePoint3D,
  };
}
