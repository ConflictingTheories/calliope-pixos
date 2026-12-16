/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useMemo } from 'react';
import PropTypes from 'prop-types';
// WebGL Component
import WebGLView from '@Components/WebGLView.jsx';
// Pixos Spritz Provider
import SpritzProvider from '@Spritz/player.js';
// Style Plugin
import './css/pixos.css';

/**
 * Renders the Pixos component.
 * @param {{ zipData: any, preValidatedArchive: Record<string, any>, manifest: any, width?: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function Pixos({
  zipData,
  preValidatedArchive,
  manifest,
  width = 1280,
  height = 720,
  controlsHint,
  showTouchControls,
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
        fontUrl={fontUrl}
        controlsHint={controlsHint}
        showTouchControls={showTouchControls}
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
} from './engine/core/scene/SpriteLayerStack.js';
export { normalizePointerEvent } from './engine/core/input/normalizePointerEvent.js';

Pixos.propTypes = {
  zipData: PropTypes.any,
  preValidatedArchive: PropTypes.shape({
    zip: PropTypes.object,
    manifest: PropTypes.object,
  }),
  manifest: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  width: PropTypes.number,
  height: PropTypes.number,
  fontUrl: PropTypes.string,
  controlsHint: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
  showTouchControls: PropTypes.oneOfType([PropTypes.bool, PropTypes.oneOf(['auto'])]),
  onEngineReady: PropTypes.func,
  onErrorDismiss: PropTypes.func,
};

export default Pixos;
