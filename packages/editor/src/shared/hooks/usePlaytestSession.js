import { useState, useCallback, useRef, useEffect } from 'react';

/**
 * Manages live playtest / SceneTest session state, spawn overrides,
 * mode previews, and scene-rendered quest telemetry.
 * @param {{ flushDirtySavesRef: any, manifestDataRef: any, activeTabIdRef: any, errorCount?: number, [key: string]: any }} [options] - Options object.
 * @returns {Record<string, any>}
 */
export function usePlaytestSession({
  flushDirtySavesRef,
  manifestDataRef,
  activeTabIdRef,
  errorCount = 0,
  toast,
  onSceneRendered,
} = {}) {
  const [sceneTestOpen, setSceneTestOpen] = useState(false);
  const [sceneTestScope, setSceneTestScope] = useState('scene');
  const [sceneTestSpawnOverride, setSceneTestSpawnOverride] = useState(null);
  const [activeSceneMapId, setActiveSceneMapId] = useState(null);
  const [activeSceneModeId, setActiveSceneModeId] = useState(null);
  const sceneTestOpenRef = useRef(false);
  sceneTestOpenRef.current = sceneTestOpen;

  useEffect(() => {
    if (!onSceneRendered) return undefined;
    const onRendered = () => onSceneRendered();
    window.addEventListener('px:scene-test-rendered', onRendered);
    return () => window.removeEventListener('px:scene-test-rendered', onRendered);
  }, [onSceneRendered]);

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

  const handlePreviewMode = useCallback(
    async modeName => {
      await flushDirtySavesRef?.current?.();
      const manifest = manifestDataRef?.current;
      const mapId = manifest?.initialZones?.[0] || manifest?.maps?.[0] || 'battle';
      setActiveSceneMapId(mapId);
      setActiveSceneModeId(modeName);
      setSceneTestScope('scene');
      setSceneTestOpen(true);
    },
    [flushDirtySavesRef, manifestDataRef]
  );

  const playActiveScene = useCallback(async () => {
    await flushDirtySavesRef?.current?.();
    if (errorCount > 0) {
      toast?.warning?.(`Package has ${errorCount} validation error(s) — check Problems dock.`);
    }
    const tabId = activeTabIdRef?.current;
    const mapId = typeof tabId === 'string' && tabId.includes('maps/') ? tabId.split('/')[1] : null;
    const manifest = manifestDataRef?.current;
    setActiveSceneMapId(mapId || manifest?.initialZones?.[0] || manifest?.maps?.[0] || 'battle');
    setActiveSceneModeId(null);
    setSceneTestSpawnOverride(null);
    setSceneTestScope('scene');
    setSceneTestOpen(true);
  }, [activeTabIdRef, errorCount, flushDirtySavesRef, manifestDataRef, toast]);

  const playFullGame = useCallback(async () => {
    await flushDirtySavesRef?.current?.();
    setActiveSceneMapId(null);
    setActiveSceneModeId(null);
    setSceneTestSpawnOverride(null);
    setSceneTestScope('game');
    setSceneTestOpen(true);
  }, [flushDirtySavesRef]);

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
    handlePreviewMode,
    playActiveScene,
    playFullGame,
  };
}

export default usePlaytestSession;
