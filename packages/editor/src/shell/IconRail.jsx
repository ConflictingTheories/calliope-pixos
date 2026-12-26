/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – IconRail
 * Crisp vector icon rail showing all 7 cohesive Studio Workspaces
 * at all times (World, Tiles, Chars, Story, Systems, UI, Code)
 * with hover/click unclipped sub-tool flyout menus so every one
 * of the 21 authoring tools is 1-click accessible from anywhere.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Box,
  Boxes,
  Camera,
  ChevronRight,
  Clapperboard,
  CloudSun,
  Database,
  Drama,
  FileCode2,
  FolderTree,
  Globe,
  Grid2x2,
  History,
  LayoutTemplate,
  ListOrdered,
  Map as MapIcon,
  Network,
  Package,
  Palette,
  Puzzle,
  Settings,
  Sparkles,
  UserCheck,
  UserCog,
  Wand2,
} from 'lucide-react';
import { Tooltip } from '@pixospritz/ui';
import { STUDIO_WORKSPACES, getWorkspacesForFormatMode, normalizeToolId } from './perspectives.js';
import './IconRail.css';

const WORKSPACE_ICONS = {
  world: Globe,
  tilesets: Boxes,
  characters: Palette,
  story: Clapperboard,
  systems: Database,
  ui: LayoutTemplate,
  code: FileCode2,
};

const TOOL_ICONS = {
  'world-overview': Globe,
  'map-editor': MapIcon,
  'skybox-editor': CloudSun,
  'tileset-editor': Grid2x2,
  'tile-editor': Puzzle,
  'geometry-editor': Box,
  'sprite-editor': Palette,
  'character-builder': UserCog,
  'avatar-viewer': UserCheck,
  'sprite-baker': Camera,
  'model-preview': Package,
  'cutscene-tool': Clapperboard,
  'vfx-skill-editor': Sparkles,
  'game-database-editor': Database,
  'mode-editor': Drama,
  'pack-plugins': Package,
  'hud-editor': LayoutTemplate,
  'menu-editor': ListOrdered,
  'script-editor': FileCode2,
  'shader-editor': Wand2,
  'network-editor': Network,
  'ai-generator': Bot,
  'update-tracker': History,
};

export const RAIL_TOOLS = STUDIO_WORKSPACES.map(ws => ({
  id: ws.defaultTool,
  workspaceId: ws.id,
  Icon: WORKSPACE_ICONS[ws.id] || Globe,
  label: ws.label,
  band: ws.band,
  group: ws.perspective,
  title: ws.description,
  description: ws.description,
  tools: ws.tools,
  ownedTools: ws.tools.map(t => t.id),
}));

const BAND_LABELS = {
  spatial: 'Space',
  narrative: 'Play',
  logic: 'Tech',
};

/**
 * Compute fixed viewport coordinates beside a rail button so the flyout
 * escapes `.editor-shell__rail`'s scroll container.
 * @param {*} buttonEl - Button el.
 * @returns {{ top: number, left: number }}
 */
function measureFlyoutPosition(buttonEl) {
  if (!buttonEl || typeof buttonEl.getBoundingClientRect !== 'function') {
    return { top: 56, left: 68 };
  }
  const rect = buttonEl.getBoundingClientRect();
  const viewportH = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
  const top = Math.max(48, Math.min(rect.top - 4, Math.max(48, viewportH - 320)));
  const left = Math.max(60, rect.right + 6);
  return { top, left };
}

/**
 * Icon rail for switching between all 7 Studio Workspaces and their sub-tools.
 * @param {{ activeTool: string, onSelectTool: Function, onSelectWorkspace?: Function, assetsOpen: boolean, onToggleAssets: Function }} props
 * @param {string} props.activeTool - Currently active tool ID
 * @param {Function} props.onSelectTool - Called with specific tool ID when a tool is selected
 * @param {Function} [props.onSelectWorkspace] - Called with workspace ID to switch workspace (restoring last tool)
 * @param {boolean} props.assetsOpen - Whether assets panel is open
 * @param {Function} props.onToggleAssets - Toggle assets panel
 * @returns {JSX.Element}
 */
