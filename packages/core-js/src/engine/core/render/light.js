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

/**
 * LightManager - Manages lighting in the scene, including point lights and rendering.
 */
export default class LightManager {
  /**
   * Creates an instance of LightManager.
   * Each RenderManager owns its own LightManager so lights and WebGL contexts
   * never leak across engine restarts or multiple views.
   * @param {RenderManager} renderManager - The render manager instance.
   */
  constructor(renderManager) {
    /** @type {Object.<string, PointLight>} */
    this.lights = {};
    /** @type {RenderManager} */
    this.renderManager = renderManager;
    /** @type {GLEngine} */
    this.engine = renderManager.engine;
  }

  /**
   * Adds a light source to the renderer.
   * @param {string} id - The unique identifier for the light.
   * @param {number[]} pos - The position [x, y, z].
   * @param {number[]} color - The color [r, g, b].
   * @param {number[]} [attenuation=[0.8,0.8,0.8]] - The attenuation factors.
   * @param {number[]} [direction=[1,1,1]] - The direction vector.
   * @param {number} [density=1.0] - The density.
   * @param {number[]} [scatteringCoefficients=[1,1,1]] - The scattering coefficients.
   * @param {boolean} [enabled=true] - Whether the light is enabled.
   * @returns {string} The light ID.
   */
  addLight = (
    id,
    pos,
    color,
    attenuation = [1.0, 0.25, 0.12],
    direction = [0, 0, -1],
    density = 0.8,
    scatteringCoefficients = [0.06, 0.05, 0.04],
    enabled = true,
    flicker = null
  ) => {
    const shaderProgram = this.renderManager?.shaderProgram;
    const maxLights = shaderProgram?.maxLights ?? 32;
    let index = Object.keys(this.lights).length;
    if (!this.lights[id] && index >= maxLights) return;
    let light = new PointLight(
      this.renderManager.engine,
      id,
      color,
      pos,
      attenuation,
      direction,
      density,
      scatteringCoefficients,
      enabled,
      flicker
    );
    this.lights[id] = light;
    return id;
  };

  /**
   * Updates an existing light source.
   * @param {string} id - The light ID.
   * @param {number[]} [pos] - The new position.
   * @param {number[]} [color] - The new color.
   * @param {number[]} [attenuation] - The new attenuation.
   * @param {number[]} [direction] - The new direction.
   * @param {number} [density] - The new density.
   * @param {number[]} [scatteringCoefficients] - The new scattering coefficients.
   * @param {boolean} [enabled] - Whether to enable/disable.
   */
  updateLight = (
    id,
    pos,
    color,
    attenuation,
    direction,
    density,
    scatteringCoefficients,
    enabled
  ) => {
    let light = this.lights[id];
    if (!light) return;
    if (pos) light.pos = pos;
    if (color) {
      light.baseColor = [...color];
      light.color = [...color];
    }
    if (attenuation !== undefined) light.attenuation = normalizeAttenuation(attenuation);
    if (direction) light.direction = direction;
    if (density !== undefined) light.density = density;
    if (scatteringCoefficients) light.scatteringCoefficients = scatteringCoefficients;
    if (enabled !== undefined) light.enabled = Boolean(enabled);
    this.lights[id] = light;
  };

  /**
   * Removes all lights whose IDs match the given prefix.
   * @param {string} prefix
   */
  removeByPrefix = prefix => {
    for (const key of Object.keys(this.lights)) {
      if (key.startsWith(prefix)) delete this.lights[key];
    }
  };

  /**
   * Removes a light source from the renderer.
   * @param {string} id - The light ID to remove.
   */
  removeLight = id => {
    delete this.lights[id];
  };

  /**
   * Clears all registered lights.
   */
  clear = () => {
    this.lights = {};
  };

  /**
   * Releases references on engine shutdown.
   */
  dispose = () => {
    this.lights = {};
  };

  /**
   * Updates point lighting for all lights.
   */
  tick = () => {
    let keys = Object.keys(this.lights);
    for (let i = 0; i < keys.length; i++) {
      this.lights[keys[i]].tick();
    }
  };

  /**
   * Renders lights to the scene and explicitly zeroes inactive GPU light slots.
   */
  render = () => {
    const { shaderProgram } = this.renderManager;
    const { gl } = this.engine;
    let lightUniforms = shaderProgram.uLights;

    if (!lightUniforms) return;

    const activeLights = Object.values(this.lights).filter(l => l && l.enabled);
    const activeCount = Math.min(activeLights.length, shaderProgram.maxLights ?? 32);
    if (shaderProgram.uLightCount) {
      gl.uniform1i(shaderProgram.uLightCount, activeCount);
    }
    for (let i = 0; i < (shaderProgram.maxLights ?? 32); i++) {
      if (i < activeCount) {
        activeLights[i].draw(lightUniforms[i]);
      } else if (lightUniforms[i]?.enabled) {
        gl.uniform1f(lightUniforms[i].enabled, 0.0);
      }
    }
  };

  /**
   * Sets matrix uniforms and renders lights to the frame.
   */
  setMatrixUniforms = () => {
    // update lights
    this.tick();

    // render point lights to scene
    this.render();
  };
}

