/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@pixospritz/ui';

const ACTION_ROWS = [
  { id: 'move_up', label: 'Move Up', defaultKey: 'w', defaultPad: 'move_up', group: 'Movement' },
  {
    id: 'move_down',
    label: 'Move Down',
    defaultKey: 's',
    defaultPad: 'move_down',
    group: 'Movement',
  },
  {
    id: 'move_left',
    label: 'Move Left',
    defaultKey: 'a',
    defaultPad: 'move_left',
    group: 'Movement',
  },
  {
    id: 'move_right',
    label: 'Move Right',
    defaultKey: 'd',
    defaultPad: 'move_right',
    group: 'Movement',
  },
  {
    id: 'interact',
    label: 'Interact / Confirm (A)',
    defaultKey: 'k',
    defaultPad: 'a',
    group: 'Actions',
  },
  {
    id: 'cancel',
    label: 'Cancel / Back (B)',
    defaultKey: 'Escape',
    defaultPad: 'b',
    group: 'Actions',
  },
  {
    id: 'attack',
    label: 'Action / Attack (X)',
    defaultKey: 'j',
    defaultPad: 'x',
    group: 'Actions',
  },
  { id: 'jump', label: 'Jump / Aux (Y)', defaultKey: ' ', defaultPad: 'y', group: 'Actions' },
  {
    id: 'menu',
    label: 'Start / Pause Menu',
    defaultKey: 'm',
    defaultPad: 'start',
    group: 'System',
  },
  {
    id: 'select_btn',
    label: 'Select / Map & Info',
    defaultKey: 'Tab',
    defaultPad: 'select',
    group: 'System',
  },
  {
    id: 'cam_left',
    label: 'Camera Left (L1)',
    defaultKey: 'q',
    defaultPad: 'l1',
    group: 'Shoulders',
  },
  {
    id: 'cam_right',
    label: 'Camera Right (R1)',
    defaultKey: 'e',
    defaultPad: 'r1',
    group: 'Shoulders',
  },
  { id: 'run', label: 'Run / Sprint (L2)', defaultKey: 'r', defaultPad: 'l2', group: 'Shoulders' },
  {
    id: 'secondary',
    label: 'Secondary (R2)',
    defaultKey: 'f',
    defaultPad: 'r2',
    group: 'Shoulders',
  },
];

const GAMEPAD_CHOICES = [
  { id: 'a', label: 'A / Cross' },
  { id: 'b', label: 'B / Circle' },
  { id: 'x', label: 'X / Square' },
  { id: 'y', label: 'Y / Triangle' },
  { id: 'l1', label: 'L1 / LB' },
  { id: 'r1', label: 'R1 / RB' },
  { id: 'l2', label: 'L2 / LT' },
  { id: 'r2', label: 'R2 / RT' },
  { id: 'start', label: 'Start / Menu' },
  { id: 'select', label: 'Select / Back' },
  { id: 'l3', label: 'L3 (Left Stick)' },
  { id: 'r3', label: 'R3 (Right Stick)' },
  { id: 'move_up', label: 'Move Up (Active)' },
  { id: 'move_down', label: 'Move Down (Active)' },
  { id: 'move_left', label: 'Move Left (Active)' },
  { id: 'move_right', label: 'Move Right (Active)' },
  { id: 'dpad_up', label: 'D-Pad Up' },
  { id: 'dpad_down', label: 'D-Pad Down' },
  { id: 'dpad_left', label: 'D-Pad Left' },
  { id: 'dpad_right', label: 'D-Pad Right' },
  { id: 'stick_up', label: 'L-Stick Up' },
  { id: 'stick_down', label: 'L-Stick Down' },
  { id: 'stick_left', label: 'L-Stick Left' },
  { id: 'stick_right', label: 'L-Stick Right' },
  { id: 'rstick_up', label: 'R-Stick Up' },
  { id: 'rstick_down', label: 'R-Stick Down' },
  { id: 'rstick_left', label: 'R-Stick Left' },
  { id: 'rstick_right', label: 'R-Stick Right' },
];

function formatKeyLabel(val) {
  if (Array.isArray(val)) return val.map(formatKeyLabel).join(' / ');
  if (val === ' ') return 'Space';
  if (!val) return '—';
  const s = String(val);
  return s.length === 1 ? s.toUpperCase() : s;
}

function formatPadLabel(val) {
  const first = Array.isArray(val) ? val[0] : val;
  if (!first) return '—';
  const found = GAMEPAD_CHOICES.find(c => c.id === first);
  return found ? found.label : String(first).toUpperCase();
}

