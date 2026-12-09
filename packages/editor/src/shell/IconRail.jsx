/*
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor – IconRail
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Crisp vector icon rail for switching between root editor tools.
 * Supports either focused Perspective filtering (World / Story /
 * Craft / Code) or full grouped display (Navigate, Build, Compose,
 * Inspect, Assist).
 */

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import {
  Bot,
  Camera,
  Globe,
  Map as MapIcon,
  Palette,
  Boxes,
  Puzzle,
  Box,
  FileCode2,
  ListOrdered,
  Clapperboard,
  Drama,
  Sparkles,
  Database,
  Wand2,
  Network,
  Package,
  History,
  FolderTree,
  Layers,
  LayoutTemplate,
  Settings,
  UserCog,
} from 'lucide-react';
import { PERSPECTIVES, normalizeToolId } from './perspectives.js';
import { isAiGeneratorEnabled } from './toolRegistry.js';
import './IconRail.css';

export const RAIL_TOOLS = [
  // Navigate
  {
    id: 'world-overview',
    Icon: Globe,
    label: 'World',
    group: 'navigate',
    title: 'World & Zone Linkages',
  },
  // Build
  {
    id: 'map-editor',
    Icon: MapIcon,
    label: 'Map',
    group: 'build',
    title: 'Map / Zone Editor',
  },
  {
    id: 'sprite-editor',
    Icon: Palette,
    label: 'Sprite',
    group: 'build',
    title: 'Sprite & Animation Editor',
  },
  {
    id: 'sprite-baker',
    Icon: Camera,
    label: '3D Baker',
    group: 'build',
    title: '3D-to-HD-2D Sprite Baker',
  },
  {
    id: 'tileset-editor',
    Icon: Boxes,
    label: 'Tileset',
    group: 'build',
    title: 'Tileset Atlas',
  },
  {
    id: 'tile-editor',
    Icon: Puzzle,
    label: 'Tile',
    group: 'build',
    title: 'Tile Definition Editor',
  },
  {
    id: 'geometry-editor',
    Icon: Box,
    label: 'Blocks',
    group: 'build',
    title: '3D Block Geometry',
  },
  {
    id: 'script-editor',
    Icon: FileCode2,
    label: 'Script',
    group: 'build',
    title: 'PixoScript Editor',
  },
  {
    id: 'menu-editor',
    Icon: ListOrdered,
    label: 'Menu',
    group: 'build',
    title: 'Menu Editor',
  },
  // Compose & Systems
  {
    id: 'hud-editor',
    Icon: LayoutTemplate,
    label: 'HUD',
    group: 'compose',
    title: 'HUD & UI Theme Studio',
  },
  {
    id: 'cutscene-tool',
    Icon: Clapperboard,
    label: 'Cutscene',
    group: 'compose',
    title: 'Cutscene & Dialogue Editor',
  },
  {
    id: 'mode-editor',
    Icon: Drama,
    label: 'Mode',
    group: 'compose',
    title: 'Game Mode Editor',
  },
  {
    id: 'vfx-skill-editor',
    Icon: Sparkles,
    label: 'VFX',
    group: 'compose',
    title: 'VFX & Skill Timeline Editor',
  },
  {
    id: 'rpg-database-editor',
    Icon: Database,
    label: 'State DB',
    group: 'compose',
    title: 'State & World Database (Flags, Objects, Inventory, Saves)',
  },
  {
    id: 'character-builder',
    Icon: UserCog,
    label: 'Character',
    group: 'compose',
    title: 'Character Builder & Status Studio',
  },
  {
    id: 'shader-editor',
    Icon: Wand2,
    label: 'Shader',
    group: 'compose',
    title: 'Shader Editor',
  },
  {
    id: 'network-editor',
    Icon: Network,
    label: 'Network',
    group: 'compose',
    title: 'Multiplayer & Network Settings',
  },
  // Inspect / Assist
  {
    id: 'model-preview',
    Icon: Package,
    label: 'Model',
    group: 'inspect',
    title: '3D Model Previewer',
  },
  {
    id: 'ai-generator',
    Icon: Bot,
    label: 'AI',
    group: 'assist',
    title: 'AI Asset Generator',
  },
  {
    id: 'update-tracker',
    Icon: History,
    label: 'History',
    group: 'assist',
    title: 'Project Update History',
  },
];

const GROUP_LABELS = {
  navigate: 'Navigate',
  build: 'Build',
  compose: 'Compose',
  inspect: 'Inspect',
  assist: 'Assist',
};