export function IconRail({
  activeTool,
  onSelectTool,
  onSelectWorkspace = null,
  assetsOpen,
  onToggleAssets,
  formatMode = 'game',
  showAllTools: controlledShowAllTools,
  onToggleShowAllTools,
  creatorMode: controlledCreatorMode,
  onToggleCreatorMode,
}) {
  const [flyoutState, setFlyoutState] = useState(null); // { workspaceId, top, left, pinned, focusFirst }
  const [internalShowAllTools, setInternalShowAllTools] = useState(() => {
    try {
      return (
        typeof localStorage !== 'undefined' && localStorage.getItem('pixos_rail_show_all') === '1'
      );
    } catch {
      return false;
    }
  });
  const [internalCreatorMode, setInternalCreatorMode] = useState(() => {
    try {
      return (
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('pixos_studio_creator_mode') === '1'
      );
    } catch {
      return false;
    }
  });
  const showAllTools =
    controlledShowAllTools !== undefined ? controlledShowAllTools : internalShowAllTools;
  const creatorMode =
    controlledCreatorMode !== undefined ? controlledCreatorMode : internalCreatorMode;

  const toggleShowAllTools = useCallback(() => {
    if (onToggleShowAllTools) {
      onToggleShowAllTools();
      return;
    }
    setInternalShowAllTools(prev => {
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
  }, [onToggleShowAllTools]);

  const toggleCreatorMode = useCallback(() => {
    if (onToggleCreatorMode) {
      onToggleCreatorMode();
      return;
    }
    setInternalCreatorMode(prev => {
      const next = !prev;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('pixos_studio_creator_mode', next ? '1' : '0');
        }
      } catch {
        // ignore storage quota errors
      }
      if (next && onSelectTool) {
        const nextWorkspaces = getWorkspacesForFormatMode(formatMode, showAllTools, true);
        const stillVisible = nextWorkspaces.some(ws =>
          ws.tools.some(t => t.id === normalizeToolId(activeTool))
        );
        if (!stillVisible) {
          onSelectTool('map-editor');
        }
      }
      return next;
    });
  }, [activeTool, formatMode, onSelectTool, onToggleCreatorMode, showAllTools]);
  const openTimerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const railRef = useRef(null);
  const flyoutRef = useRef(null);
  const canonicalActive = normalizeToolId(activeTool);
  const modeWorkspaces = getWorkspacesForFormatMode(formatMode, showAllTools, creatorMode);
  const modeToolsByWs = new Map(modeWorkspaces.map(ws => [ws.id, ws.tools]));
  const visibleRailTools = RAIL_TOOLS.filter(ws => modeToolsByWs.has(ws.workspaceId)).map(ws => ({
    ...ws,
    tools: modeToolsByWs.get(ws.workspaceId) || ws.tools,
  }));

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  const closeFlyoutAndReturnFocus = useCallback(workspaceId => {
    setFlyoutState(null);
    if (workspaceId && railRef.current) {
      const trigger = railRef.current.querySelector(`button[data-workspace="${workspaceId}"]`);
      trigger?.focus();
    }
  }, []);

  // Close pinned flyout on outside click or Escape
  useEffect(() => {
    if (!flyoutState) return undefined;
    const onDocDown = event => {
      if (railRef.current && !railRef.current.contains(event.target)) {
        setFlyoutState(null);
      }
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        closeFlyoutAndReturnFocus(flyoutState.workspaceId);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [flyoutState, closeFlyoutAndReturnFocus]);

  useEffect(() => {
    if (!flyoutState?.focusFirst || !flyoutRef.current) return;
    const activeEl = flyoutRef.current.querySelector('[role="menuitemradio"][aria-checked="true"]');
    const firstEl = activeEl || flyoutRef.current.querySelector('[role="menuitemradio"]');
    firstEl?.focus();
  }, [flyoutState]);

  const openFlyoutFor = useCallback(
    (workspaceId, buttonEl, { immediate = false, pinned = false, focusFirst = false } = {}) => {
      clearTimers();
      const apply = () => {
        const pos = measureFlyoutPosition(buttonEl);
        setFlyoutState({ workspaceId, ...pos, pinned, focusFirst });
      };
      if (immediate || flyoutState) {
        apply();
      } else {
        openTimerRef.current = setTimeout(apply, 60);
      }
    },
    [clearTimers, flyoutState]
  );

  const scheduleClose = useCallback(() => {
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setFlyoutState(prev => (prev?.pinned ? prev : null));
    }, 140);
  }, [clearTimers]);

  const handleWorkspaceClick = (ws, event) => {
    const isActiveWorkspace = ws.ownedTools.includes(canonicalActive);
    if (isActiveWorkspace) {
      if (flyoutState?.workspaceId === ws.workspaceId && flyoutState.pinned) {
        setFlyoutState(null);
      } else {
        openFlyoutFor(ws.workspaceId, event.currentTarget, { immediate: true, pinned: true });
      }
      return;
    }
    setFlyoutState(null);
    if (onSelectWorkspace) {
      onSelectWorkspace(ws.workspaceId);
    } else {
      onSelectTool?.(ws.id);
    }
  };

  const handleWorkspaceKeyDown = (ws, event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      openFlyoutFor(ws.workspaceId, event.currentTarget, {
        immediate: true,
        pinned: true,
        focusFirst: true,
      });
    }
  };

  const handleFlyoutKeyDown = event => {
    if (!flyoutRef.current) return;
    const items = Array.from(flyoutRef.current.querySelectorAll('[role="menuitemradio"]'));
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIdx + 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIdx - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      closeFlyoutAndReturnFocus(flyoutState?.workspaceId);
    }
  };

  const handleSubToolSelect = toolId => {
    clearTimers();
    setFlyoutState(null);
    onSelectTool?.(toolId);
  };

  const openWorkspace = flyoutState
    ? visibleRailTools.find(ws => ws.workspaceId === flyoutState.workspaceId) ||
      RAIL_TOOLS.find(ws => ws.workspaceId === flyoutState.workspaceId) ||
      null
    : null;

  let lastBand = null;

  return (
    <div className="icon-rail" ref={railRef}>
      {onSelectTool &&
        visibleRailTools.map(ws => {
          const isNewBand = ws.band !== lastBand;
          const showSeparator = Boolean(lastBand && isNewBand);
          lastBand = ws.band;
          const isActive = ws.ownedTools.includes(canonicalActive);
          const isFlyoutOpen = flyoutState?.workspaceId === ws.workspaceId;
          const Icon = ws.Icon;
          return (
            <React.Fragment key={ws.workspaceId}>
              {showSeparator && <div className="icon-rail__separator" role="separator" />}
              {isNewBand && BAND_LABELS[ws.band] && (
                <div
                  className="icon-rail__group-label"
                  role="heading"
                  aria-level={3}
                  aria-label={`${BAND_LABELS[ws.band]} workspaces`}
                >
                  {BAND_LABELS[ws.band]}
                </div>
              )}
              <button
                type="button"
                data-tool={ws.id}
                data-workspace={ws.workspaceId}
                className={`icon-rail__button${isActive ? ' is-active' : ''}${isFlyoutOpen ? ' is-flyout-open' : ''}`}
                onClick={e => handleWorkspaceClick(ws, e)}
                onMouseEnter={e => openFlyoutFor(ws.workspaceId, e.currentTarget)}
                onMouseLeave={scheduleClose}
                onKeyDown={e => handleWorkspaceKeyDown(ws, e)}
                title={ws.title}
                aria-current={isActive ? 'page' : undefined}
                aria-label={ws.title}
                aria-haspopup="menu"
                aria-expanded={isFlyoutOpen}
              >
                <span className="icon-rail__icon" aria-hidden="true">
                  <Icon size={18} strokeWidth={isActive ? 2.1 : 1.75} />
                </span>
                <span className="icon-rail__label">{ws.label}</span>
                {ws.tools.length > 1 && (
                  <span className="icon-rail__pip" aria-hidden="true">
                    <ChevronRight size={9} />
                  </span>
                )}
              </button>
            </React.Fragment>
          );
        })}

      {openWorkspace && onSelectTool && (
        <div
          ref={flyoutRef}
          className="icon-rail__flyout"
          role="menu"
          aria-label={`${openWorkspace.label} workspace tools`}
          style={{ top: `${flyoutState.top}px`, left: `${flyoutState.left}px` }}
          onMouseEnter={clearTimers}
          onMouseLeave={scheduleClose}
          onKeyDown={handleFlyoutKeyDown}
        >
          <div className="icon-rail__flyout-header">
            <strong>{openWorkspace.label} Workspace</strong>
            <span>{openWorkspace.title}</span>
          </div>
          <div className="icon-rail__flyout-items">
            {openWorkspace.tools.map(tool => {
              const ToolIcon = TOOL_ICONS[tool.id] || Globe;
              const isToolActive = canonicalActive === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isToolActive}
                  className={`icon-rail__flyout-item${isToolActive ? ' is-active' : ''}`}
                  onClick={() => handleSubToolSelect(tool.id)}
                >
                  <span className="icon-rail__flyout-icon" aria-hidden="true">
                    <ToolIcon size={15} strokeWidth={isToolActive ? 2.1 : 1.75} />
                  </span>
                  <span className="icon-rail__flyout-text">
                    <strong>{tool.label}</strong>
                    {tool.hint && <small>{tool.hint}</small>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {onSelectTool && (
        <>
          <div className="icon-rail__separator" role="separator" />
          <Tooltip
            text={
              creatorMode
                ? 'Creator Mode active — click for Pro Mode (all 7 workspaces & shaders)'
                : 'Pro Mode active — click for streamlined Creator Mode'
            }
            placement="right"
          >
            <button
              type="button"
              className={`icon-rail__button${creatorMode ? ' is-active' : ''}`}
              onClick={toggleCreatorMode}
              title={creatorMode ? 'Switch to Pro Mode' : 'Switch to Creator Mode'}
              aria-label={creatorMode ? 'Switch to Pro Mode' : 'Switch to Creator Mode'}
              aria-pressed={creatorMode}
            >
              <span className="icon-rail__icon" aria-hidden="true">
                <Sparkles size={16} strokeWidth={1.75} />
              </span>
              <span className="icon-rail__label">{creatorMode ? 'Creator' : 'Pro'}</span>
            </button>
          </Tooltip>
        </>
      )}

      {onSelectTool && formatMode !== 'game' && (
        <>
          <Tooltip
            text={showAllTools ? 'Filter to active format tools' : 'Show all 7 Studio workspaces'}
            placement="right"
          >
            <button
              type="button"
              className={`icon-rail__button${showAllTools ? ' is-active' : ''}`}
              onClick={toggleShowAllTools}
              title={showAllTools ? 'Focused format tools' : 'Show all Studio tools'}
              aria-label={showAllTools ? 'Focused format tools' : 'Show all Studio tools'}
              aria-pressed={showAllTools}
            >
              <span className="icon-rail__icon" aria-hidden="true">
                <Boxes size={16} strokeWidth={1.75} />
              </span>
              <span className="icon-rail__label">{showAllTools ? 'Focus' : 'All'}</span>
            </button>
          </Tooltip>
        </>
      )}

      {onToggleAssets && (
        <>
          {(onSelectTool || lastBand) && <div className="icon-rail__separator" role="separator" />}
          <Tooltip text={assetsOpen ? 'Hide assets panel' : 'Show assets panel'} placement="right">
            <button
              type="button"
              className={`icon-rail__button${assetsOpen ? ' is-active' : ''}`}
              onClick={onToggleAssets}
              title="Toggle assets panel"
              aria-label={assetsOpen ? 'Hide assets panel' : 'Show assets panel'}
              aria-expanded={assetsOpen}
              aria-controls="editor-assets-panel"
            >
              <span className="icon-rail__icon" aria-hidden="true">
                <FolderTree size={18} strokeWidth={assetsOpen ? 2.1 : 1.75} />
              </span>
              <span className="icon-rail__label">Assets</span>
            </button>
          </Tooltip>
        </>
      )}
      {onSelectTool && (
        <>
          <div className="icon-rail__separator" role="separator" />
          <Tooltip text="Project settings" placement="right">
            <button
              type="button"
              className={`icon-rail__button${canonicalActive === 'settings' ? ' is-active' : ''}`}
              onClick={() => onSelectTool('settings')}
              title="Project settings"
              aria-label="Project settings"
              aria-current={canonicalActive === 'settings' ? 'page' : undefined}
            >
              <span className="icon-rail__icon" aria-hidden="true">
                <Settings size={18} strokeWidth={canonicalActive === 'settings' ? 2.1 : 1.75} />
              </span>
              <span className="icon-rail__label">Settings</span>
            </button>
          </Tooltip>
        </>
      )}
    </div>
  );
}

export const MemoIconRail = React.memo(IconRail);
MemoIconRail.displayName = 'IconRail';

export default MemoIconRail;
