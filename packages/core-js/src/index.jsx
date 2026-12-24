/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useMemo } from 'react';
// WebGL Component
import WebGLView from '@Components/WebGLView.jsx';
// Pixos Spritz Provider
import SpritzProvider from '@Spritz/player.js';
// Style Plugin
import './css/pixos.css';

/**
 * @param {{ zipData: any, preValidatedArchive: Record<string, any>, manifest: any, width?: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function Pixos({
  zipData,
  preValidatedArchive,
  manifest,
  manifestData,
  gameTitle,
  width = 1280,
  height = 720,
  controlsHint,
  showTouchControls,
  touchConfig,
  onTouchDirectionModeChange,
  fontUrl,
  onEngineReady,
  onErrorDismiss,
}) {
  // Instantiate a fresh SpritzProvider whenever primary source props change
  const { spritz, instanceKey } = useMemo(
    () => ({
      spritz: new SpritzProvider(),
      instanceKey: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    }),
    [zipData, preValidatedArchive, manifest]
  );

  return (
    <div
      style={{
        margin: 0,
        width: '100%',
        height: '100%',
        minHeight: '240px',
        maxHeight: '1080px',
      }}
    >
      <WebGLView
        className="pixos"
        key={`pixos-${instanceKey}`}
        width={width ?? 1280}
        height={height ?? 720}
        SpritzProvider={spritz}
        zipData={zipData ?? ''}
        preValidatedArchive={preValidatedArchive ?? null}
        manifest={manifest}
        manifestData={manifestData}
        gameTitle={gameTitle}
        fontUrl={fontUrl}
        controlsHint={controlsHint}
        showTouchControls={showTouchControls}
        touchConfig={touchConfig}
        onTouchDirectionModeChange={onTouchDirectionModeChange}
        onEngineReady={onEngineReady}
        onErrorDismiss={onErrorDismiss}
      />
    </div>
  );
}

export { default as GLEngine } from './engine/core/index.js';
export { default as SpritzPlayer } from './spritz/player.js';
export { default as PxcPlayer } from './engine/core/cutscene/PxcPlayer.js';
export { default as AudioSystem } from './engine/core/audio/AudioSystem.js';
export { default as AvatarBundleManager } from './engine/core/character/AvatarBundleManager.js';
export {
  CharacterManager,
  CharacterSheet,
  StatusManager,
  resolveCharacterSchema,
  getLayerSlotDef,
  getEquipSlotDef,
  getStatusTemplate,
  isItemAllowedInEquipSlot,
} from './engine/core/character/index.js';
export {
  default as SpriteLayerStack,
  parseTintColor,
  multiplyColors,
  compositeLayersToCanvas,
} from './engine/core/scene/sprite/SpriteLayerStack.js';
export { normalizePointerEvent } from './engine/core/input/normalizePointerEvent.js';

export default Pixos;
