/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useCallback, useMemo } from 'react';
import {
  DEFAULT_LAYER_VISIBILITY,
  DEFAULT_MARKER_VISIBILITY,
  buildVisibleSceneArrays,
  toggleSoloLayerVisibility,
  countHiddenSceneItems,
} from '../model/sceneVisibility.js';

/**
 * Manages editor-only layer visibility, per-category 3D marker visibility, and
 * per-entity hidden keys for `UnifiedMapEditor`.
 * @param {{
 *   sprites: Array<any>,
 *   objects: Array<any>,
 *   animatedTiles: Array<any>,
 *   lights: Array<any>,
 *   map: Record<string, any>|null,
 * }} params
 */
export function useMapSceneVisibility({ sprites, objects, animatedTiles, lights, map }) {
  const [layerVisibility, setLayerVisibility] = useState(() => ({ ...DEFAULT_LAYER_VISIBILITY }));
  const [markerVisibility, setMarkerVisibility] = useState(() => ({
    ...DEFAULT_MARKER_VISIBILITY,
  }));
  const [hiddenEntityKeys, setHiddenEntityKeys] = useState(() => new Set());

  const toggleSceneLayer = useCallback(layerId => {
    setLayerVisibility(prev => ({ ...prev, [layerId]: prev[layerId] === false }));
  }, []);

  const toggleLayerMarkers = useCallback(layerId => {
    setMarkerVisibility(prev => ({ ...prev, [layerId]: prev[layerId] === false }));
  }, []);

  const soloSceneLayer = useCallback(layerId => {
    setLayerVisibility(prev => toggleSoloLayerVisibility(prev, layerId));
  }, []);

  const toggleSceneEntity = useCallback(visKey => {
    setHiddenEntityKeys(prev => {
      const next = new Set(prev);
      if (next.has(visKey)) next.delete(visKey);
      else next.add(visKey);
      return next;
    });
  }, []);

  const showAllSceneItems = useCallback(() => {
    setLayerVisibility({ ...DEFAULT_LAYER_VISIBILITY });
    setHiddenEntityKeys(new Set());
  }, []);

  const visibleScene = useMemo(
    () =>
      buildVisibleSceneArrays({
        sprites,
        objects,
        animatedTiles,
        lights,
        emitters: map?.emitters,
        decals: Array.isArray(map?.decals) ? map.decals : [],
        triggerVolumes: Array.isArray(map?.triggerVolumes) ? map.triggerVolumes : [],
        reverbZones: Array.isArray(map?.reverbZones) ? map.reverbZones : [],
        layerVisibility,
        hiddenEntityKeys,
      }),
    [
      sprites,
      objects,
      animatedTiles,
      lights,
      map?.emitters,
      map?.decals,
      map?.triggerVolumes,
      map?.reverbZones,
      layerVisibility,
      hiddenEntityKeys,
    ]
  );

  const { totalHidden: hiddenSceneCount } = useMemo(
    () => countHiddenSceneItems(layerVisibility, hiddenEntityKeys),
    [layerVisibility, hiddenEntityKeys]
  );

  return {
    layerVisibility,
    markerVisibility,
    hiddenEntityKeys,
    toggleSceneLayer,
    toggleLayerMarkers,
    soloSceneLayer,
    toggleSceneEntity,
    showAllSceneItems,
    visibleScene,
    hiddenSceneCount,
  };
}

export default useMapSceneVisibility;
