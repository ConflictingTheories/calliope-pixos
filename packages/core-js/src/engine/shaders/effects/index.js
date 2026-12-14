/*                                                 *\
 ** ----------------------------------------------- **
 **          Calliope - Pixos Game Engine           **
 ** ----------------------------------------------- **
 **  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
 **                                                 **
 ** PixoSpritz Dual License - see LICENSE.          **
 ** Free for education, non-commercial use, and     **
 ** individual non-profit artists (CC-BY-NC-SA-4.0) **
 ** Commercial use requires a purchased license.    **
 ** ----------------------------------------------- **
 *                                                 */

/**
 * Effect Shader Library - Post-processing visual effects
 *
 * Each effect exports a vertex shader (vs) and fragment shader (fs)
 * for use with the post-processing pipeline.
 */

// Common vertex shader for all post-processing effects
export const commonVS = `
  attribute vec2 aPosition;
  varying vec2 vUV;
  void main() {
      vUV = (aPosition + 1.0) * 0.5;
      gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

/**
 * CRT Monitor Effect
 * Simulates a retro CRT monitor with curvature, scanlines, and color bleeding
 */
export const crt = {
  vs: commonVS,
  defaults: { uCurvature: 0.1, uScanlines: 0.5, uVignette: 0.3 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uCurvature;    // 0-1, barrel distortion amount
    uniform float uScanlines;    // 0-1, scanline intensity
    uniform float uVignette;     // 0-1, vignette intensity
    
    vec2 curveUV(vec2 uv) {
        uv = uv * 2.0 - 1.0;
        vec2 offset = abs(uv.yx) / vec2(6.0, 4.0);
        uv = uv + uv * offset * offset * uCurvature;
        uv = uv * 0.5 + 0.5;
        return uv;
    }
    
    void main() {
        vec2 uv = curveUV(vUV);
        
        // Check if outside screen bounds (black out)
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
        
        // Sample with slight RGB offset for color bleeding
        float offset = 0.001;
        float r = texture2D(uTexture, uv + vec2(offset, 0.0)).r;
        float g = texture2D(uTexture, uv).g;
        float b = texture2D(uTexture, uv - vec2(offset, 0.0)).b;
        vec3 color = vec3(r, g, b);
        
        // Scanlines
        float scanline = sin(uv.y * uResolution.y * 2.0) * 0.5 + 0.5;
        color *= 1.0 - uScanlines * (1.0 - scanline) * 0.3;
        
        // Vignette
        float dist = length(vUV - 0.5);
        color *= 1.0 - uVignette * dist * dist * 2.0;
        
        // Slight flicker
        color *= 0.98 + 0.02 * sin(uTime * 60.0);
        
        gl_FragColor = vec4(color, 1.0);
    }
  `,
};

/**
 * Bloom/Glow Effect
 * Adds a glow to bright areas of the image
 */
