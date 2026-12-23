/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import Utils from '../utils/index.js';
import Database from './database/index.js';
import ContentDatabase from './content/ContentDatabase.js';
import UnitDatabase from './database/UnitDatabase.js';
import Store from './store/index.js';
import StateRegistry from './store/StateRegistry.js';
import PixelVfxOverlayRenderer from './render/PixelVfxOverlayRenderer.js';
import ScenePicker from './render/ScenePicker.js';
import Hud from './hud/index.js';
import RenderManager from './render/RenderManager.js';
import PhysicsManager from './physics/PhysicsManager.js';
import FixedStepper, { DEFAULT_STEP_HZ } from './physics/FixedStep.js';
import ResourceManager from './resource/ResourceManager.js';
import CutsceneManager from './cutscene/CutsceneManager.js';
import ModeManager from './mode/ModeManager.js'; // Import ModeManager
import InputManager from './input/InputManager.js'; // Import InputManager
import NetworkManager from './net/NetworkManager.js';
import SaveManager from './persistence/SaveManager.js';
import ReplayManager from './persistence/ReplayManager.js';
import TrophyManager from './trophies/TrophyManager.js';
import AudioSystem from './audio/AudioSystem.js';
import DeclarativeHudManager from './ui/DeclarativeHudManager.js';
import MenuManager from './ui/MenuManager.js';
import UiFocusManager from './ui/UiFocusManager.js';
import CallbackManager from '../scripting/CallbackManager.js';
import LocalizationManager from './i18n/LocalizationManager.js';
import AvatarBundleManager from './character/AvatarBundleManager.js';
import IdentityContext from './identity/IdentityContext.js';
import WorldMerger from './scene/WorldMerger.js';
import EngineContext from './EngineContext.js';
import { createScopedEventTarget } from './utils/eventTarget.js';
import { createMachine } from './stateMachine.js';
import { detectPerformanceProfile } from './render/performanceProfile.js';
import { projectWorldToScreen as projectWorldToScreenShared } from './render/CameraProjection.js';
import {
  attachFlagDebugInfo,
  attachWebglDebugInfo,
  updateDebugInformation,
} from './debug/index.js';
import { applyActiveByocToWorld, mountModOverlay } from './engineByocAndMods.js';
import { closeEngine, resizeEngine, setEngineQualityTier } from './engineLifecycleOps.js';
import { debugWarn } from '../utils/debugLogger.js';

