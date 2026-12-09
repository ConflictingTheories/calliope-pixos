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

import Utils from '../utils/index.js';
import Database from './database/index.js';
import UnitDatabase from './database/UnitDatabase.js';
import Store from './store/index.js';
import StateRegistry from './store/StateRegistry.js';
import PxcPlayer from './cutscene/PxcPlayer.js';
import {
  createPixelFrame,
  clearPixelFrame,
  blitPixelFrameToCanvas,
} from './vfx/PixelVfxBuffer.js';
import { createPixelVfx, createTransition } from './vfx/PixelVfxLibrary.js';
import Hud from './hud/index.js';
import RenderManager from './render/manager.js';
import PhysicsManager from './physics/PhysicsManager.js';
import FixedStepper, { DEFAULT_STEP_HZ } from './physics/FixedStep.js';
import ResourceManager from './resource/manager.js';
import CutsceneManager from './cutscene/manager.js';
import ModeManager from './mode/manager.js'; // Import ModeManager
import InputManager from './input/manager.js'; // Import InputManager
import NetworkManager from './net/manager.js';
import SaveManager from './persistence/SaveManager.js';
import TrophyManager from './trophies/TrophyManager.js';
import AudioSystem from './audio/AudioSystem.js';
import DeclarativeHudManager from './ui/DeclarativeHudManager.js';
import MenuManager from './ui/MenuManager.js';
import CallbackManager from '../scripting/CallbackManager.js';
import LocalizationManager from './i18n/LocalizationManager.js';
import AvatarBundleManager from './character/AvatarBundleManager.js';
import IdentityContext from './identity/context.js';
import WorldMerger from './scene/worldMerger.js';
import { createMachine } from './stateMachine.js';
import {
  attachFlagDebugInfo,
  attachWebglDebugInfo,
  detachDebugOverlays,
  updateDebugInformation,
} from './debug/index.js';

/**
 * @typedef {object} SpritzGame
 * @property {function(GLEngine): Promise<void>} init - Initializes the game.
 * @property {function(GLEngine, number): void} render - Renders the game scene.
 * @property {function(number): void} update - Updates the game state.
 * @property {import('./scene/world.js').default} world - The game world instance.
 * @property {object} shaders - Shader programs for the game.
 * @property {object} effects - Visual effects for the game.
 * @property {boolean} loaded - Indicates if the game resources are loaded.
 * @property {object} [manifest] - Game manifest with network settings.
 */

/**
 * Core Pixos Graphics & Game Engine.
 * Orchestrates the main game loop, rendering, input handling, and resource management.
 */
