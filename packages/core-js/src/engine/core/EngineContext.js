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
   * @returns {null}
   */
  get world() {
    return this.engine?.spritz?.world || this.engine?.world || null;
  }

  /**
   * Handles renderer.
   * @returns {null}
   */
  get renderer() {
    return this.engine?.renderManager || null;
  }

  /**
   * Handles audio.
   * @returns {null}
   */
  get audio() {
    return this.engine?.audioSystem || null;
  }

  /**
   * Handles input.
   * @returns {null}
   */
  get input() {
    return this.engine?.inputManager || null;
  }

  /**
   * Handles flags.
   * @returns {null}
   */
  get flags() {
    return this.engine?.stateRegistry || null;
  }

  /**
   * Handles modes.
   * @returns {null}
   */
  get modes() {
    return this.engine?.modeManager || null;
  }

  /**
   * Handles events.
   * @returns {null}
   */
  get events() {
    return this.engine?.eventSystem || this.engine?._callbackManager || null;
  }

  /**
   * Handles cutscenes.
   * @returns {null}
   */
  get cutscenes() {
    return this.engine?.cutsceneManager || null;
  }

  /**
   * Handles physics.
   * @returns {null}
   */
  get physics() {
    return this.engine?.physicsManager || null;
  }

  /**
   * Handles saves.
   * @returns {null}
   */
  get saves() {
    return this.engine?.saveManager || null;
  }

  /**
   * Handles network.
   * @returns {null}
   */
  get network() {
    return this.engine?.networkManager || null;
  }

  /**
   * Handles avatars.
   * @returns {null}
   */
  get avatars() {
    return this.engine?.avatarBundleManager || null;
  }

  /**
   * Handles UI.
   * @returns {null}
   */
  get ui() {
    return this.engine?.uiManager || null;
  }

  /**
   * Handles menus.
   * @returns {null}
   */
  get menus() {
    return this.engine?.menuManager || null;
  }

  /**
   * Handles localization.
   * @returns {null}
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