/**
 * @typedef {object} SpritzGame
 * @property {function(GLEngine): Promise<void>} init - Initializes the game.
 * @property {function(GLEngine, number): void} render - Renders the game scene.
 * @property {function(number): void} update - Updates the game state.
 * @property {import('./scene/World.js').default} world - The game world instance.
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
   * @param {HTMLInputElement} fileUpload - The file input element for resource loading.
   * @param {number} width - The desired width of the game viewport.
   * @param {number} height - The desired height of the game viewport.
   */
  constructor(canvas, hudCanvas, mipmap, fileUpload, width, height) {
    /** @type {HTMLCanvasElement} */
    this.canvas = canvas;
    /** @type {HTMLCanvasElement} */
    this.hudCanvas = hudCanvas;
    /** @type {HTMLCanvasElement} */
    this.mipmap = mipmap;

    /** @type {HTMLInputElement} */
    this.fileUpload = fileUpload;

    /** @type {number} */
    this.width = width;
    /** @type {number} */
    this.height = height;

    /** @type {ReturnType<typeof detectPerformanceProfile>} Resolved device/tier tuning profile */
    this.performanceProfile = detectPerformanceProfile();

    /** @type {object} */
    this.utils = Utils;

    /** @type {EngineContext} Explicit service container initialized first for subsystem DI */
    this.context = new EngineContext(this);
    /** @type {EventTarget} Scoped EventTarget isolating multi-viewport engine events */
    this.events = createScopedEventTarget(this);
    /** @type {boolean} Set false in multi-viewport embeds to prevent window event collisions */
    this.mirrorEventsToWindow = true;

    /** @type {NetworkManager} */
    this.networkManager = this.context.registerService('network', new NetworkManager(this));
    // ResourceManager and RenderManager depend on a valid WebGL context
    // and are initialized and registered in `init()` after `this.gl` is created.
    /** @type {ResourceManager|null} */
    this.resourceManager = null;

    /** @type {RenderManager|null} */
    this.renderManager = null;

    /** @type {Hud} */
    this.hud = this.context.registerService('hud', new Hud(this));

    /** @type {InputManager} */
    this.inputManager = this.context.registerService('input', new InputManager(this));

    /** @type {SpeechSynthesisUtterance|null} */
    this.voice =
      typeof SpeechSynthesisUtterance !== 'undefined' ? new SpeechSynthesisUtterance() : null;

    /** @type {Database} */
    this.database = this.context.registerService('database', new Database());

    /** @type {ContentDatabase} Read-only authored game data tables + mod overlays */
    this.contentDatabase = this.context.registerService('contentDatabase', new ContentDatabase());

    /** @type {UnitDatabase} */
    this.unitDatabase = this.context.registerService('unitDatabase', new UnitDatabase());

    /** @type {Store} */
    this.store = this.context.registerService('store', new Store());

    /** @type {StateRegistry} Universal state database (flags, object IDs, items, save links) */
    this.stateRegistry = this.context.registerService('flags', new StateRegistry(this));

    /** @type {CutsceneManager} */
    this.cutsceneManager = this.context.registerService('cutscenes', new CutsceneManager(this));

    /** @type {ModeManager} */
    this.modeManager = this.context.registerService('modes', new ModeManager(this));

    /** @type {CallbackManager} Unified engine event bus shared with scripting & networking */
    this._callbackManager = this.context.registerService('events', new CallbackManager(this));
    this.eventSystem = this._callbackManager;

    /** @type {ScenePicker} Deterministic picking ID allocator and WebGL 1x1 FBO picker */
    this.scenePicker = this.context.registerService('scenePicker', new ScenePicker(this));
    /** @type {number} Time dilation scale for hit-stop / slow-mo */
    this.timeScale = 1.0;
    this._hitStopRemaining = 0;
    this._timeScaleTimer = 0;
    /** @type {Array<() => void>} Callbacks invoked right after endScene() while backbuffer is hot */
    this._pendingFrameCaptures = [];

    /** @type {PhysicsManager} */
    this.physicsManager = this.context.registerService('physics', new PhysicsManager(this));

    /** @type {FixedStepper} Deterministic fixed-timestep simulation clock */
    this.fixedStepper = new FixedStepper({ stepHz: DEFAULT_STEP_HZ, maxSteps: 5 });
    /** @type {number} Render interpolation factor in [0, 1) */
    this.fixedStepAlpha = 0;
    /** @type {number} Total deterministic fixed steps executed */
    this.simTick = 0;
    /** @type {number} Deterministic accumulated simulation time in ms */
    this.simTime = 0;

    /** @type {SaveManager} */
    this.saveManager = this.context.registerService('saves', new SaveManager(this));

    /** @type {ReplayManager} Deterministic input replay & Daily Challenge RNG */
    this.replayManager = this.context.registerService('replays', new ReplayManager(this));

    /** @type {TrophyManager} */
    this.trophyManager = this.context.registerService('trophies', new TrophyManager(this));

    /** @type {AudioSystem} */
    this.audioSystem = this.context.registerService('audio', new AudioSystem(this));

    /** @type {UiFocusManager} Centralized modal/overlay input focus stack */
    this.uiFocus = this.context.registerService('uiFocus', new UiFocusManager(this));

    /** @type {DeclarativeHudManager} Scriptable data-driven HUD layer (`pixos.ui`) */
    this.uiManager = this.context.registerService('ui', new DeclarativeHudManager(this));

    /** @type {MenuManager} Data-driven overlay menu manager (`MenuManager.show(id)`) */
    this.menuManager = this.context.registerService('menus', new MenuManager(this));

    /** @type {LocalizationManager} Standard `locales/<lang>.json` string tables */
    this.localization = this.context.registerService('localization', new LocalizationManager(this));

    /** @type {AvatarBundleManager} Portable `.pxa` Memory Card & BYOC Avatar manager */
    this.avatarBundleManager = this.context.registerService(
      'avatars',
      new AvatarBundleManager(this)
    );
    this.memoryCard = this.avatarBundleManager;

    /** @type {PixelVfxOverlayRenderer} Dual-buffer pixel-art VFX & transition overlay renderer */
    this.pixelVfxRenderer = this.context.registerService(
      'pixelVfx',
      new PixelVfxOverlayRenderer(this)
    );

    /** @type {IdentityContext} - creator/consumer duality */
    this.identityContext = this.context.registerService('identity', new IdentityContext(null));
    /** @type {PermissionEvaluator} - package access control */
    this.permissionEvaluator = this.context.registerService(
      'permissions',
      this.identityContext.permissions
    );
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
          on: {
            INIT_START: { target: 'initializing' },
            DESTROY: { target: 'destroyed' },
          },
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
    this.destroy = this.destroy.bind(this);
  }

  /** @returns {Array<{ fx: object, kind: string, type: string }>} */
  get _activePixelEffects() {
    return this.pixelVfxRenderer.activeEffects;
  }

  /**
   * @param {*} value - Value.
   */
  set _activePixelEffects(value) {
    this.pixelVfxRenderer.activeEffects = Array.isArray(value) ? value : [];
  }

  get _pixelVfxFrame() {
    return this.pixelVfxRenderer.frame;
  }

  /**
   * @param {*} value - Value.
   */
  set _pixelVfxFrame(value) {
    this.pixelVfxRenderer.frame = value;
  }

  /**
   * @param {Object} entry - Entry.
   * @param {*} frameW - Frame w.
   * @param {*} frameH - Frame h.
   */
  _resolvePixelVfxAnchor(entry, frameW, frameH) {
    return this.pixelVfxRenderer.resolveAnchor(entry, frameW, frameH);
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

  async applyActiveByocToWorld(context = {}) {
    return applyActiveByocToWorld(this, context);
  }

  async loadByocAvatar(bytes, context = {}) {
    const loaded = await this.avatarBundleManager.loadFromBytes(bytes);
    const projection = await this.applyActiveByocToWorld(context);
    return { loaded, projection };
  }

  async mountModOverlay(zipOrBytes, modId = 'mod') {
    return mountModOverlay(this, zipOrBytes, modId);
  }

  /**
   * Returns the active game world from the EngineContext.
   * @returns {import('./scene/World.js').default|null}
   */
  getWorld() {
    return this.context.world;
  }

  /**
   * Returns the active cartridge zip archive handle from the EngineContext.
   * @returns {object|null}
   */
  getPackageZip() {
    return this.context.zip;
  }

  /**
   * Canonical entry point for executing a PixoScript (`.pxs`) file by path or name.
   * Delegates to the active world's `runScript()`.
   * @param {string} scriptPath - Script path or name (with or without `.pxs`).
   * @param {object} [params={}] - Optional parameters exposed in script scope.
   * @returns {Promise<any>}
   */
  async runScript(scriptPath, params = {}) {
    const world = this.getWorld();
    if (!world) {
      debugWarn('index', '[GLEngine] Cannot run script — no active world:', scriptPath);
      return undefined;
    }
    return world.runScript(scriptPath, params);
  }

  /**
   * Canonical entry point for opening/loading a zone by ID.
   * Delegates to the active world's `openZone()`.
   * @param {string} zoneId - Zone ID to open.
   * @param {object} [opts={}] - Optional `{ zip, skipCache, transition, remotely }`.
   * @returns {Promise<import('./scene/Zone.js').default|null>}
   */
  async openZone(zoneId, opts = {}) {
    const world = this.getWorld();
    return world ? world.openZone(zoneId, opts) : null;
  }

  /**
   * Canonical entry point for playing a `.pxc` script, `.pxc`/`.vfx.json` file path,
   * or inline `.vfx.json` timeline object through the owned CutsceneManager.
   * @param {string|object} target - Cutscene script text, file path, or VFX timeline object.
   * @param {object} [callbacks={}] - Optional playback callbacks.
   * @returns {Promise<void>}
   */
  async playCutscene(target, callbacks = {}) {
    return this.cutsceneManager.play(target, callbacks);
  }

  /**
   * Play a `.vfx.json` timeline or `.pxc` cutaway directly on the engine.
   * Routes through CutsceneManager so playback shares the single owned PxcPlayer.
   * @param {string|object} vfxPathOrDef
   * @returns {Promise<void>}
   */
  async playVfx(vfxPathOrDef) {
    return this.cutsceneManager.play(vfxPathOrDef);
  }

  /**
   * Returns true when a modal UI overlay, dialogue, choice, or cutscene holds focus
   * and should suppress gameplay movement, actions, and world triggers.
   * @returns {boolean}
   */
  isGameplayLocked() {
    return Boolean(this.uiFocus?.isGameplayLocked?.());
  }

  /**
   * Returns true when 3D scene picking (canvas clicks) should be suppressed.
   * @returns {boolean}
   */
  isPickerLocked() {
    return Boolean(this.uiFocus?.isPickerLocked?.());
  }

  /**
   * Projects a 3D world position `(wx, wy, wz)` into 2D pixel coordinates within
   * a viewport of size `(viewportW, viewportH)` using the active camera view and
   * projection matrices.
   * @param {number} wx
   * @param {number} wy
   * @param {number} wz
   * @param {number} [viewportW]
   * @param {number} [viewportH]
   * @returns {{ x: number, y: number, visible: boolean }|null}
   */
  projectWorldToScreen(wx, wy, wz, viewportW, viewportH) {
    const w = viewportW || this.hudCanvas?.width || this.width || 320;
    const h = viewportH || this.hudCanvas?.height || this.height || 180;
    const res = projectWorldToScreenShared(this.renderManager, wx, wy, wz, w, h);
    if (!res) return null;
    return { x: res.x, y: res.y, visible: res.visible };
  }

  /**
   * Spawns a native dual-buffer pixel-art VFX onto the engine overlay.
   * @param {string} kind
   * @param {object} [options]
   */
  playPixelVfx(kind, options = {}) {
    return this.pixelVfxRenderer.playPixelVfx(kind, options);
  }

  /**
   * Plays a native pixel-art screen transition (`bayer_fade`, `iris_wipe`, `battle_shatter`, etc.).
   * @param {string} kind
   * @param {object} [options]
   */
  playPixelTransition(kind = 'bayer_fade', options = {}) {
    return this.pixelVfxRenderer.playPixelTransition(kind, options);
  }

  /**
   * Registers one or more `.vfx.json`-style pixel VFX definitions so they can be
   * played by id through `playPixelVfx`, `@vfx`, or `pixos.play_pixel_vfx`.
   * @param {object|object[]} definitions
   * @returns {string[]|string}
   */
  registerVfxDefinitions(definitions) {
    return this.pixelVfxRenderer.registerVfxDefinitions(definitions);
  }

  /**
   * Spawns an ad-hoc VFX definition object (does not require pre-registration).
   * @param {object} definition
   * @param {object} [options]
   */
  playVfxDefinition(definition, options = {}) {
    return this.pixelVfxRenderer.playVfxDefinition(definition, options);
  }

  /**
   * Lists available pixel VFX metadata, optionally filtered by category.
   * @param {string} [category]
   */
  listPixelVfx(category = null) {
    return this.pixelVfxRenderer.listVfx(category);
  }

  /**
   * Pauses/resumes the clock of all active pixel VFX & transitions.
   * @param {boolean} [paused=true]
   */
  pausePixelVfx(paused = true) {
    this.pixelVfxRenderer.setPaused(paused);
  }

  /**
   * Sets a global playback speed multiplier for active pixel VFX (1 = normal).
   * @param {number} scale
   */
  setPixelVfxTimeScale(scale = 1) {
    this.pixelVfxRenderer.setTimeScale(scale);
  }

  /**
   * Clears all active pixel VFX & transitions immediately, for one kind or all.
   * @param {string} [kind]
   * @returns {boolean}
   */
  clearPixelVfx(kind = null) {
    if (kind) return this.pixelVfxRenderer.clearKind(kind);
    this.pixelVfxRenderer.clear();
    return true;
  }

  /**
   * Switches the active skybox shader and optionally applies runtime uniforms.
   * @param {string} shaderName
   * @param {Record<string, number|number[]>} [params]
   * @returns {Promise<boolean>}
   */
  async setSkybox(shaderName, params = {}) {
    const sky = this.renderManager?.skyboxManager;
    if (!sky || typeof sky.setSkyboxShader !== 'function') return false;
    await sky.setSkyboxShader(String(shaderName || 'cosmic'));
    if (params && Object.keys(params).length > 0) sky.setSkyboxParams?.(params);
    return true;
  }

  /**
   * Updates runtime uniform parameters on the active skybox shader.
   * @param {Record<string, number|number[]>} params
   */
  setSkyboxParams(params = {}) {
    this.renderManager?.skyboxManager?.setSkyboxParams?.(params);
  }

  /**
   * Applies a named or explicit atmosphere preset to the active zone.
   * @param {string|object} presetOrConfig
   * @param {object} [overrides]
   * @returns {boolean}
   */
  setAtmosphere(presetOrConfig = {}, overrides = {}) {
    const zone = this.spritz?.world?.currentZone;
    if (!zone || typeof zone.applyAtmosphere !== 'function') return false;
    const cfg =
      typeof presetOrConfig === 'string'
        ? { preset: presetOrConfig, ...overrides }
        : { ...presetOrConfig, ...overrides };
    zone.applyAtmosphere(cfg);
    return true;
  }

  /**
   * Configures directional shadow mapping at runtime (enabled, resolution, bias, softness, strength, etc.).
   * @param {boolean|object} configOrEnabled
   * @returns {boolean}
   */
  setShadows(configOrEnabled = {}) {
    const sm = this.renderManager?.shadowManager;
    if (!sm) return false;
    if (typeof configOrEnabled === 'boolean') {
      sm.setEnabled(configOrEnabled);
    } else if (configOrEnabled && typeof configOrEnabled === 'object') {
      sm.configure(configOrEnabled);
    }
    return true;
  }

  /**
   * Initializes the game engine and the Spritz game instance.
   * @param {SpritzGame} spritz - The Spritz game object to initialize.
   * @returns {Promise<void>} A promise that resolves when initialization is complete.
   * @throws {Error} If WebGL or HUD canvas cannot be initialized.
   */
  async init(spritz) {
    if (!this.lifecycle.matches('constructed') && !this.lifecycle.matches('stopped')) {
      throw new Error(`GLEngine: cannot init from lifecycle state "${this.lifecycle.state}"`);
    }

    this.lifecycle.send({ type: 'INIT_START' });

    try {
      /** @type {CanvasRenderingContext2D|null} */
      const ctx = this.hudCanvas.getContext('2d');
      const profile = this.performanceProfile || detectPerformanceProfile();
      this.performanceProfile = profile;
      /** @type {WebGL2RenderingContext|null} */
      const gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: profile.canvasAntialias,
        depth: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      this._hudDirty = true;

      if (!gl) {
        throw new Error('WebGL: unable to initialize');
      }
      if (!ctx) {
        throw new Error('Canvas: unable to initialize HUD');
      }

      // Make HUD same size as canvas (fall back to configured dimensions if hidden)
      ctx.canvas.width = gl.canvas.clientWidth || gl.canvas.width || this.width;
      ctx.canvas.height = gl.canvas.clientHeight || gl.canvas.height || this.height;

      /** @type {WebGL2RenderingContext} */
      this.gl = gl;
      /** @type {CanvasRenderingContext2D} */
      this.ctx = ctx;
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

      // Init Input Manager & apply manifest + player control overrides
      this.inputManager.init();
      if (spritz.manifest?.controls) {
        this.inputManager.loadControlConfig(spritz.manifest.controls, { asManifestDefaults: true });
      }
      const ctrlGameKey = String(spritz.manifest?.id || spritz.manifest?.title || 'global')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-');
      this.inputManager.loadPlayerControlOverrides(ctrlGameKey);

      // Initialize AudioSystem (needs user gesture for AudioContext)
      this.audioSystem.init().catch(() => {
        // AudioContext may be suspended until user interaction; that's OK.
      });

      // Initialize HUD
      this.hud.init();

      // Initialize and register render manager and resource manager now that `this.gl` exists
      if (!this.resourceManager) {
        this.resourceManager = this.context.registerService('resources', new ResourceManager(this));
      }

      if (!this.renderManager) {
        this.renderManager = this.context.registerService('renderer', new RenderManager(this));
      }

      this.onBootProgress?.({
        stage: 'renderer',
        label: 'Initializing WebGL2 renderer…',
        percent: 25,
      });
      this.renderManager.init();

      // Input devices (gamepad, keyboard, mouse, touch) are accessed via `this.inputManager`.

      // Initialize Spritz game (SpritzPlayer owns manifest validation and allowlist-enforced network connect)
      this.onBootProgress?.({
        stage: 'world',
        label: 'Loading cartridge & world assets…',
        percent: 55,
      });
      await spritz.init(this);
      this.onBootProgress?.({ stage: 'scene', label: 'Starting scene…', percent: 90 });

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
    // Reset per-frame render stats.
    if (this.renderManager && this.renderManager.resetFrameStats) {
      this.renderManager.resetFrameStats();
    }

    // Skip redundant full-screen clearRect() on empty 2D overlay canvases so macOS
    // WKWebView CoreAnimation does not re-composite an empty 2D IOSurface every frame.
    const cePre = this.renderManager?.cameraEffects;
    const fadeAlphaPre = cePre?.getFadeColor?.()?.[3] ?? 0;
    const flashAlphaPre = cePre?.getFlashColor?.()?.[3] ?? 0;
    const hudHas2DContent = Boolean(
      this.debug ||
      this.debugHeightOverlay ||
      this.debugHitboxes ||
      this.hud.activeElements?.size > 0 ||
      this.hud.damagePopups?.popups?.length > 0 ||
      this.hud.damagePopups?.banner ||
      this.hud.damagePopups?.comboBanner ||
      this.hud.inventoryUI?.visible ||
      this.hud.backdropImage ||
      this.hud.cutoutImages?.length > 0 ||
      this.hud._cachedTextbox ||
      this.menuManager?.getActive?.() ||
      this.pixelVfxRenderer?.activeEffects?.length > 0 ||
      fadeAlphaPre > 0.001 ||
      flashAlphaPre > 0.001
    );
    if (hudHas2DContent || this._hudDirty) {
      this.hud.clearHud();
      this._hudDirty = hudHas2DContent;
    }
    // Draw active mode label (if any)
    if (this.debug && this.hud.drawModeLabel) this.hud.drawModeLabel();
    // Skip redundant default-backbuffer clear when EffectManager will render to an offscreen FBO
    const fxActive = Boolean(this.renderManager?.effectManager?.activeEffects?.length > 0);
    if (!fxActive) {
      this.renderManager.clearScreen();
    }

    // performance.now() — monotonic and cheaper than new Date().
    const timestamp = performance.now();
    const rawFrameMs = Math.max(0, timestamp - this.time);
    this.time = timestamp;

    // Clamp frame delta to <=100ms so tab-switch stalls never spike movement/reconciliation
    const clampedRawMs = Math.min(rawFrameMs, 100);
    this.timer.rawFrameMs = rawFrameMs;
    this.timer.rawDtMs = clampedRawMs;
    this.timer.deltaTime = clampedRawMs;

    // Record rolling frame budget sample (skip frame 1 bootstrap spike)
    if (this.frameCount > 1 && rawFrameMs > 0) {
      this.renderManager?.recordFrameTime?.(rawFrameMs);
    }

    // Update spatial audio reverb zones based on active avatar position
    if (this.audioSystem?.reverbZones?.size > 0) {
      const avPos =
        this.spritz?.world?.avatar?.pos || this.spritz?.world?.currentZone?.avatar?.pos || null;
      if (avPos) {
        const ax = Array.isArray(avPos) ? avPos[0] : (avPos.x ?? 0);
        const ay = Array.isArray(avPos) ? avPos[1] : (avPos.y ?? 0);
        const az = Array.isArray(avPos) ? (avPos[2] ?? 0) : (avPos.z ?? 0);
        this.audioSystem.updateReverbZones(ax, ay, az);
      }
    }

    // Update Input Manager
    this.inputManager.update();

    // Object picking pass — only when the mode has a picker AND the player
    // issued a select action this frame. When CPU ray picking is enabled, call
    // getSelectedObject() directly against the live full-viewport uProjMat so
    // activatePickerShaderProgram() never overwrites uProjMat with a 1x1 sub-frustum.
    if (
      !this.isPickerLocked() &&
      this.modeManager.hasPicker() &&
      this.inputManager.isActionPressed('select')
    ) {
      if (this.scenePicker?.preferCpuRayPicking) {
        this.getSelectedObject('sprite|object|tile');
      } else {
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
    }

    // Advance deterministic fixed-timestep simulation (paused during gameplay lock/pause or hit-stop)
    const rawDelta = clampedRawMs / 1000;
    const isPausedOrLocked = Boolean(this.isGameplayLocked() || this.spritz?.world?.isPaused);
    const { isHitStopped } = isPausedOrLocked
      ? { isHitStopped: false }
      : this.stepSimulation(rawDelta, timestamp);

    // Populate clamped, time-scaled frame dt BEFORE spritz.update() and modeManager.update()
    // so sprites, avatars, HUD popups, particles, and scripts all share the exact same clock.
    const scaledDeltaMs = isPausedOrLocked
      ? 0
      : Math.min(clampedRawMs * (isHitStopped ? 0 : this.timeScale), 100);
    this.timer.dtMs = scaledDeltaMs;
    this.timer.dtSec = scaledDeltaMs / 1000;

    // Update and render based on the active game mode (frozen during hit-stop or pause)
    if (!isHitStopped && !isPausedOrLocked && !this.inputManager.handleInput(timestamp)) {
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

    // Advance smooth remote avatar interpolation & local prediction reconciliation
    this.spritz?.world?.networkAvatarManager?.tickInterpolation?.(timestamp);
    this.networkManager?.tickReconciliation?.(clampedRawMs);

    // Core render loop (actually render scene to screen)
    const gl = this.renderManager.engine.gl;

    // Directional shadow depth pass (runs before main scene FBO & skybox)
    // On mobile tier, shadowUpdateInterval > 1 allows reusing static shadow maps across frames.
    const shadowSkip = Boolean(this.renderManager.shadowManager?.shouldSkipPass?.(this.frameCount));
    if (!shadowSkip && this.renderManager.beginShadowPass?.()) {
      try {
        this.spritz.render(this);
      } finally {
        this.renderManager.endShadowPass();
      }
    }

    // Begin Post-Processing Pass
    this.renderManager.beginScene();

    // Render skybox after opaque terrain/objects (Early-Z rejects 60-95% of skybox pixels
    // on Apple TBDR GPUs!). Fallback to pre-world skybox if no active zone is loaded.
    const hasActiveZone = Boolean(this.spritz?.world?.currentZone);
    if (hasActiveZone) {
      this.renderManager._deferSkyboxToZone = true;
    } else {
      this.renderManager._deferSkyboxToZone = false;
      gl.depthMask(false);
      this.renderManager.renderSkybox();
      gl.depthMask(true);
    }
    // Now draw world tiles/objects, then skybox (via deferred hook), decals, sprites
    this.renderManager.activateShaderProgram();

    if (!isHitStopped) {
      this.modeManager.update(timestamp, scaledDeltaMs); // Update active mode with clamped frame dt (ms)
      if (!isPausedOrLocked && this.renderManager && this.renderManager.updateParticles) {
        this.renderManager.updateParticles(timestamp, scaledDeltaMs);
      }
    }

    this.spritz.render(this); // Render scene (might be overridden by mode)
    if (this.renderManager._deferSkyboxToZone) {
      // Safety fallback if a custom mode bypassed ZoneRenderer
      this.renderManager._deferSkyboxToZone = false;
      this.renderManager.renderSkybox();
      this.renderManager.activateShaderProgram();
    }

    // Render particles inside sceneFBO so Bloom & post-FX apply to skill VFX
    if (this.renderManager && this.renderManager.renderParticles) {
      this.renderManager.renderParticles();
    }

    // End Post-Processing Pass (renders to screen with effects)
    this.renderManager.endScene(timestamp);

    // Flush any pending zero-hitch frame capture requests while the drawing buffer is still populated
    if (this._pendingFrameCaptures.length > 0) {
      const captures = this._pendingFrameCaptures.splice(0, this._pendingFrameCaptures.length);
      for (const runCapture of captures) {
        try {
          runCapture();
        } catch {
          // Best-effort capture callback
        }
      }
    }

    this.cutsceneManager.update(rawDelta * 1000); // Update cutscene with real elapsed ms
    this.renderManager.updateTransition(); // Update transitions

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
    this.pixelVfxRenderer.render(rawDelta);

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
   * Allocates a deterministic monotonic 24-bit picker ID with 2-bit type tagging
   * in bits 22..23 (0=tile, 1=sprite, 2=object, 3=zone) and a 22-bit counter (1..4194303).
   * Zone IDs use {@link allocateZoneObjId} instead: the tile picker reserves its
   * red channel (8 bits) for the zone id, so zone IDs must stay below 256.
   * @param {'tile'|'sprite'|'object'} [kind='sprite']
   * @returns {number}
   */
  allocateObjId(kind = 'sprite') {
    return this.scenePicker.allocateObjId(kind);
  }

  /**
   * Allocates a 6-bit zone id (1..63) for the tile-picking pass.
   * @returns {number}
   */
  allocateZoneObjId() {
    return this.scenePicker.allocateZoneObjId();
  }

  /**
   * Decodes the 2-bit type tag embedded by {@link allocateObjId}.
   * @param {number} id
   * @returns {'tile'|'sprite'|'object'|'zone'}
   */
  decodeObjId(id) {
    return this.scenePicker.decodeObjId(id);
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
   * Captures the live WebGL drawing buffer immediately after the next `endScene()`
   * pass so save thumbnails never trigger a synchronous double full-scene render.
   * @param {(canvas: HTMLCanvasElement) => any} readFn
   * @param {number} [timeoutMs=120]
   * @returns {Promise<any>}
   */
  requestFrameCapture(readFn, timeoutMs = 120) {
    if (
      !this.canvas ||
      !this.lifecycle.matches('running') ||
      !this.requestId ||
      typeof readFn !== 'function'
    ) {
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      };
      const callback = () => {
        try {
          finish(readFn(this.canvas));
        } catch {
          finish(null);
        }
      };
      const timer = setTimeout(() => {
        const idx = this._pendingFrameCaptures.indexOf(callback);
        if (idx >= 0) this._pendingFrameCaptures.splice(idx, 1);
        finish(null);
      }, timeoutMs);
      this._pendingFrameCaptures.push(callback);
    });
  }

  close() {
    this._pendingFrameCaptures.length = 0;
    closeEngine(this);
    this.renderManager?.dispose?.();
    this.renderManager = null;
  }

  /**
   * Returns the explicit EngineContext service container for this engine instance.
   * @returns {EngineContext}
   */
  getContext() {
    return this.context;
  }

  /**
   * Permanently tears down the engine instance, releasing all resources and
   * transitioning the lifecycle state machine to `destroyed`.
   */
  /**
   * Subscribe to a public engine lifecycle event (e.g. 'save:completed').
   * @param {string} event
   * @param {Function} fn
   * @returns {Function|undefined}
   */
  on(event, fn) {
    return this._callbackManager?.on?.(event, fn);
  }

  /**
   * Unsubscribe from a public engine lifecycle event.
   * @param {string} event
   * @param {Function} fn
   */
  off(event, fn) {
    this._callbackManager?.off?.(event, fn);
  }

  destroy() {
    const gl = this.gl;
    this.close();
    if (gl && (typeof gl.isContextLost !== 'function' || !gl.isContextLost())) {
      try {
        gl.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {
        // Best-effort GPU context release on permanent teardown
      }
    }
    this.resourceManager = null;
    this.renderManager = null;
    this.gl = null;
    this.ctx = null;
    this.spritz = null;
    if (
      this.lifecycle.matches('constructed') ||
      this.lifecycle.matches('running') ||
      this.lifecycle.matches('stopped')
    ) {
      this.lifecycle.send({ type: 'DESTROY' });
    }
  }

  /**
   * Detects and returns the selected object on screen based on mouse/touch input.
   * @param {'sprite'|'object'|'tile'|string} [type='sprite|object|tile']
   * @returns {number|null}
   */
  getSelectedObject(type = 'sprite|object|tile') {
    return this.scenePicker.getSelectedObject(type);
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
    if (
      typeof window === 'undefined' ||
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return;
    }
    /** @type {SpeechSynthesisUtterance} */
    const speech = new SpeechSynthesisUtterance(String(text ?? ''));
    /** @type {SpeechSynthesisVoice[]} */
    const voices = window.speechSynthesis.getVoices?.() ?? [];
    // Set voice
    if (voice || voices[0]) speech.voice = voice || voices[0];
    if (rate != null) speech.rate = rate;
    if (volume != null) speech.volume = volume;
    if (pitch != null) speech.pitch = pitch;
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

  setQualityTier(tier = 'auto', persist = true) {
    return setEngineQualityTier(this, tier, persist);
  }

  handleResize() {
    resizeEngine(this);
  }
}