function readInitialConfig(engine, manifest, gameKey) {
  const engineCfg = engine?.inputManager?.getControlConfig?.();
  if (engineCfg) return engineCfg;
  const keyboard = {};
  const gamepad = {};
  for (const row of ACTION_ROWS) {
    keyboard[row.id] = manifest?.controls?.keyboard?.[row.id] ?? row.defaultKey;
    gamepad[row.id] = manifest?.controls?.gamepad?.[row.id] ?? row.defaultPad;
  }
  let stored = null;
  try {
    const raw = localStorage.getItem(`pixospritz_controls:${gameKey}`);
    if (raw) stored = JSON.parse(raw);
  } catch {
    stored = null;
  }
  return {
    keyboard: { ...keyboard, ...(stored?.keyboard || {}) },
    gamepad: { ...gamepad, ...(stored?.gamepad || {}) },
    movementMode: stored?.movementMode || manifest?.controls?.movementMode || 'both',
    deadzone: stored?.deadzone ?? manifest?.controls?.deadzone ?? 0.22,
    rightStickCamera: stored?.rightStickCamera ?? manifest?.controls?.rightStickCamera ?? true,
    connectedGamepads: engine?.inputManager?.gamepad?.getConnectedGamepads?.() || [],
  };
}

/**
 * Interactive Keyboard, Gamepad, Stick-vs-D-Pad, Deadzone & Start/Select/A/B/X/Y/L/R Configurator.
 * Syncs live to `engine.inputManager` and persists per-cartridge overrides in `localStorage`.
 */
