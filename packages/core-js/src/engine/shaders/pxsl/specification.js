/**
 * ═══════════════════════════════════════════════════════════════════════════
 *                    PXSL - PixoSpritz Shader Language
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * A user-friendly domain-specific language for WebGL shaders.
 * PXSL transpiles to standard GLSL while providing:
 *   - Simplified syntax
 *   - Built-in common operations
 *   - Automatic uniform/varying management
 *   - Human-readable effect names
 *
 * ═══════════════════════════════════════════════════════════════════════════
 *                            LANGUAGE SPECIFICATION
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * FILE EXTENSION: .pxsl
 *
 * ───────────────────────────────────────────────────────────────────────────
 * SHADER DECLARATION
 * ───────────────────────────────────────────────────────────────────────────
 *
 *   @vertex                          // Marks start of vertex shader
 *   @fragment                        // Marks start of fragment shader
 *   @shader "name"                   // Combined shader with name
 *
 * ───────────────────────────────────────────────────────────────────────────
 * VARIABLE DECLARATIONS
 * ───────────────────────────────────────────────────────────────────────────
 *
 *   input position: vec3             // Vertex attribute (in vertex shader)
 *   input normal: vec3               // Automatically creates aVertexNormal
 *   input uv: vec2                   // Texture coordinates
 *
 *   uniform modelMatrix: mat4        // Uniform from JavaScript
 *   uniform time: float              // Animation time
 *   uniform color: vec3              // Material color
 *
 *   output fragColor: vec4           // Fragment output
 *   output worldPos: vec3            // Passed to fragment shader (varying)
 *
 *   const PI = 3.14159               // Constants
 *   let temp: vec3                   // Local variable
 *
 * ───────────────────────────────────────────────────────────────────────────
 * BUILT-IN FUNCTIONS (Simplified Names)
 * ───────────────────────────────────────────────────────────────────────────
 *
 *   // Lighting
 *   diffuse(normal, lightDir)                    -> dot(normal, lightDir)
 *   specular(normal, lightDir, viewDir, power)   -> Blinn-Phong specular
 *   fresnel(normal, viewDir, power)              -> Fresnel effect
 *
 *   // Color Operations
 *   brighten(color, amount)                      -> color * (1 + amount)
 *   darken(color, amount)                        -> color * (1 - amount)
 *   saturate(color, amount)                      -> Adjust saturation
 *   contrast(color, amount)                      -> Adjust contrast
 *   tint(color, tintColor, amount)               -> Mix with tint
 *
 *   // Effects
 *   fog(color, depth, fogColor, density)         -> Apply fog
 *   glow(color, intensity)                       -> Add bloom/glow
 *   outline(uv, texture, color, width)           -> Edge detection
 *   pixelate(uv, resolution)                     -> Pixelation effect
 *
 *   // Math Helpers
 *   remap(value, inMin, inMax, outMin, outMax)   -> Remap range
 *   smoothstep(edge0, edge1, x)                  -> Smooth interpolation
 *   pulse(value, frequency)                      -> sin-based pulse
 *   noise(uv)                                    -> Simple noise
 *   fbm(uv, octaves)                             -> Fractal Brownian Motion
 *
 *   // Transforms
 *   rotateUV(uv, angle, center)                  -> Rotate UVs
 *   scaleUV(uv, scale, center)                   -> Scale UVs
 *   waveUV(uv, amplitude, frequency, time)       -> Wave distortion
 *
 *   // Pixel-Art Control
 *   snapPixel(uv, grid)                          -> Snap to logical pixel grid
 *   bayer4(pixel) / dither(value, pixel)         -> 4x4 ordered Bayer dither
 *   quantize(color, steps)                       -> Palette band quantization
 *   pixelOutline(tex, uv, texel, width, color)   -> 1px sprite outline
 *   composite(src, dst)                          -> Alpha-over composite
 *
 *   // Atmosphere & Sky
 *   skyGradient(horizon, zenith, elevation)      -> Vertical sky gradient
 *   sunDisc(viewDir, sunDir, size, softness)     -> Sun disc with corona
 *   stars(dir, density)                          -> Procedural star field
 *   heightFog(worldY, base, falloff, density)    -> Height-based fog
 *   edgeFade(uv, margin)                         -> Viewport edge fade
 *
 * ───────────────────────────────────────────────────────────────────────────
 * EFFECTS (Automatic Shader Generation)
 * ───────────────────────────────────────────────────────────────────────────
 *
 *   @effect "water" {
 *     wave: { amplitude: 0.1, frequency: 2.0 }
 *     reflection: 0.5
 *     transparency: 0.3
 *   }
 *
 *   @effect "fire" {
 *     distortion: 0.2
 *     colorGradient: [orange, red, yellow]
 *     speed: 1.5
 *   }
 *
 * ───────────────────────────────────────────────────────────────────────────
 * EXAMPLE SHADER
 * ───────────────────────────────────────────────────────────────────────────
 *
 *   @shader "glow_effect"
 *
 *   @vertex
 *   input position: vec3
 *   input uv: vec2
 *   uniform modelMatrix: mat4
 *   uniform viewMatrix: mat4
 *   uniform projectionMatrix: mat4
 *   output vUV: vec2
 *
 *   main {
 *     vUV = uv
 *     gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
 *   }
 *
 *   @fragment
 *   input vUV: vec2
 *   uniform texture: sampler2D
 *   uniform time: float
 *   uniform glowColor: vec3
 *   uniform glowIntensity: float
 *   output fragColor: vec4
 *
 *   main {
 *     let baseColor = sample(texture, vUV)
 *     let glow = pulse(time, 2.0) * glowIntensity
 *     fragColor = baseColor + vec4(glowColor * glow, 0.0)
 *   }
 *
 * ═══════════════════════════════════════════════════════════════════════════
 */