export default class GLEngine {
  /**
   * Creates an instance of GLEngine.
   * @param {HTMLCanvasElement} canvas - The main WebGL canvas.
   * @param {HTMLCanvasElement} hudCanvas - The 2D canvas for HUD elements.
   * @param {HTMLCanvasElement} mipmap - The canvas for mipmap generation (or similar utility).
   * @param {HTMLCanvasElement} gamepadCanvas - The 2D canvas for mobile gamepad controls.
   * @param {HTMLInputElement} fileUpload - The file input element for resource loading.
   * @param {number} width - The desired width of the game viewport.
   * @param {number} height - The desired height of the game viewport.
   */
  constructor(canvas, hudCanvas, mipmap, gamepadCanvas, fileUpload, width, height) {
    /** @type {HTMLCanvasElement} */
    this.canvas = canvas;
    /** @type {HTMLCanvasElement} */
    this.hudCanvas = hudCanvas;
    /** @type {HTMLCanvasElement} */
    this.gamepadCanvas = gamepadCanvas;
    /** @type {HTMLCanvasElement} */
    this.mipmap = mipmap;

    /** @type {HTMLInputElement} */
    this.fileUpload = fileUpload;

    /** @type {number} */
    this.width = width;
    /** @type {number} */
    this.height = height;

    /** @type {object} */
    this.utils = Utils;

    /** @type {NetworkManager} */
    this.networkManager = new NetworkManager(this);
    // ResourceManager and RenderManager depend on a valid WebGL context
    // and are initialized in `init()` after `this.gl` is created.
    /** @type {ResourceManager|null} */
    this.resourceManager = null;

    /** @type {RenderManager|null} */
    this.renderManager = null;

    /** @type {Hud} */
    this.hud = new Hud(this);

    /** @type {InputManager} */
    this.inputManager = new InputManager(this); // Initialize InputManager

    /** @type {SpeechSynthesisUtterance|null} */
    this.voice =
      typeof SpeechSynthesisUtterance !== 'undefined' ? new SpeechSynthesisUtterance() : null;

    /** @type {Database} */
    this.database = new Database();

    /** @type {UnitDatabase} */
    this.unitDatabase = new UnitDatabase();

    /** @type {Store} */
    this.store = new Store();

    /** @type {StateRegistry} Universal state database (flags, object IDs, items, save links) */
    this.stateRegistry = new StateRegistry(this);

    /** @type {CutsceneManager} */
    this.cutsceneManager = new CutsceneManager(this);

    /** @type {ModeManager} */
    this.modeManager = new ModeManager(this); // Initialize ModeManager

    /** @type {CallbackManager} Unified engine event bus shared with scripting & networking */
    this._callbackManager = new CallbackManager(this);
    this.eventSystem = this._callbackManager;

    /** @type {number} Monotonic deterministic picking ID counter */
    this._nextObjId = 1;
    /** @type {number} Zone IDs are packed into the 8-bit red channel of the tile picker */
    this._nextZoneObjId = 1;
    this._zoneObjIdWrapped = false;
    /** @type {number} Time dilation scale for hit-stop / slow-mo */
    this.timeScale = 1.0;
    this._hitStopRemaining = 0;
    this._timeScaleTimer = 0;

    /** @type {PhysicsManager} */
    this.physicsManager = new PhysicsManager(this);

    /** @type {FixedStepper} Deterministic fixed-timestep simulation clock */
    this.fixedStepper = new FixedStepper({ stepHz: DEFAULT_STEP_HZ, maxSteps: 5 });
    /** @type {number} Render interpolation factor in [0, 1) */
    this.fixedStepAlpha = 0;
    /** @type {number} Total deterministic fixed steps executed */
    this.simTick = 0;
    /** @type {number} Deterministic accumulated simulation time in ms */
    this.simTime = 0;

    /** @type {SaveManager} */
    this.saveManager = new SaveManager(this);

    /** @type {TrophyManager} */
    this.trophyManager = new TrophyManager(this);

    /** @type {AudioSystem} */
    this.audioSystem = new AudioSystem(this);

    /** @type {DeclarativeHudManager} Scriptable data-driven HUD layer (`pixos.ui`) */
    this.uiManager = new DeclarativeHudManager(this);

    /** @type {MenuManager} Data-driven overlay menu manager (`MenuManager.show(id)`) */
    this.menuManager = new MenuManager(this);

    /** @type {LocalizationManager} Standard `locales/<lang>.json` string tables */
    this.localization = new LocalizationManager(this);

    /** @type {AvatarBundleManager} Portable `.pxa` Universal Avatar (BYOC) manager */
    this.avatarBundleManager = new AvatarBundleManager(this);

    /** @type {Array<{ fx: object, kind: string, type: string }>} Active native pixel-art VFX & transitions */
    this._activePixelEffects = [];
    this._pixelVfxFrame = null;

    /** @type {IdentityContext} - creator/consumer duality */
    this.identityContext = new IdentityContext(null);
    /** @type {PermissionEvaluator} - package access control */
    this.permissionEvaluator = this.identityContext.permissions;
    /** @type {WorldMerger|null} - lazy, built once spritz.world exists */
    this._worldMerger = null;

    // Debug flags
    /** @type {boolean} */
    this.debug = false; // General debug mode (enables console logs)
    /** @type {boolean} */
    this.debugHeightOverlay = false; // Height debug overlay (shows z values on screen)
    /** @type {boolean} */
    this.debugHitboxes = false; // 2.5D physics hitbox & trigger volume debug overlay

    /** @type {WebGL2RenderingContext|null} */
    this.gl = null;
    /** @type {CanvasRenderingContext2D|null} */
    this.ctx = null;
    /** @type {CanvasRenderingContext2D|null} */
    this.gp = null;
    /** @type {number} */
    this.frameCount = 0;
    /** @type {SpritzGame|null} */
    this.spritz = null;
    /** @type {boolean} */
    this.fullscreen = false;
    /** @type {number} */
    this.time = 0;
    /** @type {object} */
    this.timer = {};
    /** @type {number|null} */
    this.requestId = null; // For requestAnimationFrame

    // Explicit engine lifecycle state machine.
    // constructed -> initializing -> running -> stopped -> destroyed
    /** @type {ReturnType<typeof createMachine>} */
    this.lifecycle = createMachine({
      initial: 'constructed',
      states: {
        constructed: {
          on: { INIT_START: { target: 'initializing' } },
        },
        initializing: {
          on: {
            INIT_OK: { target: 'running' },
            INIT_FAIL: { target: 'destroyed' },
          },
        },
        running: {
          on: {
            STOP: { target: 'stopped' },
            DESTROY: { target: 'destroyed' },
          },
        },
        stopped: {
          on: {
            INIT_START: { target: 'initializing' },
            DESTROY: { target: 'destroyed' },
          },
        },
        destroyed: {},
      },
    });

    // Bind methods to the instance
    this.screenSize = this.screenSize.bind(this);
    this.render = this.render.bind(this);
    this.init = this.init.bind(this);
    this.close = this.close.bind(this);
  }

