/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Button, Field, Input } from '@pixospritz/ui';

export const DEFAULT_TOUCH_CONFIG = Object.freeze({
  directionMode: 'dpad4', // 'dpad4' | 'dpad8' | 'stick'
  rightStick: false,
  showShoulders: true,
  showSystem: true,
  style: 'themed', // 'themed' | 'classic' | 'minimal' | 'neon'
  opacity: 0.92,
  scale: 1,
  buttons: {
    a: { label: 'A', action: 'interact' },
    b: { label: 'B', action: 'clear_speech' },
    x: { label: 'X', action: 'attack' },
    y: { label: 'Y', action: 'run' },
    l: { label: 'L', action: 'cam_left' },
    r: { label: 'R', action: 'cam_right' },
    select: { label: 'SELECT', action: 'select_btn' },
    start: { label: 'START', action: 'menu' },
  },
});

const ACTION_CHOICES = [
  { id: 'interact', label: 'Interact / Confirm' },
  { id: 'clear_speech', label: 'Cancel / Back' },
  { id: 'attack', label: 'Attack / Action X' },
  { id: 'jump', label: 'Jump' },
  { id: 'run', label: 'Run / Sprint' },
  { id: 'secondary', label: 'Secondary Action' },
  { id: 'menu', label: 'Start / Pause Menu' },
  { id: 'select_btn', label: 'Select / Info' },
  { id: 'cam_left', label: 'Camera Left' },
  { id: 'cam_right', label: 'Camera Right' },
];

const BUTTON_SLOTS = [
  { key: 'a', name: 'Primary (A)' },
  { key: 'b', name: 'Secondary (B)' },
  { key: 'x', name: 'Aux 1 (X)' },
  { key: 'y', name: 'Aux 2 (Y)' },
  { key: 'l', name: 'Left Shoulder (L)' },
  { key: 'r', name: 'Right Shoulder (R)' },
  { key: 'select', name: 'Select' },
  { key: 'start', name: 'Start' },
];

/**
 * Reusable Studio configuration panel for the visual Mobile / On-Screen Virtual Controller.
 * Used in both HUD & UI Theme Studio (with live preview) and Project Settings → Controls.
 */
export default function HudMobileControllerPanel({ value, onChange }) {
  const cfg = {
    ...DEFAULT_TOUCH_CONFIG,
    ...(value && typeof value === 'object' ? value : {}),
    buttons: {
      ...DEFAULT_TOUCH_CONFIG.buttons,
      ...(value?.buttons && typeof value.buttons === 'object' ? value.buttons : {}),
    },
  };

  const patch = partial => onChange?.({ ...cfg, ...partial });

  const patchButton = (key, partial) => {
    patch({
      buttons: {
        ...cfg.buttons,
        [key]: { ...cfg.buttons[key], ...partial },
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        <strong style={{ fontSize: 13 }}>Mobile / On-Screen Controller</strong>
        <Button
          size="small"
          variant="ghost"
          onClick={() => onChange?.({ ...DEFAULT_TOUCH_CONFIG })}
        >
          Reset Pad
        </Button>
      </div>

      <Field
        label="Directional Control"
        hint="Choose 4-way D-Pad, 8-way diagonal D-Pad, or Left Analog Thumbstick."
      >
        <select
          className="ps-input"
          aria-label="Mobile directional control type"
          value={cfg.directionMode}
          onChange={e => patch({ directionMode: e.target.value })}
        >
          <option value="dpad4">4-Way D-Pad (Classic)</option>
          <option value="dpad8">8-Way D-Pad (With Diagonals)</option>
          <option value="stick">Left Analog Control Stick</option>
        </select>
      </Field>

      <Field
        label="Visual Style"
        hint="Matches your active HUD theme or uses a dedicated overlay look."
      >
        <select
          className="ps-input"
          aria-label="Mobile controller visual style"
          value={cfg.style}
          onChange={e => patch({ style: e.target.value })}
        >
          <option value="themed">HUD Theme Matched</option>
          <option value="classic">Classic Dark Glass</option>
          <option value="minimal">Minimal Outline</option>
          <option value="neon">Neon Prism</option>
        </select>
      </Field>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="ps-row-sm-text">
          <input
            type="checkbox"
            checked={Boolean(cfg.rightStick)}
            onChange={e => patch({ rightStick: e.target.checked })}
          />
          Show Right Analog Stick (Camera Orbit / Zoom)
        </label>
        <label className="ps-row-sm-text">
          <input
            type="checkbox"
            checked={cfg.showShoulders !== false}
            onChange={e => patch({ showShoulders: e.target.checked })}
          />
          Show L / R Shoulder Buttons
        </label>
        <label className="ps-row-sm-text">
          <input
            type="checkbox"
            checked={cfg.showSystem !== false}
            onChange={e => patch({ showSystem: e.target.checked })}
          />
          Show SELECT / START Buttons
        </label>
      </div>

      <div className="ps-grid-2-md">
        <Field label={`Opacity (${Math.round((cfg.opacity ?? 0.92) * 100)}%)`}>
          <input
            type="range"
            min={0.3}
            max={1}
            step={0.05}
            value={cfg.opacity ?? 0.92}
            onChange={e => patch({ opacity: parseFloat(e.target.value) })}
          />
        </Field>
        <Field label={`Scale (${Math.round((cfg.scale ?? 1) * 100)}%)`}>
          <input
            type="range"
            min={0.75}
            max={1.3}
            step={0.05}
            value={cfg.scale ?? 1}
            onChange={e => patch({ scale: parseFloat(e.target.value) })}
          />
        </Field>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <strong style={{ fontSize: 12, opacity: 0.85 }}>Action Button Labels &amp; Bindings</strong>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 64px 1.2fr',
            gap: '5px 8px',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: 11, opacity: 0.7 }}>Button</span>
          <span style={{ fontSize: 11, opacity: 0.7 }}>Label</span>
          <span style={{ fontSize: 11, opacity: 0.7 }}>Action</span>
          {BUTTON_SLOTS.map(slot => {
            const b = cfg.buttons[slot.key] || DEFAULT_TOUCH_CONFIG.buttons[slot.key];
            return (
              <div key={slot.key} style={{ display: 'contents' }}>
                <span style={{ fontSize: 12 }}>{slot.name}</span>
                <Input
                  type="text"
                  aria-label={`${slot.name} display label`}
                  value={b.label || ''}
                  onChange={e => patchButton(slot.key, { label: e.target.value })}
                />
                <select
                  className="ps-input"
                  aria-label={`${slot.name} bound action`}
                  value={b.action || ''}
                  onChange={e => patchButton(slot.key, { action: e.target.value })}
                >
                  {ACTION_CHOICES.map(act => (
                    <option key={act.id} value={act.id}>
                      {act.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