// Built-in GLSL snippets that get injected based on usage
export const PXSL_BUILTINS = {
  // ─────────────────────────────────────────────────────────────────────────
  // Lighting Functions
  // ─────────────────────────────────────────────────────────────────────────
  diffuse: `
float pxsl_diffuse(vec3 normal, vec3 lightDir) {
  return max(dot(normalize(normal), normalize(lightDir)), 0.0);
}`,

  specular: `
float pxsl_specular(vec3 normal, vec3 lightDir, vec3 viewDir, float power) {
  vec3 n = normalize(normal);
  vec3 l = normalize(lightDir);
  vec3 v = normalize(viewDir);
  vec3 h = normalize(l + v);
  return pow(max(dot(n, h), 0.0), power);
}`,

  fresnel: `
float pxsl_fresnel(vec3 normal, vec3 viewDir, float power) {
  return pow(1.0 - max(dot(normalize(normal), normalize(viewDir)), 0.0), power);
}`,

  // ─────────────────────────────────────────────────────────────────────────
  // Color Functions
  // ─────────────────────────────────────────────────────────────────────────
  brighten: `
vec3 pxsl_brighten(vec3 color, float amount) {
  return color * (1.0 + amount);
}
vec4 pxsl_brighten(vec4 color, float amount) {
  return vec4(color.rgb * (1.0 + amount), color.a);
}`,

  darken: `
vec3 pxsl_darken(vec3 color, float amount) {
  return color * (1.0 - clamp(amount, 0.0, 1.0));
}
vec4 pxsl_darken(vec4 color, float amount) {
  return vec4(color.rgb * (1.0 - clamp(amount, 0.0, 1.0)), color.a);
}`,

  saturate: `
vec3 pxsl_saturate(vec3 color, float amount) {
  float gray = dot(color, vec3(0.299, 0.587, 0.114));
  return mix(vec3(gray), color, amount);
}`,

  contrast: `
vec3 pxsl_contrast(vec3 color, float amount) {
  return (color - 0.5) * amount + 0.5;
}`,

  tint: `
vec3 pxsl_tint(vec3 color, vec3 tintColor, float amount) {
  return mix(color, color * tintColor, amount);
}`,

  // ─────────────────────────────────────────────────────────────────────────
  // Effect Functions
  // ─────────────────────────────────────────────────────────────────────────
  fog: `
vec3 pxsl_fog(vec3 color, float depth, vec3 fogColor, float density) {
  float fogFactor = 1.0 - exp(-density * depth);
  return mix(color, fogColor, clamp(fogFactor, 0.0, 1.0));
}
vec4 pxsl_fog(vec4 color, float depth, vec3 fogColor, float density) {
  float fogFactor = 1.0 - exp(-density * depth);
  return vec4(mix(color.rgb, fogColor, clamp(fogFactor, 0.0, 1.0)), color.a);
}`,

  glow: `
vec3 pxsl_glow(vec3 color, float intensity) {
  float luminance = dot(color, vec3(0.299, 0.587, 0.114));
  return color + color * luminance * intensity;
}
vec4 pxsl_glow(vec4 color, float intensity) {
  float luminance = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  return vec4(color.rgb + color.rgb * luminance * intensity, color.a);
}`,

  outline: `
vec4 pxsl_outline(vec2 uv, sampler2D tex, vec3 outlineColor, float width) {
  vec2 texelSize = vec2(1.0 / 512.0); // Adjust based on texture size
  vec4 center = texture2D(tex, uv);
  float edge = 0.0;
  edge += texture2D(tex, uv + vec2(-width, 0.0) * texelSize).a;
  edge += texture2D(tex, uv + vec2(width, 0.0) * texelSize).a;
  edge += texture2D(tex, uv + vec2(0.0, -width) * texelSize).a;
  edge += texture2D(tex, uv + vec2(0.0, width) * texelSize).a;
  edge = clamp(edge - center.a * 4.0, 0.0, 1.0);
  return mix(center, vec4(outlineColor, 1.0), edge * (1.0 - center.a));
}`,

  pixelate: `
vec2 pxsl_pixelate(vec2 uv, float resolution) {
  return floor(uv * resolution) / resolution;
}`,

  // ─────────────────────────────────────────────────────────────────────────
  // Math Helpers
  // ─────────────────────────────────────────────────────────────────────────
  remap: `
float pxsl_remap(float value, float inMin, float inMax, float outMin, float outMax) {
  return outMin + (value - inMin) * (outMax - outMin) / (inMax - inMin);
}`,

  pulse: `
float pxsl_pulse(float value, float frequency) {
  return (sin(value * frequency * 6.28318) + 1.0) * 0.5;
}`,

  noise: `
float pxsl_noise(vec2 uv) {
  return fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453);
}`,

  fbm: `
float pxsl_fbm(vec2 uv, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  float frequency = 1.0;
  for(int i = 0; i < 8; i++) {
    if(i >= octaves) break;
    value += amplitude * pxsl_noise(uv * frequency);
    amplitude *= 0.5;
    frequency *= 2.0;
  }
  return value;
}`,

  // ─────────────────────────────────────────────────────────────────────────
  // UV Transform Functions
  // ─────────────────────────────────────────────────────────────────────────
  rotateUV: `
vec2 pxsl_rotateUV(vec2 uv, float angle, vec2 center) {
  float s = sin(angle);
  float c = cos(angle);
  uv -= center;
  return vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + center;
}`,

  scaleUV: `
vec2 pxsl_scaleUV(vec2 uv, vec2 scale, vec2 center) {
  return (uv - center) * scale + center;
}`,

  waveUV: `
vec2 pxsl_waveUV(vec2 uv, float amplitude, float frequency, float time) {
  return uv + vec2(
    sin(uv.y * frequency + time) * amplitude,
    sin(uv.x * frequency + time) * amplitude
  );
}`,

  // ─────────────────────────────────────────────────────────────────────────
  // Utility Functions
  // ─────────────────────────────────────────────────────────────────────────
  linearizeDepth: `
float pxsl_linearizeDepth(float depth, float near, float far) {
  float z = depth * 2.0 - 1.0;
  return (2.0 * near * far) / (far + near - z * (far - near));
}`,

  sample: `
#define pxsl_sample(tex, uv) texture2D(tex, uv)`,

  // ─────────────────────────────────────────────────────────────────────────
  // Pixel-Art Control (SNES / PS1-era crispness)
  // ─────────────────────────────────────────────────────────────────────────

  // Snap UVs to a logical low-resolution pixel grid (e.g. 320.0 x 180.0).
  snapPixel: `
vec2 pxsl_snapPixel(vec2 uv, vec2 grid) {
  vec2 safeGrid = max(grid, vec2(1.0));
  return (floor(uv * safeGrid) + 0.5) / safeGrid;
}`,

  // 4x4 Bayer ordered-dither threshold in [0,1] for authentic retro gradients.
  // Uses pure arithmetic (no dynamic local array indexing) so it compiles in
  // both WebGL1 (GLSL ES 1.00) and WebGL2 (GLSL ES 3.00).
  bayer4: `
float pxsl_bayer4(vec2 pixel) {
  vec2 p = mod(floor(pixel), 4.0);
  float x0 = mod(p.x, 2.0);
  float y0 = mod(p.y, 2.0);
  float x1 = floor(p.x * 0.5);
  float y1 = floor(p.y * 0.5);
  float c0 = abs(x0 - y0) * 2.0 + y0;
  float c1 = abs(x1 - y1) * 2.0 + y1;
  return (c0 * 4.0 + c1 + 0.5) / 16.0;
}`,

  // Ordered-dither a scalar value against the Bayer matrix so gradients break
  // into crisp pixel-art bands instead of smooth ramps.
  dither: `
float pxsl_dither(float value, vec2 pixel) {
  return step(pxsl_bayer4(pixel), clamp(value, 0.0, 1.0));
}`,

  // Quantize a color to a fixed palette-sized step count (2-64 bands).
  quantize: `
vec3 pxsl_quantize(vec3 color, float steps) {
  float n = max(2.0, steps) - 1.0;
  return floor(color * n + 0.5) / n;
}`,

  // Apply a 1-pixel dark outline around opaque (alpha) sprite pixels.
  pixelOutline: `
vec4 pxsl_pixelOutline(sampler2D tex, vec2 uv, vec2 texel, float thickness, vec4 lineColor) {
  vec4 center = texture2D(tex, uv);
  float t = max(thickness, 1.0);
  float edge = 0.0;
  edge += texture2D(tex, uv + vec2(-t, 0.0) * texel).a;
  edge += texture2D(tex, uv + vec2( t, 0.0) * texel).a;
  edge += texture2D(tex, uv + vec2(0.0, -t) * texel).a;
  edge += texture2D(tex, uv + vec2(0.0,  t) * texel).a;
  edge = min(edge, 1.0) * (1.0 - center.a);
  return mix(center, lineColor, edge);
}`,

  // Alpha-over composite of an effect color onto a background sample.
  composite: `
vec4 pxsl_composite(vec4 src, vec4 dst) {
  return src + dst * (1.0 - src.a);
}`,

  // ─────────────────────────────────────────────────────────────────────────
  // Atmosphere & Sky
  // ─────────────────────────────────────────────────────────────────────────

  // Vertical sky gradient between horizon and zenith colors.
  skyGradient: `
vec3 pxsl_skyGradient(vec3 horizon, vec3 zenith, float elevation) {
  return mix(horizon, zenith, clamp(elevation, 0.0, 1.0));
}`,

  // Sun disc with soft corona falloff from a direction and view direction.
  sunDisc: `
float pxsl_sunDisc(vec3 viewDir, vec3 sunDir, float size, float softness) {
  float d = max(dot(normalize(viewDir), normalize(sunDir)), 0.0);
  float disc = smoothstep(1.0 - size, 1.0 - size + max(softness, 0.001), d);
  return disc;
}`,

  // Hash-based procedural star field for night skyboxes.
  stars: `
float pxsl_stars(vec3 dir, float density) {
  vec3 p = floor(dir * density);
  float h = fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  return step(0.985, h) * smoothstep(-0.1, 0.4, dir.y);
}`,

  // Atmospheric height fog that thins with elevation above the world plane.
  heightFog: `
float pxsl_heightFog(float worldY, float base, float falloff, float density) {
  float h = exp(-max(worldY - base, 0.0) * max(falloff, 0.001));
  return clamp(1.0 - exp(-density * h), 0.0, 1.0);
}`,

  // Fade an effect to transparent at the viewport edges (soft volumetric bounds).
  edgeFade: `
float pxsl_edgeFade(vec2 uv, float margin) {
  vec2 m = smoothstep(vec2(0.0), vec2(margin), uv) * smoothstep(vec2(0.0), vec2(margin), 1.0 - uv);
  return m.x * m.y;
}`,
};

