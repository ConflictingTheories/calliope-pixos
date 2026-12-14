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

  get world() {
    return this.engine?.spritz?.world || this.engine?.world || null;
  }

  get renderer() {
    return this.engine?.renderManager || null;
  }

  get audio() {
    return this.engine?.audioSystem || null;
  }

  get input() {
    return this.engine?.inputManager || null;
  }

  get flags() {
    return this.engine?.stateRegistry || null;
  }

  get modes() {
    return this.engine?.modeManager || null;
  }

  get events() {
    return this.engine?.eventSystem || this.engine?._callbackManager || null;
  }

  get cutscenes() {
    return this.engine?.cutsceneManager || null;
  }

  get physics() {
    return this.engine?.physicsManager || null;
  }

  get saves() {
    return this.engine?.saveManager || null;
  }

  get network() {
    return this.engine?.networkManager || null;
  }

  get avatars() {
    return this.engine?.avatarBundleManager || null;
  }

  get ui() {
    return this.engine?.uiManager || null;
  }

  get menus() {
    return this.engine?.menuManager || null;
  }

  get localization() {
    return this.engine?.localization || null;
  }

  registerService(name, service) {
    this._services.set(name, service);
    return service;
  }

  getService(name) {
    return this._services.get(name) ?? null;
  }
}

export default EngineContext;
