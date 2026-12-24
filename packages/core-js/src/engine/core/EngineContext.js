/**
 * Explicit EngineContext service container replacing implicit `window.__pixos*`
 * global lookups across PixoSpritz subsystems and scripting bindings.
 *
 * Subsystems are registered by `GLEngine` under canonical service keys and
 * exposed both via typed getters and `getService(name)` / `registerService(name, service)`.
 */
export class EngineContext {
  /**
   * Creates an EngineContext bound to a `GLEngine` instance.
   * @param {import('./index.js').default} engine - Owning GLEngine instance.
   */
  constructor(engine) {
    /** @type {import('./index.js').default} */
    this.engine = engine;
    /** @type {Map<string, unknown>} */
    this._services = new Map();
    /** @type {boolean} */
    this.dialogUIMounted = false;
    /** @type {unknown} */
    this.selectedMenuAction = null;
  }

  /**
   * Active cartridge zip archive handle (when running from a `.pxz` bundle).
   * @returns {object|null}
   */
  get zip() {
    return (
      this.engine?.spritz?.zip || this.engine?.spritz?.bundleZip || this.world?.spritz?.zip || null
    );
  }

  /**
   * Active game world instance.
   * @returns {import('./scene/World.js').default|null}
   */
  get world() {
    return (
      /** @type {import('./scene/World.js').default|null} */ (this._services.get('world')) ||
      this.engine?.spritz?.world ||
      this.engine?.world ||
      null
    );
  }

  /**
   * Core WebGL render manager.
   * @returns {import('./render/RenderManager.js').default|null}
   */
  get renderer() {
    return (
      /** @type {import('./render/RenderManager.js').default|null} */ (
        this._services.get('renderer')
      ) ||
      this.engine?.renderManager ||
      null
    );
  }

  /**
   * Asset and WebGL resource manager.
   * @returns {import('./resource/ResourceManager.js').default|null}
   */
  get resources() {
    return (
      /** @type {import('./resource/ResourceManager.js').default|null} */ (
        this._services.get('resources')
      ) ||
      this.engine?.resourceManager ||
      null
    );
  }

  /**
   * Audio playback and mixing system.
   * @returns {import('./audio/AudioSystem.js').default|null}
   */
  get audio() {
    return (
      /** @type {import('./audio/AudioSystem.js').default|null} */ (this._services.get('audio')) ||
      this.engine?.audioSystem ||
      null
    );
  }

  /**
   * Unified keyboard, mouse, touch, and gamepad input manager.
   * @returns {import('./input/InputManager.js').default|null}
   */
  get input() {
    return (
      /** @type {import('./input/InputManager.js').default|null} */ (this._services.get('input')) ||
      this.engine?.inputManager ||
      null
    );
  }

  /**
   * Universal state registry (flags, object IDs, items, save links).
   * @returns {import('./store/StateRegistry.js').default|null}
   */
  get flags() {
    return (
      /** @type {import('./store/StateRegistry.js').default|null} */ (
        this._services.get('flags')
      ) ||
      this.engine?.stateRegistry ||
      null
    );
  }

  /**
   * Active gameplay mode manager.
   * @returns {import('./mode/ModeManager.js').default|null}
   */
  get modes() {
    return (
      /** @type {import('./mode/ModeManager.js').default|null} */ (this._services.get('modes')) ||
      this.engine?.modeManager ||
      null
    );
  }

  /**
   * Engine-wide callback and event bus.
   * @returns {import('../scripting/CallbackManager.js').default|null}
   */
  get events() {
    return (
      /** @type {import('../scripting/CallbackManager.js').default|null} */ (
        this._services.get('events')
      ) ||
      this.engine?.eventSystem ||
      this.engine?._callbackManager ||
      null
    );
  }

  /**
   * Cutscene playback and timeline manager.
   * @returns {import('./cutscene/CutsceneManager.js').default|null}
   */
  get cutscenes() {
    return (
      /** @type {import('./cutscene/CutsceneManager.js').default|null} */ (
        this._services.get('cutscenes')
      ) ||
      this.engine?.cutsceneManager ||
      null
    );
  }

