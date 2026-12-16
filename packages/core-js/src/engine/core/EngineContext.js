/**
 * Explicit EngineContext service container replacing implicit `window.__pixos*`
 * global lookups across PixoSpritz subsystems and scripting bindings.
 */
export class EngineContext {
  /**
   * @param {import('./index.js').default} engine
   */
  constructor(engine) {
    this.engine = engine;
    /** @type {Map<string, any>} */
    this._services = new Map();
  }

  /**
   * Handles world.
   * @returns {*}
   */
  get world() {
    return this.engine?.spritz?.world || this.engine?.world || null;
  }

  /**
   * Handles renderer.
   * @returns {*}
   */
  get renderer() {
    return this.engine?.renderManager || null;
  }

  /**
   * Handles audio.
   * @returns {*}
   */
  get audio() {
    return this.engine?.audioSystem || null;
  }

  /**
   * Handles input.
   * @returns {*}
   */
  get input() {
    return this.engine?.inputManager || null;
  }

  /**
   * Handles flags.
   * @returns {*}
   */
  get flags() {
    return this.engine?.stateRegistry || null;
  }

  /**
   * Handles modes.
   * @returns {*}
   */
  get modes() {
    return this.engine?.modeManager || null;
  }

  /**
   * Handles events.
   * @returns {*}
   */
  get events() {
    return this.engine?.eventSystem || this.engine?._callbackManager || null;
  }

  /**
   * Handles cutscenes.
   * @returns {*}
   */
  get cutscenes() {
    return this.engine?.cutsceneManager || null;
  }

  /**
   * Handles physics.
   * @returns {*}
   */
  get physics() {
    return this.engine?.physicsManager || null;
  }

  /**
   * Handles saves.
   * @returns {*}
   */
  get saves() {
    return this.engine?.saveManager || null;
  }

  /**
   * Handles network.
   * @returns {*}
   */
  get network() {
    return this.engine?.networkManager || null;
  }

  /**
   * Handles avatars.
   * @returns {*}
   */
  get avatars() {
    return this.engine?.avatarBundleManager || null;
  }

  /**
   * Handles UI.
   * @returns {*}
   */
  get ui() {
    return this.engine?.uiManager || null;
  }

  /**
   * Handles menus.
   * @returns {*}
   */
  get menus() {
    return this.engine?.menuManager || null;
  }

  /**
   * Handles localization.
   * @returns {*}
   */
  get localization() {
    return this.engine?.localization || null;
  }

  /**
   * Registers service.
   * @param {string} name - Name.
   * @param {*} service - Service.
   * @returns {*}
   */
  registerService(name, service) {
    this._services.set(name, service);
    return service;
  }

  /**
   * Gets service.
   * @param {string} name - Name.
   * @returns {null}
   */
  getService(name) {
    return this._services.get(name) ?? null;
  }
}

export default EngineContext;
