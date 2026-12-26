/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import {
  FORMAT_MODES,
  getDefaultToolForFormatMode,
  getWorkspaceForTool,
  getWorkspacesForFormatMode,
  normalizeToolId,
} from './perspectives.js';

/**
 * Shared state controller for Studio Format Mode (`game` | `visual-novel` | `cinema`),
 * `creatorMode`, and `showAllTools` so `IconRail` and `EditorShellHeader` stay in sync.
 */
export function useStudioModeState({ activeTool, manifest, onToolChange, toast }) {
  const [formatMode, setFormatMode] = useState(() => {
    if (typeof window !== 'undefined') {
      const requested = new URLSearchParams(window.location.search).get('format');
      if (requested && FORMAT_MODES.some(m => m.id === requested)) return requested;
    }
    return 'game';
  });

  const [showAllTools, setShowAllTools] = useState(() => {
    try {
      return (
        typeof localStorage !== 'undefined' && localStorage.getItem('pixos_rail_show_all') === '1'
      );
    } catch {
      return false;
    }
  });

  const [creatorMode, setCreatorMode] = useState(() => {
    try {
      return (
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('pixos_studio_creator_mode') === '1'
      );
    } catch {
      return false;
    }
  });

  const handleSelectFormatMode = useCallback(
    nextModeId => {
      const mode = FORMAT_MODES.find(m => m.id === nextModeId);
      if (!mode) return;
      setFormatMode(mode.id);
      const hidden = new Set(mode.hiddenTools || []);
      const activeWs = getWorkspaceForTool(activeTool);
      const isAllowed =
        activeWs &&
        mode.workspaces.includes(activeWs.id) &&
        !hidden.has(normalizeToolId(activeTool));
      if (!isAllowed && onToolChange) {
        onToolChange(getDefaultToolForFormatMode(mode.id));
      }
      toast.info(`Studio format: ${mode.label}`);
    },
    [activeTool, onToolChange, toast]
  );

  const toggleShowAllTools = useCallback(() => {
    setShowAllTools(prev => {
      const next = !prev;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('pixos_rail_show_all', next ? '1' : '0');
        }
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  const toggleCreatorMode = useCallback(() => {
    setCreatorMode(prev => {
      const next = !prev;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('pixos_studio_creator_mode', next ? '1' : '0');
        }
      } catch {
        // ignore storage quota errors
      }
      if (next && onToolChange) {
        const nextWorkspaces = getWorkspacesForFormatMode(formatMode, showAllTools, true);
        const stillVisible = nextWorkspaces.some(ws =>
          ws.tools.some(t => t.id === normalizeToolId(activeTool))
        );
        if (!stillVisible) {
          onToolChange('map-editor');
        }
      }
      return next;
    });
  }, [activeTool, formatMode, onToolChange, showAllTools]);

  const appliedUrlFormatRef = useRef(false);
  useEffect(() => {
    if (appliedUrlFormatRef.current || !onToolChange || typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('format');
    if (requested && FORMAT_MODES.some(m => m.id === requested)) {
      appliedUrlFormatRef.current = true;
      setFormatMode(requested);
      onToolChange(getDefaultToolForFormatMode(requested));
    }
  }, [onToolChange]);

  useEffect(() => {
    const kind = String(manifest?.kind || '').toLowerCase();
    const kindToMode = {
      'visual-novel': 'visual-novel',
      movie: 'cinema',
      cinema: 'cinema',
      game: 'game',
    };
    const resolved = kindToMode[kind] || manifest?.format;
    if (resolved && FORMAT_MODES.some(m => m.id === resolved)) {
      setFormatMode(resolved);
    }
  }, [manifest?.kind, manifest?.format]);

  useEffect(() => {
    const onSetFormat = event => {
      const nextId = event?.detail?.modeId;
      if (nextId) handleSelectFormatMode(nextId);
    };
    const onCycleFormat = () => {
      const idx = FORMAT_MODES.findIndex(m => m.id === formatMode);
      const next = FORMAT_MODES[(idx + 1) % FORMAT_MODES.length];
      if (next) handleSelectFormatMode(next.id);
    };
    document.addEventListener('px:set-format-mode', onSetFormat);
    document.addEventListener('px:cycle-format-mode', onCycleFormat);
    return () => {
      document.removeEventListener('px:set-format-mode', onSetFormat);
      document.removeEventListener('px:cycle-format-mode', onCycleFormat);
    };
  }, [formatMode, handleSelectFormatMode]);

  return {
    formatMode,
    handleSelectFormatMode,
    showAllTools,
    toggleShowAllTools,
    creatorMode,
    toggleCreatorMode,
  };
}