// Standard precision and version headers
export const PXSL_HEADERS = {
  vertex: `precision mediump float;
precision mediump int;
`,
  fragment: `precision mediump float;
precision mediump int;
`,
};

// Type mappings for cleaner syntax
export const PXSL_TYPE_ALIASES = {
  float: 'float',
  int: 'int',
  bool: 'bool',
  vec2: 'vec2',
  vec3: 'vec3',
  vec4: 'vec4',
  mat2: 'mat2',
  mat3: 'mat3',
  mat4: 'mat4',
  sampler: 'sampler2D',
  samplerCube: 'samplerCube',
  // User-friendly aliases
  color: 'vec4',
  color3: 'vec3',
  point: 'vec3',
  point2: 'vec2',
  direction: 'vec3',
  normal: 'vec3',
  matrix: 'mat4',
  texture: 'sampler2D',
  cubemap: 'samplerCube',
};

// Standard input name mappings (what user writes -> what GLSL expects)
export const PXSL_INPUT_MAPPINGS = {
  position: 'aVertexPosition',
  normal: 'aVertexNormal',
  uv: 'aTextureCoord',
  texcoord: 'aTextureCoord',
  color: 'aVertexColor',
  tangent: 'aVertexTangent',
};

// Standard uniform name mappings
export const PXSL_UNIFORM_MAPPINGS = {
  modelMatrix: 'uModelMatrix',
  viewMatrix: 'uViewMatrix',
  projectionMatrix: 'uProjectionMatrix',
  normalMatrix: 'uNormalMatrix',
  cameraPosition: 'uCameraPosition',
  time: 'uTime',
  resolution: 'uResolution',
  // Lights are auto-handled
};

export default {
  PXSL_BUILTINS,
  PXSL_HEADERS,
  PXSL_TYPE_ALIASES,
  PXSL_INPUT_MAPPINGS,
  PXSL_UNIFORM_MAPPINGS,
};
