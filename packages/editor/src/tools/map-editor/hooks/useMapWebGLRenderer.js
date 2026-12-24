/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  createMapGLState,
  disposeMapGLState,
  initMapGLProgram,
  loadMapGLAtlasTexture,
  renderMapGLFrame,
} from '../render/mapWebGLRenderer.js';

/**
 * Owns the Map Editor's WebGL2 viewport renderer state, atlas texture loading,
 * camera pose/preset state, render view flags, and frame draw callback.
 *
 * @param {object} options
 */
export function useMapWebGLRenderer({
  cells,
  heights,
  attributes,
  selectedCell,
  hoveredCellRef,
  hoveredEntityRef,
  overlayStateRef,
  entities,
  tiles,
  geometry,
  tileset,
  textureAtlas,
  visibleScene,
  markerVisibility,
  lightsEnabled,
  heightHeatmap,
  map,
  viewMode,
  pkg,
}) {
  const [viewFlags, setViewFlags] = useState({
    shadows: true,
    textures: true,
    atmosphere: true,
    wireframe: false,
  });
  const [modelTexVersion, setModelTexVersion] = useState(0);
  const toggleViewFlag = key => setViewFlags(prev => ({ ...prev, [key]: !prev[key] }));
  const [cameraPreset, setCameraPreset] = useState(null);
  const [cameraPose, setCameraPose] = useState({
    angleX: ((90 - 42) * Math.PI) / 180,
    angleY: 0,
  });
  const handleCameraChange = useCallback(cam => {
    if (!cam) return;
    setCameraPose(prev =>
      Math.abs(prev.angleX - cam.angleX) < 0.005 && Math.abs(prev.angleY - cam.angleY) < 0.005
        ? prev
        : { angleX: cam.angleX, angleY: cam.angleY }
    );
  }, []);

  const [atlasImage, setAtlasImage] = useState(null);
  const cameraMatricesRef = useRef({ projectionMatrix: null, viewMatrix: null });
  const glStateRef = useRef(null);
  if (!glStateRef.current) glStateRef.current = createMapGLState();
  const textureAtlasRef = useRef(textureAtlas);
  textureAtlasRef.current = textureAtlas;

  const cameraSeed = useMemo(
    () => ({
      distance: 25,
      angleX: ((90 - 42) * Math.PI) / 180,
      angleY: 0,
      centerX: (cells[0]?.length || 16) / 2,
      centerY: (cells.length || 16) / 2,
      centerZ: 0,
    }),
    [cells.length, cells[0]?.length]
  );

  useEffect(() => () => disposeMapGLState(glStateRef.current), []);

  useEffect(() => {
    if (!textureAtlas || !glStateRef.current?.gl) return undefined;
    return loadMapGLAtlasTexture(glStateRef.current, textureAtlas, setAtlasImage);
  }, [textureAtlas]);

  const handleWebGLInit = useCallback(gl => {
    initMapGLProgram(glStateRef.current, gl, textureAtlasRef.current, setAtlasImage);
  }, []);

  const handleRender = useCallback(
    (gl, projectionMatrix, viewMatrix, camera, showGridFlag, cameraPos, frameTimeSec) => {
      cameraMatricesRef.current = { projectionMatrix, viewMatrix };
      renderMapGLFrame(
        glStateRef.current,
        gl,
        projectionMatrix,
        viewMatrix,
        camera,
        showGridFlag,
        cameraPos,
        {
          cells,
          heights,
          attributes,
          selectedCell,
          hoveredCell: hoveredCellRef.current,
          hoveredEntity: hoveredEntityRef.current,
          ...overlayStateRef.current,
          selectedSprite: entities.selectedSprite,
          selectedObject: entities.selectedObject,
          selectedLight: entities.selectedLight,
          tiles,
          geometry,
          tileset,
          showTiles: visibleScene.showTiles,
          sprites: visibleScene.visibleSprites,
          objects: visibleScene.visibleObjects,
          animatedTiles: visibleScene.visibleAnimatedTiles,
          lights: visibleScene.visibleLights,
          lightsEnabled,
          shadowsEnabled: viewFlags.shadows,
          texturesEnabled: viewFlags.textures,
          atmosphereEnabled: viewFlags.atmosphere,
          wireframeEnabled: viewFlags.wireframe,
          onTextureLoaded: () => setModelTexVersion(v => v + 1),
          heightHeatmap,
          atmosphere: map?.atmosphere,
          postProcessing: map?.postProcessing,
          viewMode,
          emitters: visibleScene.visibleEmitters,
          decals: visibleScene.visibleDecals,
          triggerVolumes: visibleScene.visibleTriggerVolumes,
          reverbZones: visibleScene.visibleReverbZones,
          modelMeshCache: pkg.modelMeshCacheRef.current,
          spritePreviewCache: pkg.spritePreviewCacheRef.current,
          markerVisibility,
        },
        frameTimeSec
      );
    },
    [
      cells,
      heights,
      attributes,
      selectedCell,
      hoveredCellRef,
      hoveredEntityRef,
      overlayStateRef,
      entities.selectedSprite,
      entities.selectedObject,
      entities.selectedLight,
      tiles,
      geometry,
      tileset,
      visibleScene,
      markerVisibility,
      lightsEnabled,
      viewFlags,
      heightHeatmap,
      map?.atmosphere,
      map?.postProcessing,
      viewMode,
      pkg.modelMeshCacheRef,
      pkg.spritePreviewCacheRef,
      pkg.modelMeshVersion,
      pkg.spritePreviewVersion,
      modelTexVersion,
      atlasImage,
    ]
  );

  return {
    glStateRef,
    cameraMatricesRef,
    atlasImage,
    viewFlags,
    setViewFlags,
    toggleViewFlag,
    cameraSeed,
    cameraPreset,
    setCameraPreset,
    cameraPose,
    handleCameraChange,
    handleWebGLInit,
    handleRender,
  };
}