export const bloom = {
  vs: commonVS,
  defaults: { uThreshold: 0.78, uIntensity: 0.28, uRadius: 1.8 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uThreshold;  // Brightness threshold for bloom
    uniform float uIntensity;  // Bloom intensity
    uniform float uRadius;     // Blur radius
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        vec3 bloomAccum = vec3(0.0);
        float weightSum = 0.0;
        vec2 safeRes = max(vec2(1.0), uResolution);

        // Soft Gaussian-weighted bloom kernel to avoid flat square halos
        for (int x = -4; x <= 4; x++) {
            for (int y = -4; y <= 4; y++) {
                float d2 = float(x * x + y * y);
                float weight = exp(-d2 * 0.12);
                vec2 offset = vec2(float(x), float(y)) * uRadius / safeRes;
                vec4 tap = texture2D(uTexture, clamp(vUV + offset, 0.0, 1.0));

                float brightness = dot(tap.rgb, vec3(0.2126, 0.7152, 0.0722));
                if (brightness > uThreshold) {
                    bloomAccum += tap.rgb * (brightness - uThreshold) * weight;
                }
                weightSum += weight;
            }
        }

        bloomAccum /= max(0.0001, weightSum);

        gl_FragColor = vec4(color.rgb + bloomAccum * uIntensity * 2.5, color.a);
    }
  `,
};

/**
 * Scanlines Effect
 * Adds horizontal scanlines overlay
 */
export const scanlines = {
  vs: commonVS,
  defaults: { uIntensity: 0.25, uCount: 240.0, uSpeed: 0.05 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uIntensity;  // 0-1
    uniform float uCount;      // Number of scanlines
    uniform float uSpeed;      // Scroll speed
    uniform float uTime;
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        // Moving scanlines
        float y = vUV.y + uTime * uSpeed;
        float scanline = sin(y * uCount * 3.14159) * 0.5 + 0.5;
        
        // Apply scanline darkening
        color.rgb *= 1.0 - uIntensity * (1.0 - scanline);
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Chromatic Aberration Effect
 * Color channel separation for a distorted look
 */
export const chromaticAberration = {
  vs: commonVS,
  defaults: { uAmount: 0.005, uDirection: [0.0, 0.0] },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uAmount;     // Separation amount
    uniform vec2 uDirection;   // Direction of separation
    
    void main() {
        vec2 delta = vUV - 0.5;
        float dist = length(delta);
        vec2 safeDir = dist > 0.0001 ? delta / dist : vec2(0.0);
        vec2 dir = length(uDirection) > 0.0001 ? normalize(uDirection) * length(safeDir) : safeDir;

        // Stronger effect towards edges
        float offset = uAmount * dist * dist;

        float r = texture2D(uTexture, clamp(vUV + dir * offset, 0.0, 1.0)).r;
        float g = texture2D(uTexture, vUV).g;
        float b = texture2D(uTexture, clamp(vUV - dir * offset, 0.0, 1.0)).b;

        gl_FragColor = vec4(r, g, b, 1.0);
    }
  `,
};

/**
 * Posterize Effect
 * Reduces color palette for a stylized look
 */
