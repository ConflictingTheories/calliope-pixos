/*
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor – IconRail
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Godot-style icon rail: narrow vertical toolbar with icon + label
 * buttons for switching between editor tools. 72px wide, labels
 * prevent icon ambiguity.
 */

import React from 'react';
import './IconRail.css';

const TOOLS = [
  // World Overview & Linkages
  { id: 'world-overview', icon: '🌐', label: 'World', group: 'overview', title: 'World & Zone Linkages' },
  // Core creation tools
  { id: 'map-editor', icon: '🗺️', label: 'Map', group: 'core', title: 'Map / Zone Editor' },
  { id: 'sprite-editor', icon: '🎨', label: 'Sprite', group: 'core', title: 'Sprite & Animation Editor' },
  { id: 'tile-editor', icon: '🧱', label: 'Tile', group: 'core', title: 'Tileset Editor' },
  { id: 'script-editor', icon: '📝', label: 'Script', group: 'core', title: 'PixoScript Editor' },
  { id: 'menu-editor', icon: '📋', label: 'Menu', group: 'core', title: 'Menu Editor' },
  // Specialized
  { id: 'cutscene-tool', icon: '🎬', label: 'Scene', group: 'specialized', title: 'Cutscene & Dialogue Editor' },
  { id: 'mode-editor', icon: '🎭', label: 'Mode', group: 'specialized', title: 'Game Mode Editor' },
  { id: 'skybox-editor', icon: '🌌', label: 'Skybox', group: 'specialized', title: 'Skybox Editor' },
  // Viewer
  { id: 'model-preview', icon: '📦', label: 'Model', group: 'viewer', title: '3D Model Previewer' },
  // Assist
  { id: 'ai-generator', icon: '✨', label: 'AI', group: 'assist', title: 'AI Asset Generator' },
];

const GROUPS = ['overview', 'core', 'specialized', 'viewer', 'assist'];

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
      {onSelectTool && TOOLS.map(tool => {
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
              title={tool.label}
              aria-current={activeTool === tool.id ? 'page' : undefined}
              aria-label={tool.title}
            >
              <span className="icon-rail__icon" aria-hidden="true">{tool.icon}</span>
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
            <span className="icon-rail__icon" aria-hidden="true">📁</span>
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
            <span className="icon-rail__icon" aria-hidden="true">⚙️</span>
            <span className="icon-rail__label">Settings</span>
          </button>
        </>
      )}
    </div>
  );
}

export default IconRail;
