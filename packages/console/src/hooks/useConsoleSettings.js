/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Console – Console Settings & Viewport Hook
 * ---------------------------------------------------------------
 * Owns persisted theme, recent cartridges list, audio mute state,
 * touch-pad mode, and fullscreen / resize synchronization.
 */

import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Manages persisted console preferences and viewport/fullscreen toggles.
 * @param {{ engineRef: React.MutableRefObject<any>, frameRef: React.MutableRefObject<any> }} opts
 * @returns {object}
 */
export function useConsoleSettings({ engineRef, frameRef }) {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('pixospritz_theme') || 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pixospritz_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme(prev => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const [recentCartridges, setRecentCartridges] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('pixospritz_recent_cartridges') || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const recordRecentCartridge = useCallback(entry => {
    if (!entry || (!entry.pxzUrl && !entry.manifest)) return;
    setRecentCartridges(prev => {
      const key = entry.pxzUrl || entry.manifest;
      const next = [
        {
          id: entry.id || key,
          title: entry.title || entry.label || entry.id || 'Cartridge',
          genre: entry.genre || '2.5HD Cartridge',
          pxzUrl: entry.pxzUrl || null,
          manifest: entry.manifest || null,
          lastPlayedAt: Date.now(),
        },
        ...prev.filter(item => (item.pxzUrl || item.manifest) !== key),
      ].slice(0, 8);
      try {
        localStorage.setItem('pixospritz_recent_cartridges', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const [touchPadMode, setTouchPadMode] = useState('auto');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    let raf1 = null;
    let raf2 = null;
    const cancelPending = () => {
      if (typeof cancelAnimationFrame === 'function') {
        if (raf1 !== null) cancelAnimationFrame(raf1);
        if (raf2 !== null) cancelAnimationFrame(raf2);
      }
      raf1 = null;
      raf2 = null;
    };
    const syncResize = () => {
      const run = () => engineRef.current?.handleResize?.();
      cancelPending();
      if (typeof requestAnimationFrame === 'function') {
        raf1 = requestAnimationFrame(() => {
          raf1 = null;
          run();
          raf2 = requestAnimationFrame(() => {
            raf2 = null;
            run();
          });
        });
      } else {
        run();
      }
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
      syncResize();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('orientationchange', syncResize);
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    const unsubDesktopFs = desktop?.onFullscreenChange
      ? desktop.onFullscreenChange(next => {
          setIsFullscreen(Boolean(next));
          syncResize();
        })
      : null;
    return () => {
      cancelPending();
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('orientationchange', syncResize);
      if (typeof unsubDesktopFs === 'function') unsubDesktopFs();
    };
  }, [engineRef]);

  const toggleMute = useCallback(() => {
    setMuted(prev => {
      const next = !prev;
      const sys = engineRef.current?.audioSystem;
      if (sys?.setChannelMuted) {
        sys.setChannelMuted('master', next);
        sys.setChannelMuted('music', next);
        sys.setChannelMuted('sfx', next);
      }
      return next;
    });
  }, [engineRef]);

  const toggleFullscreen = useCallback(async () => {
    const desktop = typeof window !== 'undefined' ? window.pixosDesktop : null;
    if (desktop?.toggleFullscreen) {
      const next = await desktop.toggleFullscreen();
      setIsFullscreen(Boolean(next));
      engineRef.current?.handleResize?.();
      return;
    }
    const target = frameRef.current || document.documentElement;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      const requestFs = target?.requestFullscreen || target?.webkitRequestFullscreen;
      if (requestFs) {
        await Promise.resolve(requestFs.call(target)).catch(() => {});
      }
    } else {
      const exitFs = document.exitFullscreen || document.webkitExitFullscreen;
      if (exitFs) {
        await Promise.resolve(exitFs.call(document)).catch(() => {});
      }
    }
  }, [engineRef, frameRef]);

  const cycleTouchPadMode = useCallback(() => {
    setTouchPadMode(v => (v === 'auto' ? true : v === true ? false : 'auto'));
  }, []);

  return {
    theme,
    handleToggleTheme,
    recentCartridges,
    recordRecentCartridge,
    muted,
    mutedRef,
    toggleMute,
    touchPadMode,
    cycleTouchPadMode,
    isFullscreen,
    toggleFullscreen,
  };
}
