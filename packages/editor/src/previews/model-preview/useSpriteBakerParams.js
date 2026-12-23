/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Sprite Baker Parameter State
 * ---------------------------------------------------------------
 * Consolidates 3D-to-2.5HD sprite baking parameters and Blender CLI
 * helper fields into a single reducer-backed hook.
 */

import { useCallback, useReducer } from 'react';

const INITIAL_PARAMS = {
  cellWidth: 96,
  cellHeight: 128,
  dirCount: 8,
  framesPerClip: 4,
  fps: 8,
  pitchDeg: 25,
  pixelate: true,
  outline: true,
  groundShadow: true,
  posterizeLevels: 12,
  blendFile: 'character.blend',
  blenderActions: 'Idle,Walk,Attack',
  blenderOutDir: './baked_sprites',
};

function paramsReducer(state, action) {
  if (action.type === 'SET_FIELD') {
    const nextValue =
      typeof action.value === 'function' ? action.value(state[action.field]) : action.value;
    if (Object.is(state[action.field], nextValue)) return state;
    return { ...state, [action.field]: nextValue };
  }
  return state;
}

/**
 * Reducer-backed state for SpriteBaker capture & Blender CLI parameters.
 * @returns {object}
 */
export function useSpriteBakerParams() {
  const [params, dispatch] = useReducer(paramsReducer, INITIAL_PARAMS);

  const setCellWidth = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'cellWidth', value: v }),
    []
  );
  const setCellHeight = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'cellHeight', value: v }),
    []
  );
  const setDirCount = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'dirCount', value: v }),
    []
  );
  const setFramesPerClip = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'framesPerClip', value: v }),
    []
  );
  const setFps = useCallback(v => dispatch({ type: 'SET_FIELD', field: 'fps', value: v }), []);
  const setPitchDeg = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'pitchDeg', value: v }),
    []
  );
  const setPixelate = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'pixelate', value: v }),
    []
  );
  const setOutline = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'outline', value: v }),
    []
  );
  const setGroundShadow = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'groundShadow', value: v }),
    []
  );
  const setPosterizeLevels = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'posterizeLevels', value: v }),
    []
  );
  const setBlendFile = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'blendFile', value: v }),
    []
  );
  const setBlenderActions = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'blenderActions', value: v }),
    []
  );
  const setBlenderOutDir = useCallback(
    v => dispatch({ type: 'SET_FIELD', field: 'blenderOutDir', value: v }),
    []
  );

  return {
    ...params,
    setCellWidth,
    setCellHeight,
    setDirCount,
    setFramesPerClip,
    setFps,
    setPitchDeg,
    setPixelate,
    setOutline,
    setGroundShadow,
    setPosterizeLevels,
    setBlendFile,
    setBlenderActions,
    setBlenderOutDir,
  };
}
