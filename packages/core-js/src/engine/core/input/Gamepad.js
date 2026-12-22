/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Standard W3C Gamepad API button index map (Xbox / PlayStation / Switch Pro / Steam Deck).
 */
export const GAMEPAD_BUTTON_INDEX = {
  a: 0,
  south: 0,
  b: 1,
  east: 1,
  x: 2,
  west: 2,
  y: 3,
  north: 3,
  l1: 4,
  lb: 4,
  r1: 5,
  rb: 5,
  l2: 6,
  lt: 6,
  r2: 7,
  rt: 7,
  select: 8,
  back: 8,
  share: 8,
  start: 9,
  options: 9,
  menu: 9,
  l3: 10,
  r3: 11,
  dpad_up: 12,
  dpad_down: 13,
  dpad_left: 14,
  dpad_right: 15,
};

export const CANONICAL_GAMEPAD_BUTTONS = [
  { id: 'a', label: 'A / Cross (South)' },
  { id: 'b', label: 'B / Circle (East)' },
  { id: 'x', label: 'X / Square (West)' },
  { id: 'y', label: 'Y / Triangle (North)' },
  { id: 'l1', label: 'L1 / LB' },
  { id: 'r1', label: 'R1 / RB' },
  { id: 'l2', label: 'L2 / LT' },
  { id: 'r2', label: 'R2 / RT' },
  { id: 'select', label: 'Select / Back' },
  { id: 'start', label: 'Start / Menu' },
  { id: 'l3', label: 'L3 (Left Stick Press)' },
  { id: 'r3', label: 'R3 (Right Stick Press)' },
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
  { id: 'move_up', label: 'Move Up (Active Mode)' },
  { id: 'move_down', label: 'Move Down (Active Mode)' },
  { id: 'move_left', label: 'Move Left (Active Mode)' },
  { id: 'move_right', label: 'Move Right (Active Mode)' },
];

const INDEX_TO_CANONICAL = [
  'a',
  'b',
  'x',
  'y',
  'l1',
  'r1',
  'l2',
  'r2',
  'select',
  'start',
  'l3',
  'r3',
  'dpad_up',
  'dpad_down',
  'dpad_left',
  'dpad_right',
];

const AXIS_THRESHOLD = 0.5;

/**
 * Gamepad - Standard W3C Gamepad API poller for PixoSpritz.
 * Supports D-Pad, Left & Right Analog Sticks with configurable deadzone,
 * movementMode ('both' | 'stick' | 'dpad'), and face/shoulder/Start/Select buttons.
 */