export const posterize = {
  vs: commonVS,
  defaults: { uLevels: 6.0 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uLevels;  // Number of color levels (2-16)
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        // Quantize each channel
        float levels = max(2.0, uLevels);
        color.rgb = floor(color.rgb * levels) / (levels - 1.0);
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Grayscale Effect
 * Converts image to black and white
 */
export const grayscale = {
  vs: commonVS,
  defaults: { uIntensity: 0.8 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uIntensity;  // 0-1, blend with original
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        // Luminance-weighted grayscale
        float gray = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 grayColor = vec3(gray);
        
        // Blend with original
        color.rgb = mix(color.rgb, grayColor, uIntensity);
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Sepia Effect
 * Vintage brown-tinted effect
 */
export const sepia = {
  vs: commonVS,
  defaults: { uIntensity: 0.8 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uIntensity;  // 0-1
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        // Sepia matrix
        vec3 sepia;
        sepia.r = dot(color.rgb, vec3(0.393, 0.769, 0.189));
        sepia.g = dot(color.rgb, vec3(0.349, 0.686, 0.168));
        sepia.b = dot(color.rgb, vec3(0.272, 0.534, 0.131));
        
        color.rgb = mix(color.rgb, sepia, uIntensity);
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Thermal/Heat Vision Effect
 * False color heat map effect
 */
export const thermal = {
  vs: commonVS,
  defaults: { uIntensity: 0.8 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uIntensity;  // 0-1
    
    vec3 heatmap(float t) {
        // Cold (blue) -> warm (red) -> hot (white)
        vec3 cold = vec3(0.0, 0.0, 1.0);
        vec3 warm = vec3(1.0, 1.0, 0.0);
        vec3 hot = vec3(1.0, 0.0, 0.0);
        vec3 white = vec3(1.0, 1.0, 1.0);
        
        if (t < 0.33) {
            return mix(cold, warm, t * 3.0);
        } else if (t < 0.66) {
            return mix(warm, hot, (t - 0.33) * 3.0);
        } else {
            return mix(hot, white, (t - 0.66) * 3.0);
        }
    }
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        // Calculate brightness as "heat"
        float heat = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 thermal = heatmap(heat);
        
        color.rgb = mix(color.rgb, thermal, uIntensity);
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Displacement/Wave Effect
 * Water ripple or wave distortion
 */
export const displacement = {
  vs: commonVS,
  defaults: { uAmplitude: 0.015, uFrequency: 18.0, uSpeed: 2.0, uWaveType: 0 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uTime;
    uniform float uAmplitude;    // Wave height
    uniform float uFrequency;    // Wave frequency
    uniform float uSpeed;        // Wave speed
    uniform int uWaveType;       // 0=horizontal, 1=vertical, 2=radial
    
    void main() {
        vec2 uv = vUV;
        
        float wave;
        if (uWaveType == 0) {
            // Horizontal waves
            wave = sin(uv.y * uFrequency + uTime * uSpeed) * uAmplitude;
            uv.x += wave;
        } else if (uWaveType == 1) {
            // Vertical waves
            wave = sin(uv.x * uFrequency + uTime * uSpeed) * uAmplitude;
            uv.y += wave;
        } else {
            // Radial waves (guard screen center zero-length vector)
            vec2 delta = uv - 0.5;
            float dist = length(delta);
            vec2 radialDir = dist > 0.0001 ? delta / dist : vec2(0.0);
            wave = sin(dist * uFrequency - uTime * uSpeed) * uAmplitude;
            uv += radialDir * wave * 0.1;
        }
        
        gl_FragColor = texture2D(uTexture, uv);
    }
  `,
};

/**
 * Vignette Effect
 * Darkens edges of screen
 */
export const vignette = {
  vs: commonVS,
  defaults: { uIntensity: 0.24, uSoftness: 0.65 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uIntensity;  // 0-1
    uniform float uSoftness;   // Edge softness
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        float dist = length(vUV - 0.5);
        float vignette = smoothstep(0.5, 0.5 - uSoftness, dist);
        
        color.rgb *= mix(1.0, vignette, uIntensity);
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Pixelate Effect
 * Reduces resolution for retro look
 */
export const pixelate = {
  vs: commonVS,
  defaults: { uPixelSize: 4.0 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uPixelSize;  // Size of pixels
    
    void main() {
        float pxSize = max(1.0, uPixelSize);
        vec2 safeRes = max(vec2(1.0), uResolution);
        vec2 pixelatedUV = floor(vUV * safeRes / pxSize) * pxSize / safeRes;
        gl_FragColor = texture2D(uTexture, pixelatedUV);
    }
  `,
};

/**
 * Film Grain Effect
 * Adds noise for a filmic look
 */
export const filmGrain = {
  vs: commonVS,
  defaults: { uIntensity: 0.35 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uTime;
    uniform float uIntensity;  // 0-1
    
    float random(vec2 co) {
        return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }
    
    void main() {
        vec4 color = texture2D(uTexture, vUV);
        
        // Generate noise
        float noise = random(vUV + fract(uTime));
        noise = noise * 2.0 - 1.0;
        
        // Apply grain
        color.rgb += noise * uIntensity * 0.1;
        
        gl_FragColor = color;
    }
  `,
};

/**
 * Focal Shift / 2.5HD Tilt-Shift Depth of Field Effect
 * Blurs the foreground and background around a configurable focal band with soft bokeh boost
 */
export const focalShift = {
  vs: commonVS,
  defaults: {
    uFocusY: 0.5,
    uFocusRange: 0.22,
    uBlurAmount: 1.6,
    uBokehBoost: 0.45,
    uTiltAngle: 0.0,
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uFocusY;       // 0-1 vertical focal center (0.5 = center)
    uniform float uFocusRange;   // 0-0.5 half-width of sharp focal band
    uniform float uBlurAmount;   // Blur radius multiplier (0-4)
    uniform float uBokehBoost;   // Highlights boost in blurred regions (0-1)
    uniform float uTiltAngle;    // Slight focal plane tilt in radians

    void main() {
        vec2 safeRes = max(vec2(1.0), uResolution);
        vec2 centered = vUV - vec2(0.5, uFocusY);
        float c = cos(uTiltAngle);
        float s = sin(uTiltAngle);
        float planeDist = abs(centered.x * s + centered.y * c);
        float coc = smoothstep(uFocusRange, uFocusRange + 0.28, planeDist);

        vec4 base = texture2D(uTexture, vUV);
        if (coc < 0.01 || uBlurAmount <= 0.01) {
            gl_FragColor = base;
            return;
        }

        vec3 accum = vec3(0.0);
        float weightSum = 0.0;
        float radius = coc * uBlurAmount * 2.2;

        // 13-tap disc/bokeh kernel
        for (int x = -2; x <= 2; x++) {
            for (int y = -2; y <= 2; y++) {
                float d2 = float(x * x + y * y);
                if (d2 > 5.0) continue;
                vec2 offset = vec2(float(x), float(y)) * radius / safeRes;
                vec3 tap = texture2D(uTexture, clamp(vUV + offset, 0.0, 1.0)).rgb;
                float lum = dot(tap, vec3(0.2126, 0.7152, 0.0722));
                float w = exp(-d2 * 0.22) * (1.0 + uBokehBoost * smoothstep(0.65, 1.0, lum) * 1.6);
                accum += tap * w;
                weightSum += w;
            }
        }

        vec3 blurred = accum / max(0.0001, weightSum);
        gl_FragColor = vec4(mix(base.rgb, blurred, coc), base.a);
    }
  `,
};

/**
 * Radial / Zoom Speed-Lines Blur Effect
 * Dramatic anime / Disgaea-style impact zoom blur radiating from a focus point
 */
export const radialBlur = {
  vs: commonVS,
  defaults: { uCenter: [0.5, 0.5], uStrength: 0.06, uEdgeDarken: 0.35 },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uCenter;       // Normalized focus point (0.5, 0.5)
    uniform float uStrength;    // Blur streak strength (0-0.15)
    uniform float uEdgeDarken;  // Dramatic peripheral darkening (0-1)

    void main() {
        vec2 dir = vUV - uCenter;
        float dist = length(dir);
        vec3 accum = vec3(0.0);
        float weightSum = 0.0;

        for (int i = 0; i < 8; i++) {
            float t = float(i) / 7.0;
            float w = 1.0 - t * 0.65;
            vec2 sampleUV = clamp(vUV - dir * uStrength * t, 0.0, 1.0);
            accum += texture2D(uTexture, sampleUV).rgb * w;
            weightSum += w;
        }

        vec3 color = accum / max(0.0001, weightSum);
        color *= 1.0 - uEdgeDarken * smoothstep(0.25, 0.85, dist);
        gl_FragColor = vec4(color, 1.0);
    }
  `,
};

/**
 * Color Grading & Impact Flash Effect
 * Atmospheric tinting, exposure, contrast, saturation, and dramatic screen flashes
 */
export const colorGrade = {
  vs: commonVS,
  defaults: {
    uTint: [1.0, 1.0, 1.0],
    uExposure: 1.0,
    uContrast: 1.0,
    uSaturation: 1.0,
    uFlash: 0.0,
    uFlashColor: [1.0, 1.0, 1.0],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec3 uTint;         // RGB tint multiplier (1,1,1 = neutral)
    uniform float uExposure;    // Exposure multiplier (1.0 = neutral)
    uniform float uContrast;    // Contrast multiplier (1.0 = neutral)
    uniform float uSaturation;  // Saturation multiplier (1.0 = neutral)
    uniform float uFlash;       // Flash blend amount (0-1)
    uniform vec3 uFlashColor;   // Flash RGB color

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 color = base.rgb * uTint * uExposure;
        color = (color - 0.5) * uContrast + 0.5;
        float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(lum), color, uSaturation);
        color = mix(color, uFlashColor, clamp(uFlash, 0.0, 1.0));
        gl_FragColor = vec4(clamp(color, 0.0, 1.0), base.a);
    }
  `,
};

/**
 * Get all available effects
 */
export const effects = {
  crt,
  bloom,
  scanlines,
  chromaticAberration,
  posterize,
  grayscale,
  sepia,
  thermal,
  displacement,
  vignette,
  pixelate,
  filmGrain,
  focalShift,
  radialBlur,
  colorGrade,
};

/** Canonical list of built-in post-processing effect names. */
export const EFFECT_NAMES = Object.freeze(Object.keys(effects));

/**
 * Returns a shallow copy of the default uniform values for a built-in effect.
 * @param {string} id
 * @returns {Record<string, number|number[]>}
 */
export function getEffectDefaults(id) {
  const def = effects[id]?.defaults;
  if (!def) return {};
  const out = {};
  for (const [k, v] of Object.entries(def)) {
    out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

export default effects;
