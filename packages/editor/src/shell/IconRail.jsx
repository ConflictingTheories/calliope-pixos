/*
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor – IconRail
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Crisp vector icon rail for switching between all editor tools,
 * grouped by workflow stage (Navigate, Build, Systems, Scene, Assist).
 */

import React from 'react';
import {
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
  CloudSun,
  DoorOpen,
  Lightbulb,
  Bot,
  Network,
  Package,
  History,
  FolderTree,
  Settings,
} from 'lucide-react';
import './IconRail.css';

const TOOLS = [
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
    id: 'tileset-editor',
    Icon: Boxes,
    label: 'Tileset',
    group: 'build',
    title: '3D Block & Tileset Studio',
  },
  {
    id: 'tile-editor',
    Icon: Puzzle,
    label: 'Tile',
    group: 'build',
    title: 'Tile Definition Editor',
  },
  {
    id: 'geometry-editor-3d',
    Icon: Box,
    label: 'Geo 3D',
    group: 'build',
    title: '3D Block Geometry Editor',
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
    id: 'cutscene-tool',
    Icon: Clapperboard,
    label: 'Scene',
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
    label: 'RPG DB',
    group: 'compose',
    title: 'RPG Database Editor',
  },
  {
    id: 'shader-editor',
    Icon: Wand2,
    label: 'Shader',
    group: 'compose',
    title: 'Shader Editor',
  },
  {
    id: 'skybox-editor',
    Icon: CloudSun,
    label: 'Skybox',
    group: 'compose',
    title: 'Skybox Editor',
  },
  // Scene & Network
  {
    id: 'portal-editor',
    Icon: DoorOpen,
    label: 'Portals',
    group: 'scene',
    title: 'Portal & Doorway Editor',
  },
  {
    id: 'light-editor',
    Icon: Lightbulb,
    label: 'Lights',
    group: 'scene',
    title: 'Scene Lighting Editor',
  },
  {
    id: 'behavior-editor',
    Icon: Bot,
    label: 'Behavior',
    group: 'scene',
    title: 'Object Behavior Editor',
  },
  {
    id: 'network-editor',
    Icon: Network,
    label: 'Network',
    group: 'scene',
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
    Icon: Sparkles,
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

/**
 * Icon rail for tool switching.
 * @param {Object} props
 * @param {string} props.activeTool - Currently active tool ID
 * @param {Function} props.onSelectTool - Called with tool ID when clicked
 * @param {boolean} props.assetsOpen - Whether assets panel is open
 * @param {Function} props.onToggleAssets - Toggle assets panel
 */
export function IconRail({ activeTool, onSelectTool, assetsOpen, onToggleAssets }) {
  let lastGroup = null;

  return (
    <div className="icon-rail">
      {onSelectTool &&
        TOOLS.map(({ id, Icon, label, group, title }) => {
          const showSeparator = lastGroup && group !== lastGroup;
          lastGroup = group;
          const isActive = activeTool === id;
          return (
            <React.Fragment key={id}>
              {showSeparator && <div className="icon-rail__separator" role="separator" />}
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
            </React.Fragment>
          );
        })}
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
            className={`icon-rail__button${activeTool === 'settings' ? ' is-active' : ''}`}
            onClick={() => onSelectTool('settings')}
            title="Project settings"
            aria-label="Project settings"
            aria-current={activeTool === 'settings' ? 'page' : undefined}
          >
            <span className="icon-rail__icon" aria-hidden="true">
              <Settings size={18} strokeWidth={activeTool === 'settings' ? 2.1 : 1.75} />
            </span>
            <span className="icon-rail__label">Settings</span>
          </button>
        </>
      )}
    </div>
  );
}

export default IconRail;
