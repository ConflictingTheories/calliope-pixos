/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Button, Field, Input } from '@pixospritz/ui';
import HudMobileControllerPanel from '../tools/hud-editor/HudMobileControllerPanel.jsx';

const DEFAULT_BINDINGS = [
  { id: 'move_up', label: 'Move Up', keyboard: 'w', gamepad: 'move_up' },
  { id: 'move_down', label: 'Move Down', keyboard: 's', gamepad: 'move_down' },
  { id: 'move_left', label: 'Move Left', keyboard: 'a', gamepad: 'move_left' },
  { id: 'move_right', label: 'Move Right', keyboard: 'd', gamepad: 'move_right' },
  { id: 'interact', label: 'Interact / Confirm (A)', keyboard: 'k', gamepad: 'a' },
  { id: 'cancel', label: 'Cancel / Back (B)', keyboard: 'Escape', gamepad: 'b' },
  { id: 'attack', label: 'Action / Attack (X)', keyboard: 'j', gamepad: 'x' },
  { id: 'jump', label: 'Jump / Aux (Y)', keyboard: ' ', gamepad: 'y' },
  { id: 'menu', label: 'Start / Pause Menu', keyboard: 'm', gamepad: 'start' },
  { id: 'select_btn', label: 'Select / Map & Info', keyboard: 'Tab', gamepad: 'select' },
  { id: 'cam_left', label: 'Camera Left (L1)', keyboard: 'q', gamepad: 'l1' },
  { id: 'cam_right', label: 'Camera Right (R1)', keyboard: 'e', gamepad: 'r1' },
  { id: 'run', label: 'Run / Sprint (L2)', keyboard: 'r', gamepad: 'l2' },
  { id: 'secondary', label: 'Secondary (R2)', keyboard: 'f', gamepad: 'r2' },
];

const GAMEPAD_BUTTON_OPTIONS = [
  { id: 'a', label: 'A / Cross (South)' },
  { id: 'b', label: 'B / Circle (East)' },
  { id: 'x', label: 'X / Square (West)' },
  { id: 'y', label: 'Y / Triangle (North)' },
  { id: 'l1', label: 'L1 / LB' },
  { id: 'r1', label: 'R1 / RB' },
  { id: 'l2', label: 'L2 / LT' },
  { id: 'r2', label: 'R2 / RT' },
  { id: 'start', label: 'Start / Menu' },
  { id: 'select', label: 'Select / Back' },
  { id: 'l3', label: 'L3 (Left Stick Press)' },
  { id: 'r3', label: 'R3 (Right Stick Press)' },
  { id: 'move_up', label: 'Move Up (Active Mode)' },
  { id: 'move_down', label: 'Move Down (Active Mode)' },
  { id: 'move_left', label: 'Move Left (Active Mode)' },
  { id: 'move_right', label: 'Move Right (Active Mode)' },
  { id: 'dpad_up', label: 'D-Pad Up' },
  { id: 'dpad_down', label: 'D-Pad Down' },
  { id: 'dpad_left', label: 'D-Pad Left' },
  { id: 'dpad_right', label: 'D-Pad Right' },
  { id: 'stick_up', label: 'Left Stick Up' },
  { id: 'stick_down', label: 'Left Stick Down' },
  { id: 'stick_left', label: 'Left Stick Left' },
  { id: 'stick_right', label: 'Left Stick Right' },
  { id: 'rstick_up', label: 'Right Stick Up' },
  { id: 'rstick_down', label: 'Right Stick Down' },
  { id: 'rstick_left', label: 'Right Stick Left' },
  { id: 'rstick_right', label: 'Right Stick Right' },
];

/**
 * Studio Project Settings tab for authoring default game keyboard keymaps,
 * gamepad button mappings (A/B/X/Y/L1/R1/L2/R2/Start/Select), Stick vs. D-Pad
 * movement mode, deadzone, and Right Stick camera control in `manifest.controls`.
 */
