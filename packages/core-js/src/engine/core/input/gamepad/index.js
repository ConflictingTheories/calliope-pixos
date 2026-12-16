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

import { Controller } from '@Engine/core/input/gamepad/Controller.js';
export class GamePad {
  /** Game Pad
   * inspired by https://stackoverflow.com/questions/44488996/create-a-scrollable-text-inside-canvas
   *
   * @param {GLEngine} engine
   * @returns
   */
  constructor(engine) {
    if (!GamePad._instance) {
      /** @type {GLEngine} */
      this.engine = engine;
      /** @type {boolean} */
      this.dirty = true;
      /** @type {boolean} */
      this.showTrace = false;
      /** @type {boolean} */
      this.showDebug = false;
      /** @type {number} */
      this.opacity = 0.85;
      /** @type {string} */
      this.font = 'minecraftia';

      // Start & Select Buttons
      /** @type {boolean} */
      this.start = false;
      /** @type {boolean} */
      this.select = false;
      /** @type {Object.<string, any>} */
      this.touches = {};
      /** @type {number} */
      this.lastKey = new Date().getTime();
      /** @type {any[]} */
      this.listeners = [];
      /** @type {Object.<string, any>} */
      this.map = {};
      /** @type {number} */
      this.x = 0;
      /** @type {number} */
      this.y = 0;

      // Bind event listeners to this instance for cleanup
      this.preventDefault = this.preventDefault.bind(this);
      this._onResize = () => this.resize();
      this._resizeBound = false;

      // Button Colours (Sleek retro-modern 2.5HD palette)
      /** @type {Object.<string, string>} */
      this.colours = {
        red: `rgba(239, 68, 68, ${this.opacity})`,
        green: `rgba(34, 197, 94, ${this.opacity})`,
        blue: `rgba(59, 130, 246, ${this.opacity})`,
        purple: `rgba(168, 85, 247, ${this.opacity})`,
        yellow: `rgba(245, 158, 11, ${this.opacity})`,
        cyan: `rgba(56, 189, 248, ${this.opacity})`,
        black: `rgba(15, 23, 42, ${this.opacity})`,
        white: `rgba(248, 250, 252, ${this.opacity})`,
        joystick: {
          base: `rgba(15, 23, 42, 0.78)`,
          dust: `rgba(30, 41, 59, 0.9)`,
          stick: `rgba(56, 189, 248, 0.45)`,
          ball: `rgba(226, 232, 240, 0.95)`,
        },
      };
      GamePad._instance = this;
    } else if (engine) {
      // Singleton reuse: track the live engine so init() reads a valid
      // gamepad 2D context instead of a stale engine's null `gp`.
      GamePad._instance.engine = engine;
    }
    return GamePad._instance;
  }

  /**
   * Initializes the gamepad with layout and controller setup.
   */
  init() {
    const cw = this.engine?.gp?.canvas?.width || 900;
    const ch = this.engine?.gp?.canvas?.height || 200;

    // Font
    this.fontSize = Math.max(12, Math.round(ch * 0.08));

    // Joystick Radius sized to fit cleanly inside the 200px gamepad bar
    this.radius = Math.min(cw / 16, ch * 0.24);

    // Button placement centered vertically
    this.buttonOffset = { x: this.radius * 2.6, y: ch / 2 };

    const btnR = Math.max(18, Math.round(this.radius * 0.56));
    const spread = this.radius * 1.15;

    // Button Layouts (ABXY Diamond)
    let buttonsLayout = [
      {
        x: 0,
        y: spread,
        r: btnR,
        color: this.colours.yellow,
        name: 'y',
      },
      {
        x: -spread,
        y: 0,
        r: btnR,
        color: this.colours.red,
        name: 'b',
      },
      {
        x: spread,
        y: 0,
        r: btnR,
        color: this.colours.blue,
        name: 'x',
      },
      {
        x: 0,
        y: -spread,
        r: btnR,
        color: this.colours.green,
        name: 'a',
      },
    ];
    if (this.start) {
      buttonsLayout.push({
        color: this.colours.black,
        y: -55,
        w: 50,
        h: 15,
        name: 'start',
      });
    }
    if (this.select) {
      buttonsLayout.push({
        y: -55,
        w: 50,
        h: 15,
        color: this.colours.black,
        name: 'select',
      });
    }

    // setup controller
    this.buttonsLayout = buttonsLayout;
    this.controller = new Controller(
      this.engine.gp,
      this.buttonOffset,
      this.touches,
      this.start,
      this.select,
      this.colours,
      this
    );
    this.initOptions();
  }