  /**
   * Lazy WorldMerger — built on first access once spritz.world exists.
   * @returns {WorldMerger|null}
   */
  get worldMerger() {
    if (!this._worldMerger && this.spritz && this.spritz.world) {
      this._worldMerger = new WorldMerger(this.spritz.world, this.permissionEvaluator);
    }
    return this._worldMerger;
  }

  /**
   * Loads a portable `.pxa` Universal Avatar (BYOC), projects it against the
   * active spritz manifest policy, and applies its appearance, stats, inventory,
   * and per-world flags to the active world & store.
   * @param {Uint8Array|ArrayBuffer} bytes
   * @param {{ universeId?: string, worldId?: string }} [context]
   */
  async loadByocAvatar(bytes, context = {}) {
    const loaded = await this.avatarBundleManager.loadFromBytes(bytes);
    const manifest = this.spritz?.manifest || { byoc: { enabled: true, policy: 'base-only' } };
    const projection = this.avatarBundleManager.projectForGame(manifest, context);
    if (projection?.compatible && projection.character) {
      const projChar = projection.character;
      if (projChar.flags && typeof projChar.flags === 'object' && this.store?.set) {
        for (const [k, v] of Object.entries(projChar.flags)) {
          this.store.set(k, v);
        }
      }
      const world = this.spritz?.world;
      if (world?.characters?.createCharacter) {
        const sheet = world.characters.createCharacter({
          id: projChar.id,
          name: projChar.name,
          level: projChar.level,
          exp: projChar.exp,
          stats: projChar.stats,
          equipment: projChar.equipment,
          inventory: projChar.inventory,
          skills: projChar.skills,
          appearance: projChar.appearance,
        });
        const avatarSprite = world.avatarManager?.avatar || world.currentZone?.avatar;
        if (avatarSprite && typeof world.characters.bindSprite === 'function') {
          world.characters.bindSprite(sheet.id, avatarSprite);
        }
      }
      this._callbackManager?.emit?.('byoc:loaded', {
        avatarId: loaded.avatarDoc.id,
        name: loaded.avatarDoc.name,
        mode: projection.mode,
        policy: projection.policy,
      });
    }
    return { loaded, projection };
  }

  /**
   * Play a `.vfx.json` timeline or `.pxc` cutaway directly on the engine.
   * @param {string|object} vfxPathOrDef
   */
  async playVfx(vfxPathOrDef) {
    const player = new PxcPlayer(this);
    if (typeof vfxPathOrDef === 'string') {
      await player.playCutsceneFile(vfxPathOrDef);
    } else if (vfxPathOrDef && typeof vfxPathOrDef === 'object') {
      await player.playVfxTimeline(vfxPathOrDef);
    }
  }

  /**
   * Spawns a native dual-buffer pixel-art VFX onto the engine overlay.
   * @param {string} kind
   * @param {object} [options]
   */
  playPixelVfx(kind, options = {}) {
    const fx = createPixelVfx(kind, options);
    this._activePixelEffects.push({ fx, kind, type: 'vfx' });
    this._callbackManager?.emit?.('vfx:pixel', { kind, options });
    return fx;
  }

  /**
   * Plays a native pixel-art screen transition (`bayer_fade`, `iris_wipe`, `battle_shatter`, etc.).
   * @param {string} kind
   * @param {object} [options]
   */
  async playPixelTransition(kind = 'bayer_fade', options = {}) {
    const durationSec = (Number(options.duration ?? 600) || 600) / 1000;
    const tr = createTransition(kind, { ...options, duration: durationSec });
    this._activePixelEffects.push({ fx: tr, kind, type: 'transition' });
    this._callbackManager?.emit?.('transition:pixel', { kind, options });
    return new Promise(resolve => setTimeout(resolve, Math.max(0, Math.round(durationSec * 1000))));
  }