export default function ProjectSettingsControlsTab({ controls, onChange }) {
  const cfg = controls && typeof controls === 'object' && !Array.isArray(controls) ? controls : {};
  const keyboard = cfg.keyboard && typeof cfg.keyboard === 'object' ? cfg.keyboard : {};
  const gamepad = cfg.gamepad && typeof cfg.gamepad === 'object' ? cfg.gamepad : {};
  const movementMode = cfg.movementMode || 'both';
  const deadzone = Number.isFinite(Number(cfg.deadzone)) ? Number(cfg.deadzone) : 0.22;
  const rightStickCamera = cfg.rightStickCamera !== false;

  const updateControls = patch => {
    onChange({
      ...cfg,
      ...patch,
    });
  };

  const updateDeviceBinding = (device, actionId, value) => {
    const prevMap = device === 'keyboard' ? keyboard : gamepad;
    updateControls({
      [device]: {
        ...prevMap,
        [actionId]: value,
      },
    });
  };

  const applyDefaults = () => {
    const nextKb = {};
    const nextPad = {};
    for (const row of DEFAULT_BINDINGS) {
      nextKb[row.id] = row.keyboard;
      nextPad[row.id] = row.gamepad;
    }
    onChange({
      movementMode: 'both',
      deadzone: 0.22,
      rightStickCamera: true,
      keyboard: nextKb,
      gamepad: nextPad,
    });
  };

  return (
    <div className="project-settings__stack">
      <div className="project-settings__byoc-banner">
        <div>
          <strong>Default Controls, Keymaps &amp; Gamepad Profile</strong>
          <p className="project-settings__muted-copy" style={{ margin: '4px 0 0' }}>
            Defines the cartridge&apos;s default keyboard keys, controller buttons (A/B/X/Y, L/R,
            Start/Select), and Stick vs. D-Pad policy. Players can customize overrides in Console.
          </p>
        </div>
        <Button variant="secondary" size="small" onClick={applyDefaults}>
          Reset Defaults
        </Button>
      </div>

      <div className="ps-grid-3-md">
        <Field
          label="Controller Movement Input"
          hint="Choose whether movement uses Left Analog Stick, D-Pad, or both."
        >
          <select
            className="ps-input"
            aria-label="Controller Movement Input"
            value={movementMode}
            onChange={e => updateControls({ movementMode: e.target.value })}
          >
            <option value="both">Both (Analog Stick + D-Pad)</option>
            <option value="stick">Analog Stick Only (frees D-Pad)</option>
            <option value="dpad">D-Pad Only (Classic Grid)</option>
          </select>
        </Field>

        <Field
          label={`Analog Stick Deadzone (${Math.round(deadzone * 100)}%)`}
          hint="Ignores small stick drift below this threshold."
        >
          <input
            type="range"
            min={0.05}
            max={0.5}
            step={0.01}
            value={deadzone}
            onChange={e => updateControls({ deadzone: parseFloat(e.target.value) })}
          />
        </Field>

        <Field label="Right Analog Stick">
          <label className="ps-row-sm-text" style={{ marginTop: 6 }}>
            <input
              type="checkbox"
              checked={rightStickCamera}
              onChange={e => updateControls({ rightStickCamera: e.target.checked })}
            />
            Orbit &amp; Zoom Camera with Right Stick
          </label>
        </Field>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.4fr 1fr 1.2fr',
          gap: '6px 10px',
          alignItems: 'center',
        }}
      >
        <strong style={{ fontSize: 12, opacity: 0.75 }}>Action</strong>
        <strong style={{ fontSize: 12, opacity: 0.75 }}>Keyboard Key</strong>
        <strong style={{ fontSize: 12, opacity: 0.75 }}>Gamepad Button</strong>

        {DEFAULT_BINDINGS.map(row => {
          const kbVal = keyboard[row.id] ?? row.keyboard;
          const kbText = Array.isArray(kbVal) ? kbVal.join(', ') : String(kbVal ?? '');
          const padVal = gamepad[row.id] ?? row.gamepad;
          const padId = Array.isArray(padVal) ? padVal[0] : String(padVal ?? '');

          return (
            <div key={row.id} style={{ display: 'contents' }}>
              <span style={{ fontSize: 13 }}>{row.label}</span>
              <Input
                type="text"
                aria-label={`${row.label} keyboard key`}
                value={kbText === ' ' ? 'Space' : kbText}
                placeholder={row.keyboard === ' ' ? 'Space' : row.keyboard}
                onChange={e => {
                  const raw = e.target.value;
                  const normalized = raw.trim().toLowerCase() === 'space' ? ' ' : raw;
                  updateDeviceBinding('keyboard', row.id, normalized);
                }}
              />
              <select
                className="ps-input"
                aria-label={`${row.label} gamepad button`}
                value={padId}
                onChange={e => updateDeviceBinding('gamepad', row.id, e.target.value)}
              >
                {GAMEPAD_BUTTON_OPTIONS.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      <hr className="project-settings__divider" />
      <HudMobileControllerPanel
        value={cfg.touch}
        onChange={nextTouch => updateControls({ touch: nextTouch })}
      />
    </div>
  );
}