  /**
   * 2.5D physics and collision manager.
   * @returns {import('./physics/PhysicsManager.js').default|null}
   */
  get physics() {
    return (
      /** @type {import('./physics/PhysicsManager.js').default|null} */ (
        this._services.get('physics')
      ) ||
      this.engine?.physicsManager ||
      null
    );
  }

  /**
   * Save slot persistence manager.
   * @returns {import('./persistence/SaveManager.js').default|null}
   */
  get saves() {
    return (
      /** @type {import('./persistence/SaveManager.js').default|null} */ (
        this._services.get('saves')
      ) ||
      this.engine?.saveManager ||
      null
    );
  }

  /**
   * Achievement and trophy manager.
   * @returns {import('./trophies/TrophyManager.js').default|null}
   */
  get trophies() {
    return (
      /** @type {import('./trophies/TrophyManager.js').default|null} */ (
        this._services.get('trophies')
      ) ||
      this.engine?.trophyManager ||
      null
    );
  }

  /**
   * Multiplayer and networking manager.
   * @returns {import('./net/NetworkManager.js').default|null}
   */
  get network() {
    return (
      /** @type {import('./net/NetworkManager.js').default|null} */ (
        this._services.get('network')
      ) ||
      this.engine?.networkManager ||
      null
    );
  }

  /**
   * Portable `.pxa` Universal Avatar (BYOC) bundle manager.
   * @returns {import('./character/AvatarBundleManager.js').default|null}
   */
  get avatars() {
    return (
      /** @type {import('./character/AvatarBundleManager.js').default|null} */ (
        this._services.get('avatars')
      ) ||
      this.engine?.avatarBundleManager ||
      null
    );
  }

  /**
   * 2D canvas HUD overlay controller (textboxes, cutscenes, popups, debug overlays).
   * @returns {import('./hud/index.js').default|null}
   */
  get hud() {
    return (
      /** @type {import('./hud/index.js').default|null} */ (this._services.get('hud')) ||
      this.engine?.hud ||
      null
    );
  }

  /**
   * Scriptable data-driven HUD layer manager.
   * @returns {import('./ui/DeclarativeHudManager.js').default|null}
   */
  get ui() {
    return (
      /** @type {import('./ui/DeclarativeHudManager.js').default|null} */ (
        this._services.get('ui')
      ) ||
      this.engine?.uiManager ||
      null
    );
  }

  /**
   * Centralized modal and overlay input focus stack.
   * @returns {import('./ui/UiFocusManager.js').default|null}
   */
  get uiFocus() {
    return (
      /** @type {import('./ui/UiFocusManager.js').default|null} */ (
        this._services.get('uiFocus')
      ) ||
      this.engine?.uiFocus ||
      null
    );
  }

  /**
   * Data-driven overlay menu manager.
   * @returns {import('./ui/MenuManager.js').default|null}
   */
  get menus() {
    return (
      /** @type {import('./ui/MenuManager.js').default|null} */ (this._services.get('menus')) ||
      this.engine?.menuManager ||
      null
    );
  }

  /**
   * String-table localization manager.
   * @returns {import('./i18n/LocalizationManager.js').default|null}
   */
  get localization() {
    return (
      /** @type {import('./i18n/LocalizationManager.js').default|null} */ (
        this._services.get('localization')
      ) ||
      this.engine?.localization ||
      null
    );
  }

  /**
   * Deterministic 3D scene picking ID allocator and picker.
   * @returns {import('./render/ScenePicker.js').default|null}
   */
  get scenePicker() {
    return (
      /** @type {import('./render/ScenePicker.js').default|null} */ (
        this._services.get('scenePicker')
      ) ||
      this.engine?.scenePicker ||
      null
    );
  }