  /**
   * Initializes the game engine and the Spritz game instance.
   * @param {SpritzGame} spritz - The Spritz game object to initialize.
   * @returns {Promise<void>} A promise that resolves when initialization is complete.
   * @throws {Error} If WebGL, HUD canvas, or Gamepad canvas cannot be initialized.
   */
  async init(spritz) {
    if (!this.lifecycle.matches('constructed') && !this.lifecycle.matches('stopped')) {
      throw new Error(`GLEngine: cannot init from lifecycle state "${this.lifecycle.state}"`);
    }

    this.lifecycle.send({ type: 'INIT_START' });

    try {
      /** @type {CanvasRenderingContext2D|null} */
      const ctx = this.hudCanvas.getContext('2d');
      /** @type {WebGL2RenderingContext|null} */
      const gl = this.canvas.getContext('webgl2', {
        antialias: true,
        depth: true,
        preserveDrawingBuffer: false,
      });
      /** @type {CanvasRenderingContext2D|null} */
      const gp = this.gamepadCanvas ? this.gamepadCanvas.getContext('2d') : null;

      if (!gl) {
        throw new Error('WebGL: unable to initialize');
      }
      if (!ctx) {
        throw new Error('Canvas: unable to initialize HUD');
      }
      if (this.gamepadCanvas && !gp) {
        throw new Error('Gamepad: unable to initialize Mobile Canvas');
      }

      // Make HUD same size as canvas
      ctx.canvas.width = gl.canvas.clientWidth;
      ctx.canvas.height = gl.canvas.clientHeight;

      /** @type {WebGL2RenderingContext} */
      this.gl = gl;
      if (typeof window !== 'undefined') {
        window.__pixosEngine = this;
      }
      /** @type {CanvasRenderingContext2D} */
      this.ctx = ctx;
      /** @type {CanvasRenderingContext2D} */
      this.gp = gp;
      this.frameCount = 0;

      this.spritz = spritz;
      this.fullscreen = false;

      // Register trophy definitions from the game manifest (no-op if none).
      if (spritz.manifest) {
        this.trophyManager.loadFromManifest(spritz.manifest);
      }

      // Initial time (monotonic clock, P1-09)
      this.time = performance.now();
      this.fixedStepper.reset();
      this.fixedStepAlpha = 0;
      this.simTick = 0;
      this.simTime = 0;

      // Init Input Manager
      this.inputManager.init();

      // Initialize AudioSystem (needs user gesture for AudioContext)
      this.audioSystem.init().catch(() => {
        // AudioContext may be suspended until user interaction; that's OK.
      });

      // Initialize HUD
      this.hud.init();

      // Initialize render manager and resource manager now that `this.gl` exists
      if (!this.resourceManager) {
        this.resourceManager = new ResourceManager(this);
      }

      if (!this.renderManager) {
        this.renderManager = new RenderManager(this);
      }

      this.renderManager.init();

      // Input devices (gamepad, keyboard, mouse, touch) are accessed via `this.inputManager`.

      // Initialize network if enabled
      if (spritz.manifest?.network?.enabled) {
        await this.networkManager.connect(spritz.manifest.network.url);
        if (spritz.manifest.network.authority) {
          this.networkManager.setAuthority(spritz.manifest.network.authority);
        }
      }

      // Initialize Spritz game
      await spritz.init(this);

      // Create and configure debug overlays. These overlays display
      // performance information such as FPS and draw counts (toggled by F3)
      // and flag information (toggled by F4). They are appended to the document body
      // once the engine has been initialized and the DOM is available. The overlays
      // remain hidden until toggled.
      attachWebglDebugInfo(this);
      attachFlagDebugInfo(this);

      this.lifecycle.send({ type: 'INIT_OK' });
    } catch (err) {
      this.lifecycle.send({ type: 'INIT_FAIL' });
      throw err;
    }
  }

