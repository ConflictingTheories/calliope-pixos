import { useCallback, useReducer } from 'react';

const INITIAL_STAGE_STATE = {
  events: [],
  portraitSrc: null,
  cutinSrc: null,
  backdropSrc: null,
  backdropOptions: null,
  speaker: '—',
  dialogueText: '(press Play)',
  playing: false,
  cutinVisible: false,
  portraitVisible: false,
  castSlots: { left: null, center: null, right: null },
  currentExpression: null,
  activeSubtitle: null,
  activeVoice: null,
  lipSyncLevel: 0,
  sceneMode: 'backdrop',
};

function stageReducer(state, action) {
  if (action.type === 'SET') {
    const prev = state[action.key];
    const next = typeof action.value === 'function' ? action.value(prev) : action.value;
    if (Object.is(prev, next)) return state;
    return { ...state, [action.key]: next };
  }
  return state;
}

/**
 * Consolidated reducer-backed stage & dialogue playback state for CutscenePlayer.
 * Replaces 16 independent `useState` hooks with a single state container.
 */
export function useCutsceneStageState() {
  const [st, dispatch] = useReducer(stageReducer, INITIAL_STAGE_STATE);

  const setField = useCallback(key => value => dispatch({ type: 'SET', key, value }), []);

  return {
    events: st.events,
    setEvents: setField('events'),
    portraitSrc: st.portraitSrc,
    setPortraitSrc: setField('portraitSrc'),
    cutinSrc: st.cutinSrc,
    setCutinSrc: setField('cutinSrc'),
    backdropSrc: st.backdropSrc,
    setBackdropSrc: setField('backdropSrc'),
    backdropOptions: st.backdropOptions,
    setBackdropOptions: setField('backdropOptions'),
    speaker: st.speaker,
    setSpeaker: setField('speaker'),
    dialogueText: st.dialogueText,
    setDialogueText: setField('dialogueText'),
    playing: st.playing,
    setPlaying: setField('playing'),
    cutinVisible: st.cutinVisible,
    setCutinVisible: setField('cutinVisible'),
    portraitVisible: st.portraitVisible,
    setPortraitVisible: setField('portraitVisible'),
    castSlots: st.castSlots,
    setCastSlots: setField('castSlots'),
    currentExpression: st.currentExpression,
    setCurrentExpression: setField('currentExpression'),
    activeSubtitle: st.activeSubtitle,
    setActiveSubtitle: setField('activeSubtitle'),
    activeVoice: st.activeVoice,
    setActiveVoice: setField('activeVoice'),
    lipSyncLevel: st.lipSyncLevel,
    setLipSyncLevel: setField('lipSyncLevel'),
    sceneMode: st.sceneMode,
    setSceneMode: setField('sceneMode'),
  };
}

export default useCutsceneStageState;
