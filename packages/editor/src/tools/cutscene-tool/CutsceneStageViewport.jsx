/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import {
  CutsceneSpeechAndFallbackActors,
  CutsceneDamagePopupsLayer,
} from './CutsceneFallbackLayers.jsx';
import { buildTransitionOverlayStyle } from './model/transitionPreviewStyle.js';

export default function CutsceneStageViewport({
  hasWebGLMap,
  composedX,
  composedY,
  composedScale,
  composedRoll,
  isShaking,
  postFxStyle,
  backdropSrc,
  backdropOptions,
  sceneMode,
  liveMapData,
  liveMapName,
  webglStageCanvasRef,
  liveBubbles,
  liveActors,
  actorSprites,
  mapWidth,
  mapHeight,
  projectWorldPoint3D,
  livePostProcessing,
  liveAtmosphere,
  screenFlash,
  transitionOverlay,
  vfxCanvasRef,
  damagePopups,
}) {
  return (
    <div
      data-scene-viewport="true"
      data-webgl-3d={hasWebGLMap ? 'true' : 'false'}
      data-camera-roll={Math.round(composedRoll)}
      className={`cutscene-player__viewport${isShaking ? ' is-shaking' : ''}`}
      style={{
        ...(hasWebGLMap
          ? {}
          : {
              transform: `translate(${composedX}px, ${composedY}px) scale(${composedScale}) rotate(${composedRoll}deg)`,
            }),
        ...(postFxStyle || {}),
      }}
    >
      <div
        id="backdrop"
        className={`cutscene-player__backdrop${backdropSrc ? ' is-visible' : ''}`}
        style={{
          backgroundImage: backdropSrc ? `url("${backdropSrc}")` : 'none',
          backgroundSize: backdropOptions?.fit === 'contain' ? 'contain' : 'cover',
          transitionDuration: backdropOptions?.fadeIn
            ? `${Number(backdropOptions.fadeIn)}ms`
            : undefined,
        }}
      />
      {sceneMode === 'live' && !backdropSrc && !(liveMapData?.cells?.length > 0) && (
        <div className="world cutscene-player__world">
          <div className="platform cutscene-player__platform" />
        </div>
      )}
      {hasWebGLMap && (
        <div
          aria-label="In-context 3D map backdrop"
          className="cutscene-player__map-backdrop"
          style={
            liveMapData?.skyboxTextureUrl
              ? {
                  backgroundImage: `url("${liveMapData.skyboxTextureUrl}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : undefined
          }
        >
          <canvas
            ref={webglStageCanvasRef}
            data-webgl-stage="true"
            width={640}
            height={360}
            aria-label="2.5HD WebGL cutscene stage"
            className="cutscene-player__webgl-stage"
          />
          {liveMapName && <div className="cutscene-player__map-badge">Map: {liveMapName}</div>}
        </div>
      )}
      <CutsceneSpeechAndFallbackActors
        hasWebGLMap={hasWebGLMap}
        sceneMode={sceneMode}
        backdropSrc={backdropSrc}
        liveBubbles={liveBubbles}
        liveActors={liveActors}
        actorSprites={actorSprites}
        mapWidth={mapWidth}
        mapHeight={mapHeight}
        projectWorldPoint3D={projectWorldPoint3D}
      />

      {livePostProcessing?.focal?.enabled && (
        <div
          className="cutscene-player__focal-overlay"
          aria-hidden="true"
          style={{
            '--focal-y': `${Math.round((livePostProcessing.focal.focusY ?? 0.5) * 100)}%`,
            '--focal-blur': `${Math.min(6, Number(livePostProcessing.focal.blurAmount ?? 1.8))}px`,
          }}
        />
      )}

      {(livePostProcessing?.effects?.vignette || liveAtmosphere?.vignette > 0) && (
        <div className="cutscene-player__vignette-overlay" aria-hidden="true" />
      )}

      {screenFlash && (
        <div
          className="cutscene-player__flash-overlay"
          aria-hidden="true"
          style={{
            background: screenFlash.color || '#ffffff',
            opacity: screenFlash.opacity ?? 0.85,
          }}
        />
      )}

      {transitionOverlay && (
        <div
          data-transition-effect={transitionOverlay.effect}
          className={`cutscene-player__transition-overlay cutscene-player__transition-overlay--${transitionOverlay.effect}`}
          aria-hidden="true"
          style={buildTransitionOverlayStyle(
            transitionOverlay.effect,
            transitionOverlay.direction,
            transitionOverlay.progress ?? 0.65
          )}
        />
      )}

      <canvas
        ref={vfxCanvasRef}
        aria-label="VFX preview layer"
        className="cutscene-player__vfx-canvas"
      />
      <CutsceneDamagePopupsLayer
        damagePopups={damagePopups}
        hasWebGLMap={hasWebGLMap}
        projectWorldPoint3D={projectWorldPoint3D}
      />
    </div>
  );
}
