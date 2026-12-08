/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

// Controller Joystick Manager
export class ControllerStick {
  /**
   * Creates an instance of ControllerStick.
   * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
   * @param {Object} layout - The layout object for positioning.
   * @param {Object.<string, any>} touches - The touch state object.
   * @param {Object.<string, string>} colours - The color scheme.
   * @param {number} radius - The radius for the stick.
   * @param {GamePad} gamepad - The parent gamepad instance.
   */
  constructor(ctx, layout, touches, colours, radius, gamepad) {
    /** @type {CanvasRenderingContext2D} */
    this.ctx = ctx;
    /** @type {GamePad} */
    this.gamepad = gamepad;
    /** @type {number} */
    this.width = ctx?.canvas?.width || 900;
    /** @type {number} */
    this.height = ctx?.canvas?.height || 200;
    /** @type {Object} */
    this.layout = layout;
    /** @type {Object.<string, any>} */
    this.touches = touches;
    /** @type {number} */
    this.radius = radius;
    /** @type {number} */
    this.x = 0;
    /** @type {number} */
    this.y = 0;
    /** @type {number} */
    this.dx = 0;
    /** @type {number} */
    this.dy = 0;
    this.gamepad.map['x-dir'] = 0;
    this.gamepad.map['y-dir'] = 0;
    this.gamepad.map['x-axis'] = 0;
    this.gamepad.map['y-axis'] = 0;
    /** @type {Object.<string, string>} */
    this.colours = colours;
  }
  /**
   * Initializes the stick position and resets map values.
   */
  init = () => {
    let { layout, height } = this;
    this.x = this.radius * 2.6;
    this.y = height / 2;
    this.dx = this.x;
    this.dy = this.y;
    this.gamepad.map['x-dir'] = 0;
    this.gamepad.map['y-dir'] = 0;
    this.gamepad.map['x-axis'] = 0;
    this.gamepad.map['y-axis'] = 0;
  };
  /**
   * Draws the joystick on the canvas.
   */
  draw = () => {
    let { ctx } = this;
    if (!ctx) return;
    ctx.save();

    // Outer recessed bezel
    ctx.fillStyle = this.colours.joystick.base;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, 2 * Math.PI, false);
    ctx.fill();
    ctx.stroke();
    ctx.closePath();

    // Inner track ring
    ctx.fillStyle = this.colours.joystick.dust;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius * 0.72, 0, 2 * Math.PI, false);
    ctx.fill();
    ctx.closePath();

    // Crosshair guides
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(this.x - this.radius * 0.55, this.y);
    ctx.lineTo(this.x + this.radius * 0.55, this.y);
    ctx.moveTo(this.x, this.y - this.radius * 0.55);
    ctx.lineTo(this.x, this.y + this.radius * 0.55);
    ctx.stroke();
    ctx.closePath();

    // Thumbstick cap
    const knobR = Math.max(14, this.radius * 0.48);
    ctx.fillStyle = this.colours.joystick.ball;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.dx, this.dy, knobR, 0, 2 * Math.PI, false);
    ctx.fill();
    ctx.stroke();
    ctx.closePath();

    ctx.restore();
  };
  /**
   * Manages the event state for the joystick.
   * @param {string} id - The touch identifier.
   * @param {string} [type] - The event type.
   */
  state = (id, type) => {
    let { gamepad } = this;
    let { touches, map, checkInput } = gamepad;

    // Ensure touch exists before processing
    if (!touches[id]) {
      return;
    }

    // Touch coordinates are already in canvas pixel space from gamepad listen()
    // No need for additional scaling here
    let touch = {
      x: touches[id].x,
      y: touches[id].y,
    };
    let dx = parseInt(touch.x - this.x);
    let dy = parseInt(touch.y - this.y);
    let dist = parseInt(Math.sqrt(dx * dx + dy * dy));
    if (type === 'mouseup' || type === 'touchend' || type === 'touchcancel') {
      if (touches[id].id === 'stick') {
        delete touches[id].id;
        this.reset();
      }
      return;
    }

    // Start
    if (dist < this.radius * 1.3) {
      if (!type || type === 'mousedown' || type === 'touchstart') {
        touches[id].id = 'stick';
      }
    }
    // Move (clamp smoothly within maxTravel)
    if (touches[id].id === 'stick') {
      const maxTravel = this.radius * 0.65;
      const rawDist = Math.hypot(dx, dy);
      if (rawDist > maxTravel && rawDist > 0) {
        const scale = maxTravel / rawDist;
        this.dx = this.x + dx * scale;
        this.dy = this.y + dy * scale;
      } else {
        this.dx = this.x + dx;
        this.dy = this.y + dy;
      }
      map['x-axis'] = (this.dx - this.x) / maxTravel;
      map['y-axis'] = (this.dy - this.y) / maxTravel;
      map['x-dir'] = Math.abs(map['x-axis']) > 0.35 ? Math.sign(map['x-axis']) : 0;
      map['y-dir'] = Math.abs(map['y-axis']) > 0.35 ? Math.sign(map['y-axis']) : 0;

      if (dist > this.radius * 3.0) {
        this.reset();
        delete touches[id].id;
      }
      if (typeof checkInput === 'function') {
        this.gamepad.checkInput();
      }
    }
  };
  /**
   * Resets the joystick state.
   */
  reset = () => {
    let { map } = this.gamepad;
    this.dx = this.x;
    this.dy = this.y;
    map['x-dir'] = 0;
    map['y-dir'] = 0;
    map['x-axis'] = 0;
    map['y-axis'] = 0;
  };
}
