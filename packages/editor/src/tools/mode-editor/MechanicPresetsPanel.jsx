/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Badge, Button } from '@pixospritz/ui';
import { MECHANIC_PRESETS, getDefaultPresetConfig } from './mechanicPresets.js';

/**
 * Visual toggleable Mechanic Presets deck for ModeEditor.
 * Compiles slider/toggle configurations into marker-fenced PixoScript blocks
 * without clobbering custom user code outside the preset markers.
 */
export default function MechanicPresetsPanel({
  enabledIds = [],
  paramsById = {},
  onTogglePreset,
  onChangeParam,
  onApply,
  onJumpToCode = null,
}) {
  const enabledSet = new Set(enabledIds);

  return (
    <details
      open={enabledIds.length > 0}
      className="mode-editor__disclosure mode-editor__presets"
      aria-label="Visual Mechanic Presets"
    >
      <summary className="mode-editor__summary mode-editor__presets-summary">
        <span>Zero-Boilerplate Mechanic Presets</span>
        <Badge variant={enabledIds.length > 0 ? 'info' : 'default'}>
          {enabledIds.length} active
        </Badge>
      </summary>
      <p className="mode-editor__presets-hint">
        Toggle genre mechanics and tune sliders — compiles cleanly into marker-fenced{' '}
        <code>.pxs</code> blocks while preserving your custom scripts.
      </p>

      <div className="mode-editor__presets-grid">
        {MECHANIC_PRESETS.map(preset => {
          const active = enabledSet.has(preset.id);
          const cfg = { ...getDefaultPresetConfig(preset.id), ...(paramsById[preset.id] || {}) };
          return (
            <div
              key={preset.id}
              className={`mode-editor__preset-card${active ? ' is-active' : ''}`}
            >
              <label className="mode-editor__preset-header">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => onTogglePreset(preset.id)}
                />
                <div className="mode-editor__preset-titles">
                  <span className="mode-editor__blueprint-tag">{preset.category}</span>
                  <strong>{preset.label}</strong>
                </div>
              </label>
              <p className="mode-editor__blueprint-desc">{preset.summary}</p>
              {active && (
                <div className="mode-editor__preset-controls">
                  {preset.controls.map(ctrl =>
                    ctrl.type === 'boolean' ? (
                      <label key={ctrl.key} className="ps-row-sm-text">
                        <input
                          type="checkbox"
                          checked={Boolean(cfg[ctrl.key])}
                          onChange={e => onChangeParam(preset.id, ctrl.key, e.target.checked)}
                        />
                        <span>{ctrl.label}</span>
                      </label>
                    ) : (
                      <label key={ctrl.key} className="ps-flex-col-xs">
                        <span className="ps-muted-xs">
                          {ctrl.label}: <strong>{cfg[ctrl.key]}</strong>
                        </span>
                        <input
                          type="range"
                          min={ctrl.min}
                          max={ctrl.max}
                          step={ctrl.step}
                          value={Number(cfg[ctrl.key])}
                          onChange={e => onChangeParam(preset.id, ctrl.key, Number(e.target.value))}
                        />
                      </label>
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mode-editor__snippet-bar">
        <Button variant="primary" size="small" onClick={onApply}>
          Apply Presets to .pxs
        </Button>
        {onJumpToCode && (
          <Button variant="secondary" size="small" onClick={onJumpToCode}>
            Jump to Code
          </Button>
        )}
      </div>
    </details>
  );
}