  /**
   * initialize widget.
   * @param {Object} [options] - Options.
   */
  initOptions(options = {}) {
    this.setOptions(options);
    this.resize();
    this.loadCanvas();
  }

  /**
   * attach external event listener (spliced into).
   * @param {Function} listener - Listener.
   * @returns {*}
   */
  attachListener(listener) {
    return this.listeners.push(listener);
  }

  /**
   * removed an attached external event listener.
   * @param {string} id - ID.
   */
  removeListener(id) {
    this.listeners.splice(id - 1, 1);
  }

  /**
   * Checks the current input state map.
   * @returns {Object.<string, any>} The current input map.
   */
  checkInput() {
    return this.map;
  }

  /**
   * Handles canvas resize events. Updates dimensions and reinitializes controller.
   * This ensures that touch hit detection and controller positioning remain accurate
   * after window or canvas size changes.
   */
  resize() {
    this.width = this.engine?.gp?.canvas?.width || 900;
    this.height = this.engine?.gp?.canvas?.height || 200;

    // Recalculate joystick radius based on new canvas dimensions
    this.radius = Math.min(this.width / 16, this.height * 0.24);

    // Recalculate button offset
    this.buttonOffset = { x: this.radius * 2.6, y: this.height / 2 };

    if (this.controller) {
      this.controller.width = this.width;
      this.controller.height = this.height;
      this.controller.radius = this.radius;
      this.controller.layout.x = this.width - this.buttonOffset.x;
      this.controller.layout.y = this.height / 2;
      if (this.controller.stick) {
        this.controller.stick.width = this.width;
        this.controller.stick.height = this.height;
        this.controller.stick.radius = this.radius;
      }
      if (this.controller.buttons) {
        this.controller.buttons.radius = this.radius;
      }
    }

    // Reinitialize controller with new dimensions
    this.controller.init();
  }