/**
 * Normalize point light attenuation into a 3-element `[constant, linear, quadratic]` vector.
 * @param {number|number[]|null|undefined} atten
 * @returns {number[]}
 */
export function normalizeAttenuation(atten) {
  if (typeof atten === 'number' && Number.isFinite(atten)) {
    const a = Math.max(0.05, atten);
    return [0.5, a, a * 0.5];
  }
  if (Array.isArray(atten) && atten.length >= 3) {
    return [Number(atten[0]) || 1.0, Number(atten[1]) || 0.25, Number(atten[2]) || 0.12];
  }
  return [1.0, 0.25, 0.12];
}

/**
 * Normalize a map/zone light record from either canonical `map.schema.json`
 * (0-1 RGB color, `range`, `intensity`, `attenuation`) or legacy 0-255 RGB / `radius`
 * format into parameters accepted by `LightManager.addLight`.
 * @param {object} l
 * @returns {object}
 */
export function normalizeZoneLight(l = {}) {
  const rawColor = Array.isArray(l.color) && l.color.length >= 3 ? l.color : [1, 1, 1];
  const color = rawColor.some(v => v > 1)
    ? rawColor.slice(0, 3).map(v => Number(v) / 255)
    : rawColor.slice(0, 3).map(v => Number(v));
  let attenuation = l.attenuation;
  const reach =
    typeof l.radius === 'number' && l.radius > 0
      ? l.radius
      : typeof l.range === 'number' && l.range > 0
        ? l.range
        : null;
  if (!attenuation && reach !== null) {
    const r = Math.max(0.5, reach);
    attenuation = [1.0, 2.0 / r, 1.0 / (r * r)];
  }
  const density = l.density ?? l.intensity;
  return {
    id: l.id,
    pos: l.pos,
    color,
    attenuation,
    direction: l.direction,
    density,
    scatteringCoefficients: l.scatteringCoefficients,
    enabled: l.enabled,
    flicker: l.flicker || null,
  };
}

/**
 * PointLight - Represents a point light source in the scene.
 */
export class PointLight {
  /**
   * Creates an instance of PointLight.
   * @param {GLEngine} engine - The game engine instance.
   * @param {string} id - The light ID.
   * @param {number[]} color - The color [r, g, b].
   * @param {number[]} position - The position [x, y, z].
   * @param {number|number[]} attenuation - The attenuation factors.
   * @param {number[]} direction - The direction vector.
   * @param {number} density - The density.
   * @param {number[]} scatteringCoefficients - The scattering coefficients.
   * @param {boolean} enabled - Whether the light is enabled.
   */
  constructor(
    engine,
    id,
    color,
    position,
    attenuation,
    direction,
    density,
    scatteringCoefficients,
    enabled,
    flicker = null
  ) {
    /** @type {GLEngine} */
    this.engine = engine;
    /** @type {string} */
    this.id = id ?? 'light';
    /** @type {number[]} */
    this.baseColor = color ? [...color] : [1.0, 1.0, 1.0];
    /** @type {number[]} */
    this.color = [...this.baseColor];
    /** @type {number[]} */
    this.pos = position ?? [0.0, 0.0, 0.0];
    /** @type {number[]} */
    this.attenuation = normalizeAttenuation(attenuation);
    /** @type {number} */
    this.density = density ?? 0.8;
    /** @type {number[]} */
    this.scatteringCoefficients = Array.isArray(scatteringCoefficients)
      ? scatteringCoefficients
      : [0.06, 0.05, 0.04];
    /** @type {number[]} */
    this.direction = direction ?? [1.0, 1.0, 1.0];
    /** @type {boolean} */
    this.enabled = enabled ?? true;
    /** @type {{speed?:number, amount?:number}|null} */
    this.flicker = flicker === true ? { speed: 0.14, amount: 0.12 } : flicker;
    /** @type {number} */
    this.frame = Math.floor(Math.random() * 600);
  }

  /**
   * Updates the light (e.g., for organic warm flicker effects).
   */
  tick = () => {
    this.frame++;
    if (this.flicker && this.baseColor) {
      const speed = Number(this.flicker.speed) || 0.14;
      const amount = Number(this.flicker.amount) || 0.12;
      const wave =
        Math.sin(this.frame * speed) * 0.6 + Math.sin(this.frame * speed * 2.37 + 1.4) * 0.4;
      const mod = Math.max(0.4, 1.0 + wave * amount);
      this.color[0] = this.baseColor[0] * mod;
      this.color[1] = this.baseColor[1] * mod;
      this.color[2] = this.baseColor[2] * mod;
    }
  };

  /**
   * Draws the light to the scene.
   * @param {Object} lightUniforms - The light uniforms object.
   */
  draw = lightUniforms => {
    const { gl } = this.engine;
    gl.uniform1f(lightUniforms.enabled, this.enabled);
    gl.uniform3fv(lightUniforms.position, this.pos);
    gl.uniform3fv(lightUniforms.color, this.color);
    gl.uniform3fv(lightUniforms.attenuation, this.attenuation);

    // Set new uniforms for volumetric lighting
    gl.uniform3fv(lightUniforms.direction, this.direction);
    gl.uniform3fv(lightUniforms.scatteringCoefficients, this.scatteringCoefficients);
    gl.uniform1f(lightUniforms.density, this.density);
  };
}