  /**
   * The main render loop for the game engine.
   * Called continuously via `requestAnimationFrame` to update and draw the game.
   * Handles debug counters, clears canvases, updates game state, renders the scene, and manages transitions.
   */
  render() {
    // Only render when the engine is in the running state.
    if (!this.lifecycle.matches('running')) return;

    this.frameCount++;
    // Reset debug counters at the start of each frame so that metrics
    // reflect only the current frame's draw calls.
    if (this.renderManager && this.renderManager.resetDebugCounters) {
      this.renderManager.resetDebugCounters();
    }
    // Reset per-frame render stats (P4-05).
    if (this.renderManager && this.renderManager.resetFrameStats) {
      this.renderManager.resetFrameStats();
    }

    // Clear canvases
    this.hud.clearHud();
    // Draw active mode label (if any)
    if (this.hud.drawModeLabel) this.hud.drawModeLabel();
    // Single clear per frame (P1-09): the old second clearScreen() below
    // cleared the still-bound 1x1 picker FBO, not the screen.
    this.renderManager.clearScreen();

    // performance.now() — monotonic and cheaper than new Date() (P1-09).
    const timestamp = performance.now();

    // Calculate deltaTime
    this.timer.deltaTime = timestamp - this.time;
    this.time = timestamp;

    // Update Input Manager
    this.inputManager.update();

    // Object picking pass — only when the mode has a picker AND the player
    // issued a select action this frame. getSelectedObject() only consumes
    // the pixel on select, so an unconditional picking render was a wasted
    // full scene draw every frame (P1-09).
    if (this.modeManager.hasPicker() && this.inputManager.isActionPressed('select')) {
      try {
        // Enable picker shader - Optimized with 1x1 pixel framebuffer
        this.renderManager.activatePickerShaderProgram();
        this.spritz.render(this, timestamp); // Render scene for picking pass
        // Read pixel data using optimized path
        this.getSelectedObject('sprite|object|tile');
      } finally {
        // The picker leaves its 1x1 FBO and viewport bound. Restore the normal
        // render target immediately so the skybox is not drawn into the picker.
        this.renderManager.activateShaderProgram();
      }
    }

    // Advance deterministic fixed-timestep simulation (respecting hit-stop & timeScale)
    const rawDelta = Math.min(this.timer.deltaTime / 1000, 0.1);
    const { isHitStopped } = this.stepSimulation(rawDelta, timestamp);

    // Update and render based on the active game mode (frozen during hit-stop)
    if (!isHitStopped && !this.inputManager.handleInput(timestamp)) {
      // If mode doesn't handle input, do default update
      this.spritz.update(timestamp);
    }

    // Sync input mode with game mode
    const currentMode = this.modeManager.getMode();
    if (currentMode && this.inputManager.getMode() !== currentMode) {
      this.inputManager.setMode(currentMode);
    }

    // Update camera rig & camera effects every frame (even during hit-stop!)
    if (this.renderManager) {
      this.renderManager.cameraEffects?.update(rawDelta);
      this.renderManager.camera?.updateRig?.(rawDelta);
    }

    // Core render loop (actually render scene to screen)
    const gl = this.renderManager.engine.gl;

    // Begin Post-Processing Pass
    this.renderManager.beginScene();

    // Draw skybox first, with depth writes disabled
    gl.depthMask(false);
    this.renderManager.renderSkybox();
    gl.depthMask(true);
    // Now draw world tiles/objects, then sprites
    this.renderManager.activateShaderProgram();

    if (!isHitStopped) {
      this.modeManager.update(timestamp); // Update active mode
      if (this.renderManager && this.renderManager.updateParticles) {
        this.renderManager.updateParticles(timestamp);
      }
    }

    this.spritz.render(this); // Render scene (might be overridden by mode)

    // Render particles inside sceneFBO so Bloom & post-FX apply to skill VFX
    if (this.renderManager && this.renderManager.renderParticles) {
      this.renderManager.renderParticles();
    }

    // End Post-Processing Pass (renders to screen with effects)
    this.renderManager.endScene(timestamp);

    this.cutsceneManager.update(); // Update cutscene (if applicable)
    this.renderManager.updateTransition(); // Update transitions
    this.inputManager?.gamepad?.render?.(); // Render legacy canvas gamepad if attached

    // Draw height debug overlay if enabled (shows tile/sprite/object z values on screen)
    if (this.debugHeightOverlay && this.hud.drawHeightDebugOverlay) {
      this.hud.drawHeightDebugOverlay();
    }
    if (this.debugHitboxes && this.hud.drawHitboxDebugOverlay) {
      this.hud.drawHitboxDebugOverlay();
    }

    // Render inventory UI if visible
    if (this.hud.renderInventory) {
      this.hud.renderInventory();
    }

    // Re-render all active HUD elements (dialogues, menus, buttons, etc.)
    // This ensures they remain visible even after HUD canvas is cleared at start of frame
    if (this.hud.renderActiveElements) {
      this.hud.renderActiveElements();
    }

    // Render active native dual-buffer pixel-art VFX & transitions onto HUD canvas
    if (this._activePixelEffects.length > 0 && this.ctx && this.hudCanvas) {
      if (!this._pixelVfxFrame) {
        this._pixelVfxFrame = createPixelFrame(320, 180);
      }
      clearPixelFrame(this._pixelVfxFrame);
      for (const entry of this._activePixelEffects) {
        entry.fx.update(rawDelta);
        entry.fx.draw(this._pixelVfxFrame, 'back');
        entry.fx.draw(this._pixelVfxFrame, 'front');
      }
      this._activePixelEffects = this._activePixelEffects.filter(e => !e.fx.done());
      blitPixelFrameToCanvas(
        this._pixelVfxFrame,
        this.ctx,
        0,
        0,
        this.hudCanvas.width,
        this.hudCanvas.height
      );
    }

    // Draw active CameraEffects screen fade / flash overlays onto the 2D HUD canvas
    const ce = this.renderManager?.cameraEffects;
    if (ce && this.ctx && this.hudCanvas) {
      const fadeColor = typeof ce.getFadeColor === 'function' ? ce.getFadeColor() : null;
      if (fadeColor && fadeColor[3] > 0.001) {
        this.ctx.save();
        this.ctx.fillStyle = `rgba(${Math.round((fadeColor[0] ?? 0) * 255)}, ${Math.round((fadeColor[1] ?? 0) * 255)}, ${Math.round((fadeColor[2] ?? 0) * 255)}, ${Math.max(0, Math.min(1, fadeColor[3]))})`;
        this.ctx.fillRect(0, 0, this.hudCanvas.width, this.hudCanvas.height);
        this.ctx.restore();
      }
      const flashColor = typeof ce.getFlashColor === 'function' ? ce.getFlashColor() : null;
      if (flashColor && flashColor[3] > 0.001) {
        this.ctx.save();
        this.ctx.fillStyle = `rgba(${Math.round((flashColor[0] ?? 1) * 255)}, ${Math.round((flashColor[1] ?? 1) * 255)}, ${Math.round((flashColor[2] ?? 1) * 255)}, ${Math.max(0, Math.min(1, flashColor[3]))})`;
        this.ctx.fillRect(0, 0, this.hudCanvas.width, this.hudCanvas.height);
        this.ctx.restore();
      }
    }

    // Update debug overlay if enabled
    updateDebugInformation(this);

    this.requestId = requestAnimationFrame(this.render);
  }