export default class Gamepad {
  /**
   * @param {import('../index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    this.deadzone = 0.22;
    /** @type {'both'|'stick'|'dpad'} */
    this.movementMode = 'both';
    this.rightStickCamera = true;
    this.activeButtons = new Set();
    this.prevButtons = new Set();
    this.justPressedButtons = new Set();
    this.leftStick = { x: 0, y: 0 };
    this.rightStick = { x: 0, y: 0 };
    this.connectedPads = [];
    this.touchmap = {};
    this._lastPollTime = -1;
    this._listeners = new Map();
    this._nextListenerId = 1;
    this._bound = false;
    this._onConnect = this._handlePadEvent.bind(this, true);
    this._onDisconnect = this._handlePadEvent.bind(this, false);
  }

  init() {
    if (this._bound || typeof window === 'undefined') return;
    window.addEventListener('gamepadconnected', this._onConnect);
    window.addEventListener('gamepaddisconnected', this._onDisconnect);
    this._bound = true;
    this.poll();
  }

  dispose() {
    if (this._bound && typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this._onConnect);
      window.removeEventListener('gamepaddisconnected', this._onDisconnect);
      this._bound = false;
    }
    this.activeButtons.clear();
    this.prevButtons.clear();
    this.justPressedButtons.clear();
    this._listeners.clear();
    this.leftStick = { x: 0, y: 0 };
    this.rightStick = { x: 0, y: 0 };
    this.connectedPads = [];
  }

  _handlePadEvent(connected, event) {
    this.poll();
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent('pixos:gamepad-change', {
          detail: {
            connected,
            id: event?.gamepad?.id || '',
            index: event?.gamepad?.index ?? -1,
            gamepads: this.getConnectedGamepads(),
          },
        })
      );
    }
  }

  /**
   * Configures deadzone, movementMode ('both'|'stick'|'dpad'), and rightStickCamera.
   * @param {{ deadzone?: number, movementMode?: string, rightStickCamera?: boolean }} opts
   */
  configure(opts = {}) {
    if (opts && typeof opts === 'object') {
      if (Number.isFinite(Number(opts.deadzone))) {
        this.deadzone = Math.max(0.05, Math.min(0.65, Number(opts.deadzone)));
      }
      if (
        opts.movementMode === 'both' ||
        opts.movementMode === 'stick' ||
        opts.movementMode === 'dpad'
      ) {
        this.movementMode = opts.movementMode;
      }
      if (typeof opts.rightStickCamera === 'boolean') {
        this.rightStickCamera = opts.rightStickCamera;
      }
    }
  }

  _applyDeadzone(value) {
    const v = Number(value) || 0;
    if (Math.abs(v) < this.deadzone) return 0;
    const sign = Math.sign(v);
    return (sign * (Math.abs(v) - this.deadzone)) / Math.max(0.01, 1 - this.deadzone);
  }

  /**
   * Polls `navigator.getGamepads()` and updates active/justPressed states.
   */
  poll() {
    this.prevButtons = new Set(this.activeButtons);
    this.activeButtons.clear();
    this.justPressedButtons.clear();
    this.leftStick = { x: 0, y: 0 };
    this.rightStick = { x: 0, y: 0 };

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.connectedPads = [];
      return;
    }

    const rawPads = navigator.getGamepads() || [];
    const connected = [];
    let lx = 0;
    let ly = 0;
    let rx = 0;
    let ry = 0;

    for (let i = 0; i < rawPads.length; i++) {
      const pad = rawPads[i];
      if (!pad || pad.connected === false) continue;
      connected.push({
        index: pad.index ?? i,
        id: pad.id || `Controller ${i + 1}`,
        mapping: pad.mapping || 'standard',
        buttonsCount: pad.buttons?.length || 0,
        axesCount: pad.axes?.length || 0,
      });

      const buttons = pad.buttons || [];
      for (let b = 0; b < INDEX_TO_CANONICAL.length; b++) {
        const btn = buttons[b];
        if (!btn) continue;
        const pressed = Boolean(btn.pressed) || (typeof btn.value === 'number' && btn.value > 0.5);
        if (pressed) {
          this.activeButtons.add(INDEX_TO_CANONICAL[b]);
        }
      }

      const axes = pad.axes || [];
      if (axes.length >= 2) {
        const ax = this._applyDeadzone(axes[0]);
        const ay = this._applyDeadzone(axes[1]);
        if (Math.hypot(ax, ay) > Math.hypot(lx, ly)) {
          lx = ax;
          ly = ay;
        }
      }
      if (axes.length >= 4) {
        const rax = this._applyDeadzone(axes[2]);
        const ray = this._applyDeadzone(axes[3]);
        if (Math.hypot(rax, ray) > Math.hypot(rx, ry)) {
          rx = rax;
          ry = ray;
        }
      }
    }

    this.connectedPads = connected;
    this.leftStick = { x: lx, y: ly };
    this.rightStick = { x: rx, y: ry };

    if (ly < -AXIS_THRESHOLD) this.activeButtons.add('stick_up');
    if (ly > AXIS_THRESHOLD) this.activeButtons.add('stick_down');
    if (lx < -AXIS_THRESHOLD) this.activeButtons.add('stick_left');
    if (lx > AXIS_THRESHOLD) this.activeButtons.add('stick_right');

    if (ry < -AXIS_THRESHOLD) this.activeButtons.add('rstick_up');
    if (ry > AXIS_THRESHOLD) this.activeButtons.add('rstick_down');
    if (rx < -AXIS_THRESHOLD) this.activeButtons.add('rstick_left');
    if (rx > AXIS_THRESHOLD) this.activeButtons.add('rstick_right');

    for (const btn of this.activeButtons) {
      if (!this.prevButtons.has(btn)) {
        this.justPressedButtons.add(btn);
      }
    }

    const mv = this.getMovementVector();
    this.touchmap = {
      'x-dir': mv.x > 0.25 ? 1 : mv.x < -0.25 ? -1 : 0,
      'y-dir': mv.y > 0.25 ? 1 : mv.y < -0.25 ? -1 : 0,
      a: this.activeButtons.has('a') ? 1 : 0,
      b: this.activeButtons.has('b') ? 1 : 0,
      x: this.activeButtons.has('x') ? 1 : 0,
      y: this.activeButtons.has('y') ? 1 : 0,
      start: this.activeButtons.has('start') ? 1 : 0,
      select: this.activeButtons.has('select') ? 1 : 0,
    };

    if (this.justPressedButtons.size > 0 && this._listeners.size > 0) {
      for (const listener of this._listeners.values()) {
        try {
          listener(Array.from(this.justPressedButtons), this);
        } catch {
          // Ignore listener errors
        }
      }
    }
  }

  /**
   * Legacy World.checkInput compatibility: polls gamepads and returns `touchmap`.
   * @returns {Record<string, number>}
   */
  checkInput() {
    this.poll();
    return this.touchmap;
  }

  /**
   * Normalizes a button alias (e.g. 'lb' -> 'l1', 'back' -> 'select').
   * @param {string} name
   * @returns {string}
   */
  _normalizeName(name) {
    const key = String(name || '')
      .trim()
      .toLowerCase();
    if (key in GAMEPAD_BUTTON_INDEX) {
      return INDEX_TO_CANONICAL[GAMEPAD_BUTTON_INDEX[key]];
    }
    return key;
  }

  /**
   * Checks whether a button or virtual directional input is currently pressed.
   * Respects `movementMode` ('both' | 'stick' | 'dpad') for `move_*` aliases.
   * @param {string|string[]} button
   * @returns {boolean}
   */
  isButtonPressed(button) {
    if (Array.isArray(button)) {
      return button.some(b => this.isButtonPressed(b));
    }
    const key = this._normalizeName(button);
    if (!key) return false;

    if (key === 'move_up' || key === 'move_down' || key === 'move_left' || key === 'move_right') {
      const dir = key.slice(5); // 'up' | 'down' | 'left' | 'right'
      const useStick = this.movementMode === 'both' || this.movementMode === 'stick';
      const useDpad = this.movementMode === 'both' || this.movementMode === 'dpad';
      return (
        (useDpad && this.activeButtons.has(`dpad_${dir}`)) ||
        (useStick && this.activeButtons.has(`stick_${dir}`))
      );
    }

    return this.activeButtons.has(key);
  }

  /**
   * Alias for `isButtonPressed` (backward compatibility with Avatar/dialogue/interact actions).
   * @param {string|string[]} button
   * @returns {boolean}
   */
  keyPressed(button) {
    return this.isButtonPressed(button);
  }

  /**
   * Returns true only on the frame the button transitioned from up to down.
   * @param {string|string[]} button
   * @returns {boolean}
   */
  wasButtonPressed(button) {
    if (Array.isArray(button)) {
      return button.some(b => this.wasButtonPressed(b));
    }
    const key = this._normalizeName(button);
    if (!key) return false;
    if (key === 'move_up' || key === 'move_down' || key === 'move_left' || key === 'move_right') {
      const dir = key.slice(5);
      const useStick = this.movementMode === 'both' || this.movementMode === 'stick';
      const useDpad = this.movementMode === 'both' || this.movementMode === 'dpad';
      return (
        (useDpad && this.justPressedButtons.has(`dpad_${dir}`)) ||
        (useStick && this.justPressedButtons.has(`stick_${dir}`))
      );
    }
    return this.justPressedButtons.has(key);
  }

  /**
   * Returns continuous movement vector honoring `movementMode` ('both'|'stick'|'dpad').
   * @returns {{ x: number, y: number }}
   */
  getMovementVector() {
    const useStick = this.movementMode === 'both' || this.movementMode === 'stick';
    const useDpad = this.movementMode === 'both' || this.movementMode === 'dpad';
    let x = 0;
    let y = 0;
    if (useDpad) {
      if (this.activeButtons.has('dpad_left')) x -= 1;
      if (this.activeButtons.has('dpad_right')) x += 1;
      if (this.activeButtons.has('dpad_up')) y -= 1;
      if (this.activeButtons.has('dpad_down')) y += 1;
    }
    if (useStick && x === 0 && y === 0) {
      x = this.leftStick.x;
      y = this.leftStick.y;
    }
    return { x, y };
  }

  getLeftStick() {
    return { ...this.leftStick };
  }

  getRightStick() {
    return { ...this.rightStick };
  }

  getConnectedGamepads() {
    return this.connectedPads.map(p => ({ ...p }));
  }

  /**
   * Returns the first canonical button currently pressed (for click-to-rebind UI).
   * @returns {string|null}
   */
  getAnyPressedButton() {
    for (const btn of INDEX_TO_CANONICAL) {
      if (this.activeButtons.has(btn)) return btn;
    }
    for (const axisBtn of [
      'stick_up',
      'stick_down',
      'stick_left',
      'stick_right',
      'rstick_up',
      'rstick_down',
      'rstick_left',
      'rstick_right',
    ]) {
      if (this.activeButtons.has(axisBtn)) return axisBtn;
    }
    return null;
  }

  attachListener(cb) {
    if (typeof cb !== 'function') return null;
    const id = this._nextListenerId++;
    this._listeners.set(id, cb);
    return id;
  }

  removeListener(id) {
    if (id !== null && id !== undefined) {
      this._listeners.delete(id);
    }
  }
}