  /**
   * setup canvas.
   */
  loadCanvas() {
    let { controller, width, height } = this;
    if (this.engine?.gp) {
      this.engine.gp.fillStyle = 'rgba(70,70,70,0.5)';
      this.engine.gp.textAlign = 'center';
      this.engine.gp.textBaseline = 'middle';
      this.engine.gp.font = 'minecraftia 14px';
      this.engine.gp.fillText('loading', width / 2, height / 2);
    }
    controller.stick.draw();
    controller.buttons.draw();
    if (!this._resizeBound && typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize);
      this._resizeBound = true;
    }
    if (this._readyTimer) clearTimeout(this._readyTimer);
    this._readyTimer = setTimeout(() => {
      this._readyTimer = null;
      this.ready = true;
    }, 250);
  }

  /**
   * Release window resize listeners, scroll locks, and pending timers.
   */
  dispose() {
    if (this._resizeBound && typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
      this._resizeBound = false;
    }
    if (this._readyTimer) {
      clearTimeout(this._readyTimer);
      this._readyTimer = null;
    }
    this.enableScroll();
    this.touches = {};
    this.map = {};
    this.ready = false;
  }

  /**
   * Apply options.
   * @param {Object} options - Options.
   */
  setOptions(options) {
    Object.keys(this).forEach(key => {
      if (options[key] !== undefined) {
        this[key] = options[key];
        this.dirty = true;
      }
    });
  }

  /**
   * debounce.
   * @returns {boolean}
   */
  debounce() {
    let { controller, buttonsLayout } = this;
    let t = this.lastKey;
    this.lastKey = new Date().getTime() + 100;
    for (const k of Object.keys(this.map)) {
      this.map[k] = 0;
    }
    for (let n = 0; n < buttonsLayout.length; n++) {
      controller.buttons.reset(n);
    }
    return t < this.lastKey;
  }

  /**
   * debounce and check key.
   * @param {string} key - Key.
   * @returns {boolean}
   */
  keyPressed(key) {
    return this.map[key] === 1 && this.debounce();
  }

  /**
   * Event Listener.
   * @param {Event} e - E.
   * @returns {*}
   */
  listen(e) {
    let { touches, controller, buttonsLayout } = this;
    if (e.type) {
      let type = e.type;

      // Normalize event to always have a touches-like array
      // Handle mouse events (click, mousedown, mouseup, mousemove)
      let eventTouches;
      if (e.type.indexOf('mouse') !== -1 || e.type === 'click') {
        // Mouse/click events - wrap in array
        eventTouches = [
          {
            identifier: 'desktop',
            clientX: e.clientX,
            clientY: e.clientY,
            pageX: e.pageX,
            pageY: e.pageY,
            canvasX: e.canvasX,
            canvasY: e.canvasY,
          },
        ];
      } else if (e.touches && e.touches.length > 0) {
        // Touch events with active touches
        eventTouches = Array.from(e.touches).map(t => ({
          identifier: t.identifier,
          clientX: t.clientX,
          clientY: t.clientY,
          pageX: t.pageX,
          pageY: t.pageY,
          canvasX: e.canvasX, // Use pre-computed from WebGLView
          canvasY: e.canvasY,
        }));
      } else if (e.changedTouches && e.changedTouches.length > 0) {
        // Touch end events - use changedTouches
        eventTouches = Array.from(e.changedTouches).map(t => ({
          identifier: t.identifier,
          clientX: t.clientX,
          clientY: t.clientY,
          pageX: t.pageX,
          pageY: t.pageY,
          canvasX: e.canvasX,
          canvasY: e.canvasY,
        }));
      } else if (e.canvasX !== undefined) {
        // Adjusted event from WebGLView with pre-computed coordinates
        eventTouches = [
          {
            identifier: 'desktop',
            clientX: e.clientX,
            clientY: e.clientY,
            pageX: e.pageX,
            pageY: e.pageY,
            canvasX: e.canvasX,
            canvasY: e.canvasY,
          },
        ];
      } else {
        // Fallback - no valid touch data
        return;
      }

      // Get canvas offset using getBoundingClientRect for accuracy
      const canvas = this.engine.gp.canvas;
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;

      // run against attached listeners
      this.listeners.map(l => {
        if (l[type]) {
          return l[type](e);
        }
      });

      const touchCount = Math.min(eventTouches.length, 5);
      for (let n = 0; n < touchCount; n++) {
        const id = eventTouches[n].identifier;

        // Use pre-computed canvas coordinates if available, otherwise calculate
        let x, y;
        if (eventTouches[n].canvasX !== undefined) {
          x = eventTouches[n].canvasX;
          y = eventTouches[n].canvasY;
        } else {
          // Calculate coordinates relative to canvas with proper scaling
          const clientX = eventTouches[n].clientX ?? eventTouches[n].pageX;
          const clientY = eventTouches[n].clientY ?? eventTouches[n].pageY;
          x = (clientX - rect.left) * scaleX;
          y = (clientY - rect.top) * scaleY;
        }

        if (!touches[id]) {
          touches[id] = {
            x: x,
            y: y,
            leftClick: false,
            rightClick: false,
          };
        } else {
          touches[id].x = x;
          touches[id].y = y;
        }
      }

      for (const id in touches) {
        // handle controller
        switch (type) {
          case 'touchstart':
          case 'touchmove':
            this.disableScroll();
            controller.stick.state(id);
            if (new Date().getTime() > this.lastKey + 150) {
              for (let n = 0; n < buttonsLayout.length; n++) {
                controller.buttons.state(id, n);
              }
              this.lastKey = new Date().getTime();
            }
            break;
          case 'touchend':
            for (let n = 0; n < buttonsLayout.length; n++) {
              controller.buttons.reset(n);
            }
            break;
          case 'mousemove':
            if (touches[id].leftClick) {
              // camera move - needs work - not aligned with camera
              // let rotateSpeed = 0.01;
              // let angleChange = [touches[id].y * rotateSpeed, -touches[id].x * rotateSpeed + touches[id].y * rotateSpeed, -touches[id].x * rotateSpeed - touches[id].y * rotateSpeed,];
              // this.engine.renderManager.camera.changeAngle(angleChange);
            }
            this.x = touches[id].x;
            this.y = touches[id].y;
            break;
          case 'mousedown':
            if (e.touches && e.touches[0]?.which) {
              // Gecko (Firefox), WebKit (Safari/Chrome) & Opera
              touches[id].leftClick = e.touches[0].which === 1;
              touches[id].rightClick = e.touches[0].which === 3;
            } else if ('button' in e) {
              // IE, Opera
              touches[id].leftClick = e.button === 1;
              touches[id].rightClick = e.button === 2;
            }
            controller.stick.state(id, type);
            for (let n = 0; n < buttonsLayout.length; n++) {
              controller.buttons.state(id, n, type);
            }
            break;
          case 'mouseup':
            controller.stick.state(id, type);
            for (let n = 0; n < buttonsLayout.length; n++) {
              controller.buttons.state(id, n, type);
            }
            touches[id].leftClick = 0;
            touches[id].rightClick = 0;
            break;
        }
      }

      if (e.type === 'touchend') {
        if (e.changedTouches && e.changedTouches.length > 0) {
          const id = e.changedTouches[0].identifier;
          if (touches[id] && touches[id].id === 'stick') {
            controller.stick.reset();
          }
          for (let n = 0; n < buttonsLayout.length; n++) {
            if (touches[id] && touches[id].id === buttonsLayout[n].name) {
              controller.buttons.reset(n);
            }
          }
          if (touches[id]) {
            delete touches[id];
          }
        }

        if (e.changedTouches && e.touches && e.changedTouches.length > e.touches.length) {
          let length = 0;
          let delta = e.changedTouches.length - e.touches.length;
          for (const id in touches) {
            if (length >= delta) {
              delete touches[id];
            }
            length++;
          }
        }
        if (e.touches && e.touches.length === 0) {
          touches = {};
          for (let n = 0; n < buttonsLayout.length; n++) {
            controller.buttons.reset(n);
          }
          controller.stick.reset();
        }

        // Enable Scroll Again
        this.enableScroll();
      }
    } else {
      let keys = e;
      let dir = 0;
      for (let prop in keys) {
        switch (prop) {
          case '%': //left
            if (keys[prop]) {
              dir += 1;
            }
            break;
          case '&': //up
            if (keys[prop]) {
              dir += 2;
            }
            break;
          case "'": //right
            if (keys[prop]) {
              dir += 4;
            }
            break;
          case '(': //down
            if (keys[prop]) {
              dir += 8;
            }
            break;
          default:
            if (keys[prop]) {
              for (let n = 0; n < buttonsLayout.length; n++) {
                if (buttonsLayout[n].key) {
                  if (buttonsLayout[n].key === prop) {
                    touches[buttonsLayout[n].name] = {
                      id: buttonsLayout[n].name,
                      x: buttonsLayout[n]['hit'].x[0] + buttonsLayout[n].w / 2,
                      y: buttonsLayout[n]['hit'].y[0] + buttonsLayout[n].h / 2,
                    };
                    controller.buttons.state(buttonsLayout[n].name, n, 'mousedown');
                  }
                }
              }
            } else {
              if (!keys[prop]) {
                for (let n = 0; n < buttonsLayout.length; n++) {
                  if (buttonsLayout[n].key) {
                    if (buttonsLayout[n].key === prop) {
                      controller.buttons.reset(n);
                      delete touches[buttonsLayout[n].name];
                    }
                  }
                }
                delete keys[prop];
              }
            }
            break;
        }
        controller.stick.dx = controller.stick.x;
        controller.stick.dy = controller.stick.y;
        switch (dir) {
          case 1: //left
            controller.stick.dx = controller.stick.x - controller.stick.radius / 2;
            break;
          case 2: //up
            controller.stick.dy = controller.stick.y - controller.stick.radius / 2;
            break;
          case 3: //left up
            controller.stick.dx = controller.stick.x - controller.stick.radius / 2;
            controller.stick.dy = controller.stick.y - controller.stick.radius / 2;
            break;
          case 4: //right
            controller.stick.dx = controller.stick.x + controller.stick.radius / 2;
            break;
          case 6: //right up
            controller.stick.dx = controller.stick.x + controller.stick.radius / 2;
            controller.stick.dy = controller.stick.y - controller.stick.radius / 2;
            break;
          case 8: //down
            controller.stick.dy = controller.stick.y + controller.stick.radius / 2;
            break;
          case 9: //left down
            controller.stick.dx = controller.stick.x - controller.stick.radius / 2;
            controller.stick.dy = controller.stick.y + controller.stick.radius / 2;
            break;
          case 12: //right down
            controller.stick.dx = controller.stick.x + controller.stick.radius / 2;
            controller.stick.dy = controller.stick.y + controller.stick.radius / 2;
            break;
          default:
            controller.stick.dx = controller.stick.x;
            controller.stick.dy = controller.stick.y;
            break;
        }
        if (dir !== 0) {
          touches['stick'] = { id: 'stick' };
          controller.stick.state('stick', 'mousemove');
        } else {
          controller.stick.reset();
          delete touches['stick'];
        }
      }
    }

    return this.map;
  }

  /**
   * Draw.
   */
  render() {
    // Don't clear the entire HUD canvas - menus and other HUD elements are already drawn
    // Only redraw the gamepad controls on top of existing HUD content
    // this.engine.gp.clearRect(0, 0, this.engine.gp.canvas.width, this.engine.gp.canvas.height);
    if (this.showDebug) {
      this.debug();
    }
    if (this.showTrace) {
      this.trace();
    }
    this.controller.stick.draw();
    this.controller.buttons.draw();
  }

  /**
   * debug information.
   */
  debug() {
    let { touches } = this;
    this.dy = 30;
    this.engine.gp.fillStyle = 'rgba(70,70,70,0.5)';
    this.engine.gp.textAlign = 'left';
    this.engine.gp.textBaseline = 'middle';
    this.engine.gp.font = 'minecraftia 20px';
    this.engine.gp.fillText('debug', 10, this.dy);
    this.engine.gp.font = 'minecraftia 14px';
    this.dy += 5;
    for (let prop in touches) {
      this.dy += 10;
      let text = prop + ' : ' + JSON.stringify(touches[prop]).slice(1, -1);
      this.engine.gp.fillText(text, 10, this.dy);
    }
  }

  /**
   * map trace output.
   */
  trace() {
    let { map } = this;
    this.dy = 30;
    this.engine.gp.fillStyle = 'rgba(70,70,70,0.5)';
    this.engine.gp.textAlign = 'right';
    this.engine.gp.textBaseline = 'middle';
    this.engine.gp.font = 'minecraftia 20px';
    this.engine.gp.fillText('trace', this.width - 10, this.dy);
    this.engine.gp.font = 'minecraftia 14px';
    this.dy += 5;
    for (let prop in map) {
      this.dy += 10;
      let text = prop + ' : ' + map[prop];
      this.engine.gp.fillText(text, this.width - 10, this.dy);
    }
  }

  /**
   * get position with correct offset.
   * @param {HTMLElement} element - Element.
   * @returns {{ x: number, y: number }}
   */
  getPosition(element) {
    let xPosition = 0;
    let yPosition = 0;

    while (element) {
      xPosition += element.offsetLeft - element.scrollLeft + element.clientLeft;
      yPosition += element.offsetTop - element.scrollTop + element.clientTop;
      element = element.offsetParent;
    }
    return { x: xPosition, y: yPosition };
  }

  /**
   * disable scroll while touching canvas.
   */
  enableScroll() {
    document.body.removeEventListener('touchmove', this.preventDefault);
    if (this.engine.gp && this.engine.gp.canvas) {
      this.engine.gp.canvas.removeEventListener('touchmove', this.preventDefault);
      this.engine.gp.canvas.removeEventListener('touchstart', this.preventDefault);
    }
  }

  /**
   * reenable once done.
   */
  disableScroll() {
    document.body.addEventListener('touchmove', this.preventDefault, { passive: false });
    // Also prevent scrolling on the canvas itself
    if (this.engine.gp && this.engine.gp.canvas) {
      this.engine.gp.canvas.addEventListener('touchmove', this.preventDefault, { passive: false });
      this.engine.gp.canvas.addEventListener('touchstart', this.preventDefault, { passive: false });
    }
  }

  /**
   * stop event.
   * @param {Event} e - E.
   */
  preventDefault(e) {
    e.preventDefault();
    e.stopPropagation();
  }
}