  /**
   * Returns a deterministic monotonic object ID for WebGL picking (1..16777214).
   * @returns {number}
   */
  nextObjectId() {
    // Legacy alias: all entity IDs now flow through the tagged allocator so
    // there is exactly one deterministic source of truth.
    return this.allocateObjId('object');
  }

  /**
   * Allocates a deterministic monotonic 24-bit picker ID with 2-bit type tagging
   * in bits 22..23 (0=tile, 1=sprite, 2=object, 3=zone) and a 22-bit counter (1..4194303).
   * Zone IDs use {@link allocateZoneObjId} instead: the tile picker reserves its
   * red channel (8 bits) for the zone id, so zone IDs must stay below 256.
   * @param {'tile'|'sprite'|'object'} [kind='sprite']
   * @returns {number}
   */
  allocateObjId(kind = 'sprite') {
    const tags = { tile: 0, sprite: 1, object: 2 };
    const tag = (tags[kind] ?? 1) & 0x3;
    const seq = this._nextObjId & 0x3fffff;
    this._nextObjId = (this._nextObjId % 0x3ffffe) + 1;
    return (tag << 22) | seq;
  }

  /**
   * Allocates a 6-bit zone id (1..63) for the tile-picking pass. The picker packs
   * [col, row, zoneId] into RGB so bits 22..23 remain 00 ('tile') across 256x256 maps.
   * @returns {number}
   */
  allocateZoneObjId() {
    const id = this._nextZoneObjId;
    if (id >= 63) {
      this._nextZoneObjId = 1;
      if (!this._zoneObjIdWrapped) {
        this._zoneObjIdWrapped = true;
        console.warn('[Picker] 63 zones reached; tile-picking zone IDs will wrap');
      }
    } else {
      this._nextZoneObjId = id + 1;
    }
    return id;
  }

  /**
   * Decodes the 2-bit type tag embedded by {@link allocateObjId}.
   * @param {number} id
   * @returns {'tile'|'sprite'|'object'|'zone'}
   */
  decodeObjId(id) {
    return ['tile', 'sprite', 'object', 'zone'][(id >>> 22) & 0x3];
  }

  /**
   * Advances deterministic fixed-timestep physics and simulation hooks for a frame.
   * Exposed separately from `render()` so headless tests and lockstep replays can drive
   * the exact same stepping loop across 60Hz, 120Hz, and ARM handheld frame rates.
   * @param {number} rawDeltaSec - Real frame delta in seconds (clamped to <= 0.1s)
   * @param {number} [timestamp=0] - Frame timestamp in ms
   * @returns {{ steps: number, alpha: number, tick: number, isHitStopped: boolean }}
   */
  stepSimulation(rawDeltaSec, timestamp = 0) {
    const clampedRaw = Math.max(0, Math.min(Number(rawDeltaSec) || 0, 0.1));
    const rawMs = clampedRaw * 1000;

    if (this._hitStopRemaining > 0) {
      this._hitStopRemaining -= rawMs;
      if (this._hitStopRemaining <= 0) {
        this._hitStopRemaining = 0;
      }
    }
    if (this._timeScaleTimer > 0) {
      this._timeScaleTimer -= rawMs;
      if (this._timeScaleTimer <= 0) {
        this._timeScaleTimer = 0;
        this.timeScale = 1.0;
      }
    }

    const isHitStopped = this._hitStopRemaining > 0;
    const effectiveScale = isHitStopped ? 0.0 : this.timeScale;
    const scaledDelta = clampedRaw * effectiveScale;

    let steps = 0;
    if (!isHitStopped && scaledDelta > 0) {
      const result = this.fixedStepper.update(scaledDelta, fixedDt => {
        this.simTime += fixedDt * 1000;
        this.physicsManager.update(fixedDt);
        this.spritz?.fixedUpdate?.(fixedDt, this.fixedStepper.tick, timestamp);
        this.modeManager?.fixedUpdate?.(fixedDt, this.fixedStepper.tick, timestamp);
      });
      steps = result.steps;
      this.fixedStepAlpha = result.alpha;
      this.simTick = result.tick;
    }

    this.timer.fixedDt = this.fixedStepper.stepDt;
    this.timer.alpha = this.fixedStepAlpha;
    this.timer.simTick = this.simTick;
    this.timer.simTime = this.simTime;

    return { steps, alpha: this.fixedStepAlpha, tick: this.simTick, isHitStopped };
  }