  /**
   * Dual-buffer pixel-art VFX and screen transition overlay renderer.
   * @returns {import('./render/effects/PixelVfxOverlayRenderer.js').default|null}
   */
  get pixelVfx() {
    return (
      /** @type {import('./render/effects/PixelVfxOverlayRenderer.js').default|null} */ (
        this._services.get('pixelVfx')
      ) ||
      this.engine?.pixelVfxRenderer ||
      null
    );
  }

  /**
   * Core game data registry.
   * @returns {import('./database/index.js').default|null}
   */
  get database() {
    return (
      /** @type {import('./database/index.js').default|null} */ (this._services.get('database')) ||
      this.engine?.database ||
      null
    );
  }

  /**
   * Unit and RPG stats database.
   * @returns {import('./database/UnitDatabase.js').default|null}
   */
  get unitDatabase() {
    return (
      /** @type {import('./database/UnitDatabase.js').default|null} */ (
        this._services.get('unitDatabase')
      ) ||
      this.engine?.unitDatabase ||
      null
    );
  }

  /**
   * Reactive key-value runtime store.
   * @returns {import('./store/index.js').default|null}
   */
  get store() {
    return (
      /** @type {import('./store/index.js').default|null} */ (this._services.get('store')) ||
      this.engine?.store ||
      null
    );
  }

  /**
   * Creator/consumer identity context.
   * @returns {import('./identity/IdentityContext.js').default|null}
   */
  get identity() {
    return (
      /** @type {import('./identity/IdentityContext.js').default|null} */ (
        this._services.get('identity')
      ) ||
      this.engine?.identityContext ||
      null
    );
  }

  /**
   * Package capability and permission evaluator.
   * @returns {import('./permissions/PermissionEvaluator.js').default|null}
   */
  get permissions() {
    return (
      /** @type {import('./permissions/PermissionEvaluator.js').default|null} */ (
        this._services.get('permissions')
      ) ||
      this.engine?.permissionEvaluator ||
      null
    );
  }

  /**
   * Lazy cross-package world merger.
   * @returns {import('./scene/WorldMerger.js').default|null}
   */
  get worldMerger() {
    return (
      /** @type {import('./scene/WorldMerger.js').default|null} */ (
        this._services.get('worldMerger')
      ) ||
      this.engine?.worldMerger ||
      null
    );
  }

  /**
   * Unified content database (`ContentDatabase`) service.
   * @returns {import('./database/ContentDatabase.js').default|null}
   */
  get contentDatabase() {
    return (
      /** @type {import('./database/ContentDatabase.js').default|null} */ (
        this._services.get('contentDatabase')
      ) ||
      this.engine?.contentDatabase ||
      null
    );
  }

  /**
   * Deterministic replay recorder/player (`ReplayManager`) service.
   * @returns {import('./debug/ReplayManager.js').default|null}
   */
  get replays() {
    return (
      /** @type {import('./debug/ReplayManager.js').default|null} */ (
        this._services.get('replays')
      ) ||
      this.engine?.replayManager ||
      null
    );
  }

  /**
   * Registers a named service in the engine context container.
   * @template T
   * @param {string} name - Canonical service key.
   * @param {T} service - Subsystem or service instance to register.
   * @returns {T} The registered service instance.
   */
  registerService(name, service) {
    this._services.set(name, service);
    return service;
  }

  /**
   * Retrieves a registered service by canonical key.
   * @param {string} name - Canonical service key.
   * @returns {unknown|null} The registered service, or `null` if absent.
   */
  getService(name) {
    return this._services.get(name) ?? null;
  }

  /**
   * Returns whether a service key is currently registered.
   * @param {string} name - Canonical service key.
   * @returns {boolean} True if registered.
   */
  hasService(name) {
    return this._services.has(name);
  }

  /**
   * Lists all registered service keys in insertion order.
   * @returns {string[]} Array of registered service keys.
   */
  listServices() {
    return Array.from(this._services.keys());
  }
}

export default EngineContext;