/**
 * Icon rail for tool switching.
 * @param {Object} props
 * @param {string} props.activeTool - Currently active tool ID
 * @param {Function} props.onSelectTool - Called with tool ID when clicked
 * @param {boolean} props.assetsOpen - Whether assets panel is open
 * @param {Function} props.onToggleAssets - Toggle assets panel
 * @param {string|null} [props.perspective] - Active Studio Perspective ID ('world'|'story'|'craft'|'code')
 */
export function IconRail({
  activeTool,
  onSelectTool,
  assetsOpen,
  onToggleAssets,
  perspective = null,
}) {
  const [showAllTools, setShowAllTools] = useState(false);
  const canonicalActive = normalizeToolId(activeTool);
  const activePerspective = perspective
    ? PERSPECTIVES.find(p => p.id === perspective) || null
    : null;
  const focusedMode = Boolean(activePerspective && !showAllTools);

  const baseTools = isAiGeneratorEnabled()
    ? RAIL_TOOLS
    : RAIL_TOOLS.filter(t => t.id !== 'ai-generator');
  const visibleTools = focusedMode
    ? baseTools.filter(t => activePerspective.tools.includes(t.id))
    : baseTools;
  const advancedVisibleTools =
    focusedMode && Array.isArray(activePerspective.advancedTools)
      ? baseTools.filter(t => activePerspective.advancedTools.includes(t.id))
      : [];

  let lastGroup = null;

  const renderToolButton = ({ id, Icon, label, title }) => {
    const isActive = canonicalActive === id;
    return (
      <button
        type="button"
        data-tool={id}
        className={`icon-rail__button${isActive ? ' is-active' : ''}`}
        onClick={() => onSelectTool(id)}
        title={title || label}
        aria-current={isActive ? 'page' : undefined}
        aria-label={title}
      >
        <span className="icon-rail__icon" aria-hidden="true">
          <Icon size={18} strokeWidth={isActive ? 2.1 : 1.75} />
        </span>
        <span className="icon-rail__label">{label}</span>
      </button>
    );
  };

  return (
    <div className="icon-rail">
      {focusedMode && (
        <div className="icon-rail__group-label icon-rail__perspective-label" aria-hidden="true">
          {activePerspective.label}
        </div>
      )}
      {onSelectTool &&
        visibleTools.map(tool => {
          const isNewGroup = !focusedMode && tool.group !== lastGroup;
          const showSeparator = Boolean(!focusedMode && lastGroup && isNewGroup);
          lastGroup = tool.group;
          return (
            <React.Fragment key={tool.id}>
              {showSeparator && <div className="icon-rail__separator" role="separator" />}
              {isNewGroup && GROUP_LABELS[tool.group] && (
                <div className="icon-rail__group-label" aria-hidden="true">
                  {GROUP_LABELS[tool.group]}
                </div>
              )}
              {renderToolButton(tool)}
            </React.Fragment>
          );
        })}
      {onSelectTool && advancedVisibleTools.length > 0 && (
        <>
          <div className="icon-rail__separator" role="separator" />
          <div className="icon-rail__group-label" aria-hidden="true">
            Advanced
          </div>
          {advancedVisibleTools.map(tool => (
            <React.Fragment key={tool.id}>{renderToolButton(tool)}</React.Fragment>
          ))}
        </>
      )}
      {activePerspective && onSelectTool && (
        <>
          <div className="icon-rail__separator" role="separator" />
          <button
            type="button"
            className={`icon-rail__button icon-rail__all-toggle${showAllTools ? ' is-active' : ''}`}
            onClick={() => setShowAllTools(v => !v)}
            title={
              showAllTools ? `Focus ${activePerspective.label} tools` : 'Show all editor tools'
            }
            aria-label={showAllTools ? 'Focus perspective tools' : 'Show all tools'}
            aria-pressed={showAllTools}
          >
            <span className="icon-rail__icon" aria-hidden="true">
              <Layers size={16} strokeWidth={1.75} />
            </span>
            <span className="icon-rail__label">{showAllTools ? 'Focus' : 'All'}</span>
          </button>
        </>
      )}
      {onToggleAssets && (
        <>
          {(onSelectTool || lastGroup) && <div className="icon-rail__separator" role="separator" />}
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
        </>
      )}
      {onSelectTool && (
        <>
          <div className="icon-rail__separator" role="separator" />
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
        </>
      )}
    </div>
  );
}

IconRail.propTypes = {
  activeTool: PropTypes.string,
  onSelectTool: PropTypes.func,
  assetsOpen: PropTypes.bool,
  onToggleAssets: PropTypes.func,
  perspective: PropTypes.string,
};

export default IconRail;