  /**
   * Freezes gameplay/animations for `ms` milliseconds while keeping camera shake active.
   * @param {number} ms
   */
  hitStop(ms) {
    this._hitStopRemaining = Math.max(this._hitStopRemaining, Number(ms) || 0);
  }

  /**
   * Sets time scale (e.g. 0.25 for dramatic slow-mo) for `durationMs` milliseconds.
   * @param {number} scale
   * @param {number} [durationMs=0]
   */
  setTimeScale(scale, durationMs = 0) {
    const parsed = Number(scale);
    this.timeScale = Math.max(0, Number.isFinite(parsed) ? parsed : 1.0);
    this._timeScaleTimer = Number(durationMs) || 0;
  }

  /**
   * Stops the main render loop and releases input/audio/particle listeners cleanly.
   */
  close() {
    if (this.requestId) {
      cancelAnimationFrame(this.requestId);
      this.requestId = null;
    }
    this.fixedStepper?.reset?.();
    this.fixedStepAlpha = 0;
    this.simTick = 0;
    this.simTime = 0;
    this.inputManager?.keyboard?.dispose?.();
    this.inputManager?.mouse?.dispose?.();
    this.inputManager?.touch?.dispose?.();
    this.inputManager?.clearHooks?.();
    this.audioSystem?.dispose?.();
    this.uiManager?.clear?.();
    this.menuManager?.hide?.();
    this.saveManager?.dispose?.();
    this.networkManager?.disconnect?.();
    this.spritz?.world?.currentZone?.dispose?.();
    this.resourceManager?.resetGlCaches?.();
    this.renderManager?.dispose?.();
    detachDebugOverlays(this);
    if (Array.isArray(this._scriptIntervals)) {
      for (const timerId of this._scriptIntervals) {
        clearInterval(timerId);
      }
      this._scriptIntervals = [];
    }
    if (typeof window !== 'undefined' && window.__pixosEngine === this) {
      window.__pixosEngine = null;
    }
    this.lifecycle.send({ type: 'STOP' });
  }

  /**
   * Detects and returns the selected object on screen based on mouse/touch input.
   * Uses a color-picking technique where objects are rendered with unique IDs to an off-screen buffer,
   * and the pixel under the cursor is read to identify the object.
   * @param {'sprite'|'object'|'tile'|string} [type='sprite|object|tile'] - The type(s) of objects to consider for selection, pipe-separated.
   * @param {boolean} [useFrustum=false] - Whether to use a 1x1 pixel frustum for picking (performance optimization).
   * @returns {number|null} The ID of the selected object, or null if no object is selected or freecam is active.
   */
  getSelectedObject(type = 'sprite|object|tile') {
    // When FreeCam is active, suppress picking to avoid interfering with camera controls
    if (this._freecamActive) return null;
    if (
      this.spritz.world?.spriteList?.length <= 0 &&
      this.spritz.world?.objectList?.length <= 0 &&
      this.spritz.world?.zoneList?.length <= 0
    ) {
      return null; // No pickable objects in the scene
    }

    const gl = this.gl;
    const data = new Uint8Array(4);

    // Always read from 0,0 since we render to a 1x1 FBO using frustum picking
    const pixelX = 0;
    const pixelY = 0;

    gl.readPixels(
      pixelX, // x
      pixelY, // y
      1, // width
      1, // height
      gl.RGBA, // format
      gl.UNSIGNED_BYTE, // type
      data
    ); // typed array to hold result

    let id = data[0] + (data[1] << 8) + (data[2] << 16);

    // Only process selection if a left click occurred this frame
    if (!this.inputManager.isActionPressed('select')) {
      return id;
    }

    if (id === 0) {
      for (const s of this.spritz.world.spriteList || []) s.isSelected = false;
      for (const o of this.spritz.world.objectList || []) o.isSelected = false;
      return 0;
    }

    const decodedKind = this.decodeObjId(id);

    // Select type(s) based on request, routed strictly by the decoded 2-bit tag
    type.split('|').forEach(t => {
      switch (t) {
        case 'sprite':
          this.spritz.world.spriteList = this.spritz.world.spriteList.map(sprite => {
            if (decodedKind === 'sprite' && sprite.objId === id) {
              const handled = this.modeManager.handleSelect(sprite.zone, sprite, null, 'sprite');
              sprite.isSelected = !handled;
              if (this.spritz.world.spriteDict[sprite.id]) {
                this.spritz.world.spriteDict[sprite.id].isSelected = !handled;
                // onSelect trigger: called when sprite/object is selected and mode did not consume it
                if (
                  !handled &&
                  typeof this.spritz.world.spriteDict[sprite.id].onSelect === 'function'
                ) {
                  this.spritz.world.spriteDict[sprite.id].onSelect(sprite.zone, sprite);
                }
              }
            } else {
              sprite.isSelected = false; // Deselect others
            }
            return sprite;
          });
          break;
        case 'object':
          this.spritz.world.objectList = this.spritz.world.objectList.map(obj => {
            if (decodedKind === 'object' && obj.objId === id) {
              const handled = this.modeManager.handleSelect(obj.zone, obj, null, 'object');
              obj.isSelected = !handled;
              if (this.spritz.world.objectDict[obj.id]) {
                this.spritz.world.objectDict[obj.id].isSelected = !handled;
                if (
                  !handled &&
                  typeof this.spritz.world.objectDict[obj.id].onSelect === 'function'
                ) {
                  this.spritz.world.objectDict[obj.id].onSelect(obj.zone, obj);
                }
              }
            } else {
              obj.isSelected = false; // Deselect others
            }
            return obj;
          });
          break;
        case 'tile': {
          if (decodedKind !== 'tile') break;
          // Clicking terrain clears active sprite/object highlight flash
          for (const s of this.spritz.world.spriteList || []) s.isSelected = false;
          for (const o of this.spritz.world.objectList || []) o.isSelected = false;
          // Read col, row, and 6-bit zone id from pixel [R=col, G=row, B=zoneId&0x3f]
          const cell = data[0];
          const row = data[1];
          const zoneObjId = data[2] & 0x3f;

          // Search zones and find selected tile
          this.spritz.world.zoneList.forEach(zone => {
            if (zone.objId === zoneObjId) {
              // Allow mode to handle selection first
              if (!this.modeManager.handleSelect(zone, row, cell, 'tile')) {
                if (typeof zone.onSelect === 'function') {
                  zone.onSelect(row, cell);
                }
              }
            }
          });
          break;
        }
      }
    });

    return id;
  }

