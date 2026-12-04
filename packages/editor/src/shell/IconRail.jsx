/*
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor – IconRail
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Godot-style icon rail: narrow vertical toolbar with icon + label
 * buttons for switching between all editor tools.
 */

import React from 'react';
import './IconRail.css';

const TOOLS = [
  // Navigate
  {
    id: 'world-overview',
    icon: '🌐',
    label: 'World',
    group: 'navigate',
    title: 'World & Zone Linkages',
  },
  // Create
  { id: 'map-editor', icon: '🗺️', label: 'Map', group: 'create', title: 'Map / Zone Editor' },
  {
    id: 'sprite-editor',
    icon: '🎨',
    label: 'Sprite',
    group: 'create',
    title: 'Sprite & Animation Editor',
  },
  {
    id: 'tileset-editor',
    icon: '🧱',
    label: 'Tileset',
    group: 'create',
    title: '3D Block & Tileset Studio',
  },
  {
    id: 'tile-editor',
    icon: '🧩',
    label: 'Tile',
    group: 'create',
    title: 'Tile Definition Editor',
  },
  {
    id: 'geometry-editor-3d',
    icon: '📐',
    label: 'Geo 3D',
    group: 'create',
    title: '3D Block Geometry Editor',
  },
  { id: 'script-editor', icon: '📝', label: 'Script', group: 'create', title: 'PixoScript Editor' },
  { id: 'menu-editor', icon: '📋', label: 'Menu', group: 'create', title: 'Menu Editor' },
  // Compose & Systems
  {
    id: 'cutscene-tool',
    icon: '🎬',
    label: 'Scene',
    group: 'compose',
    title: 'Cutscene & Dialogue Editor',
  },
  { id: 'mode-editor', icon: '🎭', label: 'Mode', group: 'compose', title: 'Game Mode Editor' },
  {
    id: 'vfx-skill-editor',
    icon: '💥',
    label: 'VFX',
    group: 'compose',
    title: 'VFX & Skill Timeline Editor',
  },
  {
    id: 'rpg-database-editor',
    icon: '📊',
    label: 'RPG DB',
    group: 'compose',
    title: 'RPG Database Editor',
  },
  { id: 'shader-editor', icon: '✨', label: 'Shader', group: 'compose', title: 'Shader Editor' },
  { id: 'skybox-editor', icon: '🌌', label: 'Skybox', group: 'compose', title: 'Skybox Editor' },
  // Scene & Network
  {
    id: 'portal-editor',
    icon: '🚪',
    label: 'Portals',
    group: 'scene',
    title: 'Portal & Doorway Editor',
  },
  {
    id: 'light-editor',
    icon: '💡',
    label: 'Lights',
    group: 'scene',
    title: 'Scene Lighting Editor',
  },
  {
    id: 'behavior-editor',
    icon: '🤖',
    label: 'Behavior',
    group: 'scene',
    title: 'Object Behavior Editor',
  },
  {
    id: 'network-editor',
    icon: '🔗',
    label: 'Network',
    group: 'scene',
    title: 'Multiplayer & Network Settings',
  },
  // Inspect / assist
  {
    id: 'model-preview',
    icon: '📦',
    label: 'Model',
    group: 'inspect',
    title: '3D Model Previewer',
  },
  { id: 'ai-generator', icon: '🪄', label: 'AI', group: 'assist', title: 'AI Asset Generator' },
  {
    id: 'update-tracker',
    icon: '📜',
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
        TOOLS.map(tool => {
          const showSeparator = lastGroup && tool.group !== lastGroup;
          lastGroup = tool.group;
          return (
            <React.Fragment key={tool.id}>
              {showSeparator && <div className="icon-rail__separator" />}
              <button
                type="button"
                data-tool={tool.id}
                className={`icon-rail__button${activeTool === tool.id ? ' is-active' : ''}`}
                onClick={() => onSelectTool(tool.id)}
                title={tool.title || tool.label}
                aria-current={activeTool === tool.id ? 'page' : undefined}
                aria-label={tool.title}
              >
                <span className="icon-rail__icon" aria-hidden="true">
                  {tool.icon}
                </span>
                <span className="icon-rail__label">{tool.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      {onToggleAssets && (
        <>
          {(onSelectTool || lastGroup) && <div className="icon-rail__separator" />}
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
              📁
            </span>
            <span className="icon-rail__label">Assets</span>
          </button>
        </>
      )}
      {onSelectTool && (
        <>
          <div className="icon-rail__separator" />
          <button
            type="button"
            className={`icon-rail__button${activeTool === 'settings' ? ' is-active' : ''}`}
            onClick={() => onSelectTool('settings')}
            title="Settings"
            aria-label="Project settings"
            aria-current={activeTool === 'settings' ? 'page' : undefined}
          >
            <span className="icon-rail__icon" aria-hidden="true">
              ⚙️
            </span>
            <span className="icon-rail__label">Settings</span>
          </button>
        </>
      )}
    </div>
  );
}

export default IconRail;