export default function ControlsConfigurator({
  engine,
  manifest,
  gameKey = 'global',
  manifestRows = [],
  onClose,
}) {
  const [config, setConfig] = useState(() => readInitialConfig(engine, manifest, gameKey));
  const [listening, setListening] = useState(null); // { actionId, device: 'keyboard'|'gamepad' }
  const [tab, setTab] = useState('remap'); // 'remap' | 'guide'
  const [connectedPads, setConnectedPads] = useState(() => config.connectedGamepads || []);
  const rafRef = useRef(0);

  const commitConfig = useCallback(
    next => {
      setConfig(next);
      if (engine?.inputManager?.savePlayerControlOverrides) {
        engine.inputManager.savePlayerControlOverrides(gameKey, next);
      } else {
        try {
          localStorage.setItem(`pixospritz_controls:${gameKey}`, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
      }
    },
    [engine, gameKey]
  );

  // Live gamepad connection detection
  useEffect(() => {
    const refreshPads = () => {
      if (engine?.inputManager?.gamepad) {
        engine.inputManager.gamepad.poll();
        setConnectedPads(engine.inputManager.gamepad.getConnectedGamepads());
      } else if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = Array.from(navigator.getGamepads() || [])
          .filter(Boolean)
          .map((p, idx) => ({ index: p.index ?? idx, id: p.id || `Controller ${idx + 1}` }));
        setConnectedPads(pads);
      }
    };
    refreshPads();
    window.addEventListener('gamepadconnected', refreshPads);
    window.addEventListener('gamepaddisconnected', refreshPads);
    window.addEventListener('pixos:gamepad-change', refreshPads);
    return () => {
      window.removeEventListener('gamepadconnected', refreshPads);
      window.removeEventListener('gamepaddisconnected', refreshPads);
      window.removeEventListener('pixos:gamepad-change', refreshPads);
    };
  }, [engine]);

  // Capture keyboard press when listening for keyboard rebind
  useEffect(() => {
    if (!listening || listening.device !== 'keyboard') return undefined;
    const onKeyDown = e => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && listening.actionId !== 'cancel' && listening.actionId !== 'start') {
        setListening(null);
        return;
      }
      const keyVal = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      commitConfig({
        ...config,
        keyboard: { ...config.keyboard, [listening.actionId]: keyVal },
      });
      setListening(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listening, config, commitConfig]);

  // Poll live gamepad button press when listening for gamepad rebind
  useEffect(() => {
    if (!listening || listening.device !== 'gamepad') return undefined;
    let active = true;
    const tick = () => {
      if (!active) return;
      const gp = engine?.inputManager?.gamepad;
      if (gp) {
        gp.poll();
        const pressed = gp.getAnyPressedButton();
        if (pressed) {
          commitConfig({
            ...config,
            gamepad: { ...config.gamepad, [listening.actionId]: pressed },
          });
          setListening(null);
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      active = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [listening, engine, config, commitConfig]);

  const handleReset = () => {
    setListening(null);
    if (engine?.inputManager?.resetControlOverrides) {
      engine.inputManager.resetControlOverrides(gameKey);
      setConfig(engine.inputManager.getControlConfig());
    } else {
      try {
        localStorage.removeItem(`pixospritz_controls:${gameKey}`);
      } catch {
        // Ignore
      }
      setConfig(readInitialConfig(null, manifest, gameKey));
    }
  };

  return (
    <div
      className="console-controls-popover console-controls-popover--wide"
      role="dialog"
      aria-label="Controls and Gamepad Configuration"
    >
      <div className="drawer-header-row">
        <strong>Controls &amp; Gamepad</strong>
        <div className="controls-cfg__header-actions">
          <Button
            variant={tab === 'remap' ? 'primary' : 'secondary'}
            size="small"
            className="launcher-button secondary compact"
            onClick={() => setTab('remap')}
          >
            Remap
          </Button>
          {manifestRows.length > 0 && (
            <Button
              variant={tab === 'guide' ? 'primary' : 'secondary'}
              size="small"
              className="launcher-button secondary compact"
              onClick={() => setTab('guide')}
            >
              Guide
            </Button>
          )}
          <Button
            variant="secondary"
            size="small"
            className="launcher-button secondary compact"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </div>

      <div className="controls-cfg__pad-status" role="status" aria-live="polite">
        <span className={`controls-cfg__dot${connectedPads.length > 0 ? ' is-connected' : ''}`} />
        <span>
          {connectedPads.length > 0
            ? `Controller connected: ${connectedPads[0].id}`
            : 'No gamepad detected — connect a controller and press any button'}
        </span>
      </div>

      {tab === 'guide' ? (
        <ul>
          {manifestRows.map((row, idx) => (
            <li key={`${row.action}-${idx}`}>
              <span>{row.action}</span>
              <span>{row.binding}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="controls-cfg__mode-bar">
            <span className="controls-cfg__section-label">Directional Input</span>
            <div
              className="controls-cfg__segmented"
              role="radiogroup"
              aria-label="Control Stick vs D-Pad"
            >
              {[
                { id: 'both', label: 'Stick + D-Pad' },
                { id: 'stick', label: 'Analog Stick' },
                { id: 'dpad', label: 'D-Pad Only' },
              ].map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={config.movementMode === opt.id}
                  className={`controls-cfg__seg-btn${config.movementMode === opt.id ? ' is-active' : ''}`}
                  onClick={() => commitConfig({ ...config, movementMode: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="controls-cfg__sliders">
            <label className="controls-cfg__slider-field">
              <span>Stick Deadzone ({Math.round((config.deadzone ?? 0.22) * 100)}%)</span>
              <input
                type="range"
                min={0.05}
                max={0.5}
                step={0.01}
                value={config.deadzone ?? 0.22}
                onChange={e => commitConfig({ ...config, deadzone: parseFloat(e.target.value) })}
              />
            </label>
            <label className="controls-cfg__checkbox">
              <input
                type="checkbox"
                checked={config.rightStickCamera !== false}
                onChange={e => commitConfig({ ...config, rightStickCamera: e.target.checked })}
              />
              <span>Right Stick Camera</span>
            </label>
          </div>

          <div className="controls-cfg__table" role="table" aria-label="Key and button bindings">
            <div className="controls-cfg__row controls-cfg__row--head" role="row">
              <span role="columnheader">Action</span>
              <span role="columnheader">Keyboard</span>
              <span role="columnheader">Gamepad</span>
            </div>
            {ACTION_ROWS.map(row => {
              const isListeningKey =
                listening?.actionId === row.id && listening?.device === 'keyboard';
              const isListeningPad =
                listening?.actionId === row.id && listening?.device === 'gamepad';
              const curKey = config.keyboard?.[row.id] ?? row.defaultKey;
              const curPad = config.gamepad?.[row.id] ?? row.defaultPad;
              const curPadId = Array.isArray(curPad) ? curPad[0] : curPad;

              return (
                <div key={row.id} className="controls-cfg__row" role="row">
                  <span className="controls-cfg__action-name" role="cell">
                    {row.label}
                  </span>
                  <button
                    type="button"
                    className={`controls-cfg__bind-btn${isListeningKey ? ' is-listening' : ''}`}
                    onClick={() =>
                      setListening(isListeningKey ? null : { actionId: row.id, device: 'keyboard' })
                    }
                    title="Click then press any key to rebind"
                  >
                    {isListeningKey ? 'Press key…' : formatKeyLabel(curKey)}
                  </button>
                  <div className="controls-cfg__pad-cell" role="cell">
                    <select
                      aria-label={`${row.label} gamepad button`}
                      className="controls-cfg__pad-select"
                      value={curPadId || ''}
                      onChange={e =>
                        commitConfig({
                          ...config,
                          gamepad: { ...config.gamepad, [row.id]: e.target.value },
                        })
                      }
                    >
                      {GAMEPAD_CHOICES.map(ch => (
                        <option key={ch.id} value={ch.id}>
                          {ch.label}
                        </option>
                      ))}
                    </select>
                    {connectedPads.length > 0 && (
                      <button
                        type="button"
                        className={`controls-cfg__capture-btn${isListeningPad ? ' is-listening' : ''}`}
                        onClick={() =>
                          setListening(
                            isListeningPad ? null : { actionId: row.id, device: 'gamepad' }
                          )
                        }
                        title="Press a button on your controller to capture"
                      >
                        {isListeningPad ? '…' : '●'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="controls-cfg__footer">
            <span className="controls-cfg__hint">Saved automatically for this cartridge</span>
            <Button
              variant="secondary"
              size="small"
              className="launcher-button secondary compact"
              onClick={handleReset}
            >
              Reset Defaults
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
