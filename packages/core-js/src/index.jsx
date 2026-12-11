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

import { Component } from 'react';
import PropTypes from 'prop-types';
// WebGL Component
import WebGLView from '@Components/WebGLView.jsx';
// Pixos Spritz Provider
import SpritzProvider from '@Spritz/player.js';
// Style Plugin
import './css/pixos.css';

class Pixos extends Component {
  constructor(props) {
    super(props);
    this.state = {
      spritz: new SpritzProvider(),
      updated: Date.now(),
      zipData: props.zipData,
      manifest: props.manifest,
      networkString: props.networkString,
    };
  }

  // Update world on Edit - instantiate a fresh SpritzProvider when source props change (CORE-14)
  static getDerivedStateFromProps(nextProps, prevState) {
    if (
      JSON.stringify(prevState.networkString) !== JSON.stringify(nextProps.networkString) ||
      prevState.zipData !== nextProps.zipData ||
      prevState.manifest !== nextProps.manifest
    ) {
      return {
        spritz: new SpritzProvider(),
        networkString: nextProps.networkString,
        zipData: nextProps.zipData,
        manifest: nextProps.manifest,
        updated: Date.now(),
      };
    }
    return null;
  }

  // Render World as Passed in String or FlatLand (Default)
  render() {
    const { updated, spritz, zipData } = this.state;
    const w = this.props.width ?? 480;
    const h = this.props.height ?? 640;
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
          key={`pixos-${updated}`}
          width={w}
          height={h}
          SpritzProvider={spritz}
          zipData={zipData ?? ''}
          manifest={this.state.manifest}
          controlsHint={this.props.controlsHint}
          showTouchControls={this.props.showTouchControls}
          onEngineReady={this.props.onEngineReady}
          onErrorDismiss={this.props.onErrorDismiss}
        />
      </div>
    );
  }
}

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
  manifest: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  networkString: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  width: PropTypes.number,
  height: PropTypes.number,
  controlsHint: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
  showTouchControls: PropTypes.oneOfType([PropTypes.bool, PropTypes.oneOf(['auto'])]),
  onEngineReady: PropTypes.func,
  onErrorDismiss: PropTypes.func,
};

export default Pixos;