  /**
   * Converts text to speech using the Web Speech API.
   * @param {string} text - The text to speak.
   * @param {SpeechSynthesisVoice|null} [voice=null] - The voice to use. Defaults to the first available voice.
   * @param {string} [lang='en'] - The language of the speech.
   * @param {number|null} [rate=null] - The speed of the speech (0.1 to 10).
   * @param {number|null} [volume=null] - The volume of the speech (0 to 1).
   * @param {number|null} [pitch=null] - The pitch of the speech (0 to 2).
   */
  speechSynthesis(text, voice = null, lang = 'en', rate = null, volume = null, pitch = null) {
    /** @type {SpeechSynthesisUtterance} */
    let speech = this.voice;
    /** @type {SpeechSynthesisVoice[]} */
    let voices = window.speechSynthesis.getVoices() ?? [];
    // Set voice
    speech.voice = voice || voices[0];
    if (rate) speech.rate = rate;
    if (volume) speech.volume = volume;
    if (pitch) speech.pitch = pitch;
    speech.text = text;
    speech.lang = lang;
    // Speak
    window.speechSynthesis.speak(speech);
  }

  /**
   * Returns the current client width and height of the main canvas.
   * @returns {{width: number, height: number}} An object containing the width and height.
   */
  screenSize() {
    return {
      width: this.canvas.clientWidth,
      height: this.canvas.clientHeight,
    };
  }

  /**
   * Handles canvas resize events. Updates internal dimensions and notifies
   * relevant subsystems (HUD, RenderManager, Gamepad) of the size change.
   * This should be called when the canvas container is resized.
   */
  handleResize() {
    if (!this.gl || !this.ctx) return;

    const displayWidth = this.canvas?.clientWidth || 0;
    const displayHeight = this.canvas?.clientHeight || 0;
    if (displayWidth <= 0 || displayHeight <= 0) return;

    // Check if the canvas needs resizing
    if (this.canvas.width !== displayWidth || this.canvas.height !== displayHeight) {
      // Update canvas internal dimensions to match display size
      this.canvas.width = displayWidth;
      this.canvas.height = displayHeight;

      // Update HUD canvas
      if (this.hudCanvas) {
        this.hudCanvas.width = displayWidth;
        this.hudCanvas.height = displayHeight;
      }

      // Update engine width/height
      this.width = displayWidth;
      this.height = displayHeight;

      // Update WebGL viewport
      this.gl.viewport(0, 0, displayWidth, displayHeight);

      // Update render manager if available
      if (this.renderManager && this.renderManager.handleResize) {
        this.renderManager.handleResize(displayWidth, displayHeight);
      }

      // Update gamepad/input manager if available
      if (this.inputManager && this.inputManager.gamepad) {
        this.inputManager.gamepad.resize();
      }

      // Update HUD
      if (this.hud && this.hud.handleResize) {
        this.hud.handleResize(displayWidth, displayHeight);
      }
    }
  }
}
