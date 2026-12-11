import { useState, useCallback, useRef } from 'react';

/**
 * Manages live playtest / SceneTest session state and spawn overrides (ED-04).
 */
export function usePlaytestSession({ flushDirtySavesRef } = {}) {
  const [sceneTestOpen, setSceneTestOpen] = useState(false);
  const [sceneTestScope, setSceneTestScope] = useState('scene');
  const [sceneTestSpawnOverride, setSceneTestSpawnOverride] = useState(null);
  const [activeSceneMapId, setActiveSceneMapId] = useState(null);
  const [activeSceneModeId, setActiveSceneModeId] = useState(null);
  const sceneTestOpenRef = useRef(false);
  sceneTestOpenRef.current = sceneTestOpen;

  const startSceneTest = useCallback(
    async ({ mapId = null, modeId = null, scope = 'scene', spawnOverride = null } = {}) => {
      await flushDirtySavesRef?.current?.();
      setActiveSceneMapId(mapId);
      setActiveSceneModeId(modeId);
      setSceneTestScope(scope);
      setSceneTestSpawnOverride(spawnOverride);
      setSceneTestOpen(true);
    },
    [flushDirtySavesRef]
  );

  const stopSceneTest = useCallback(() => {
    setSceneTestOpen(false);
    setSceneTestSpawnOverride(null);
  }, []);

  return {
    sceneTestOpen,
    setSceneTestOpen,
    sceneTestOpenRef,
    sceneTestScope,
    setSceneTestScope,
    sceneTestSpawnOverride,
    setSceneTestSpawnOverride,
    activeSceneMapId,
    setActiveSceneMapId,
    activeSceneModeId,
    setActiveSceneModeId,
    startSceneTest,
    stopSceneTest,
  };
}

export default usePlaytestSession;
