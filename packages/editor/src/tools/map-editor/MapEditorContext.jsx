/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { createContext, useContext } from 'react';
import PropTypes from 'prop-types';

const MapEditorContext = createContext(null);

/**
 * Provides shared map editor state and actions to inspector panels without prop drilling.
 * @param {{ value: object, children: import('react').ReactNode }} props
 * @returns {JSX.Element}
 */
export function MapEditorProvider({ value, children }) {
  return <MapEditorContext.Provider value={value}>{children}</MapEditorContext.Provider>;
}

MapEditorProvider.propTypes = {
  value: PropTypes.object.isRequired,
  children: PropTypes.node,
};

/**
 * Returns the map editor context value, or an empty object when rendered standalone.
 * @returns {object}
 */
export function useMapEditorContext() {
  return useContext(MapEditorContext) || {};
}
