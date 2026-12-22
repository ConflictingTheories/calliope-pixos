/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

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
  defaults: { uThreshold: 0.95, uIntensity: 0.24, uRadius: 1.6 },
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
 * Focal Shift / 2.5HD Depth of Field Effect
 * Supports both classic tilt-shift focal band (uUseDepth = 0) and true
 * depth-buffer Circle-of-Confusion DoF (uUseDepth = 1 when uHasDepthTexture = 1).
 */
export const focalShift = {
  vs: commonVS,
  defaults: {
    uFocusY: 0.5,
    uFocusRange: 0.22,
    uBlurAmount: 1.6,
    uBokehBoost: 0.55,
    uTiltAngle: 0.0,
    uCameraPitch: 0.72,
    uPitchCoupling: 0.35,
    uUseDepth: 0.0,
    uFocusDistance: 18.0,
    uFocusDepthRange: 6.0,
    uMaxSamples: 24.0,
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uDepthTexture;
    uniform vec2 uResolution;
    uniform float uHasDepthTexture;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uFocusY;          // 0-1 vertical focal center (0.5 = center)
    uniform float uFocusRange;      // 0-0.5 half-width of sharp focal band
    uniform float uBlurAmount;      // Blur radius multiplier (0-4)
    uniform float uBokehBoost;      // Highlights boost in blurred regions (0-1)
    uniform float uTiltAngle;       // Slight focal plane tilt in radians
    uniform float uCameraPitch;     // Camera elevation pitch in radians (couples miniature band)
    uniform float uPitchCoupling;   // Strength of camera-pitch miniature tilt-shift coupling (0-1)
    uniform float uUseDepth;        // 1.0 = depth-buffer DoF when depth texture is available
    uniform float uFocusDistance;   // World-space focus distance for depth DoF
    uniform float uFocusDepthRange; // Sharp depth range around uFocusDistance
    uniform float uMaxSamples;      // Adaptive sample count (8 mobile / 16 balanced / 24 high)

    float linearizeDepth(float depth) {
        float nearP = uCameraNear > 0.001 ? uCameraNear : 0.5;
        float farP = uCameraFar > nearP + 0.1 ? uCameraFar : 160.0;
        float z = depth * 2.0 - 1.0;
        return (2.0 * nearP * farP) / (farP + nearP - z * (farP - nearP));
    }

    // Precomputed 24-tap Golden-Angle Vogel-Disc offsets (eliminates sqrt/cos/sin per pixel)
    vec2 vogelOffset(int i) {
        if (i == 0) return vec2(0.144338, 0.000000);
        if (i == 1) return vec2(-0.184344, 0.168865);
        if (i == 2) return vec2(0.028191, -0.321459);
        if (i == 3) return vec2(0.246469, 0.291696);
        if (i == 4) return vec2(-0.427254, -0.070671);
        if (i == 5) return vec2(0.369381, -0.304569);
        if (i == 6) return vec2(-0.088463, 0.511997);
        if (i == 7) return vec2(-0.325782, -0.454275);
        if (i == 8) return vec2(0.587778, 0.092817);
        if (i == 9) return vec2(-0.491015, 0.393550);
        if (i == 10) return vec2(0.118054, -0.651203);
        if (i == 11) return vec2(0.388346, 0.571880);
        if (i == 12) return vec2(-0.713561, -0.112841);
        if (i == 13) return vec2(0.606224, -0.440445);
        if (i == 14) return vec2(-0.141918, 0.764716);
        if (i == 15) return vec2(-0.443741, -0.671099);
        if (i == 16) return vec2(0.819484, 0.130198);
        if (i == 17) return vec2(-0.697994, 0.491119);
        if (i == 18) return vec2(0.163110, -0.861731);
        if (i == 19) return vec2(0.493982, 0.753827);
        if (i == 20) return vec2(-0.912533, -0.144943);
        if (i == 21) return vec2(0.778842, -0.537039);
        if (i == 22) return vec2(-0.181841, 0.946706);
        return vec2(-0.539660, -0.829972);
    }

    void main() {
        vec2 safeRes = max(vec2(1.0), uResolution);
        float coc = 0.0;

        if (uUseDepth > 0.5 && uHasDepthTexture > 0.5) {
            float rawDepth = texture2D(uDepthTexture, vUV).r;
            float linDepth = linearizeDepth(rawDepth);
            float distFromFocus = abs(linDepth - max(0.5, uFocusDistance));
            float sharpRange = max(0.25, uFocusDepthRange);
            coc = smoothstep(sharpRange * 0.75, sharpRange * 2.2, distFromFocus);
        } else {
            // Couple miniature tilt-shift focus band to camera pitch: steeper pitch narrows the sharp band
            float pitchFactor = clamp((uCameraPitch - 0.35) / 1.1, 0.0, 1.0) * clamp(uPitchCoupling, 0.0, 1.0);
            float effectiveFocusY = clamp(uFocusY - pitchFactor * 0.06, 0.15, 0.85);
            float effectiveRange = max(0.06, uFocusRange * (1.0 - pitchFactor * 0.35));
            vec2 centered = vUV - vec2(0.5, effectiveFocusY);
            float c = cos(uTiltAngle);
            float s = sin(uTiltAngle);
            float planeDist = abs(centered.x * s + centered.y * c);
            coc = smoothstep(effectiveRange * 0.85, effectiveRange + 0.24, planeDist);
        }

        vec4 base = texture2D(uTexture, vUV);
        if (coc < 0.01 || uBlurAmount <= 0.01) {
            gl_FragColor = base;
            return;
        }

        float resScale = max(1.0, safeRes.y / 540.0);
        float radiusPx = min(coc * max(0.0, uBlurAmount) * 7.5 * resScale, 36.0 * resScale);
        if (radiusPx < 0.25) {
            gl_FragColor = base;
            return;
        }
        vec2 radiusUV = radiusPx / safeRes;
        int maxTaps = int(clamp(uMaxSamples, 4.0, 24.0));
        vec3 accum = base.rgb;
        float weightSum = 1.0;

        for (int i = 0; i < 24; i++) {
            if (i >= maxTaps) break;
            vec2 offset = vogelOffset(i) * radiusUV;
            vec3 tap = texture2D(uTexture, clamp(vUV + offset, 0.0, 1.0)).rgb;
            float lum = dot(tap, vec3(0.2126, 0.7152, 0.0722));
            float hi = smoothstep(0.55, 1.35, lum);
            float w = 1.0 + uBokehBoost * hi * hi * 3.5;
            accum += tap * w;
            weightSum += w;
        }

        vec3 blurred = accum / max(0.0001, weightSum);
        float edgeBlend = smoothstep(0.0, 0.15, coc);
        gl_FragColor = vec4(mix(base.rgb, blurred, edgeBlend), base.a);
    }
  `,
};

/**
 * Radial / Zoom Speed-Lines Blur Effect
 * Dramatic radial impact zoom blur radiating from a focus point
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
 * Filmic HDR Tone Mapping Effect (ACES / AgX / Reinhard)
 * Maps linear HDR radiance into display range with optional color grading.
 */
export const toneMap = {
  vs: commonVS,
  defaults: {
    uMode: 0, // 0 = ACES Filmic, 1 = AgX, 2 = Reinhard
    uExposure: 1.0,
    uGamma: 1.0,
    uContrast: 1.0,
    uSaturation: 1.0,
    uTint: [1.0, 1.0, 1.0],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform int uMode;
    uniform float uExposure;
    uniform float uGamma;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uTint;

    vec3 acesFilmic(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 agxDefaultContrastApprox(vec3 x) {
        vec3 x2 = x * x;
        vec3 x4 = x2 * x2;
        return + 15.5     * x4 * x2
               - 40.14    * x4 * x
               + 31.96    * x4
               - 6.868    * x2 * x
               + 0.4298   * x2
               + 0.1191   * x
               - 0.00232;
    }

    vec3 agxToneMap(vec3 val) {
        const mat3 agxMat = mat3(
            0.842479062253094, 0.0423282422610123, 0.0423756549057051,
            0.0784335999999992, 0.878468636469772, 0.0784336,
            0.0792237451477643, 0.0791661274605434, 0.879142973793104
        );
        const mat3 agxMatInv = mat3(
            1.19687900512017, -0.0528968517574562, -0.0529716355144438,
            -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
            -0.0990297440797205, -0.0989611768448433, 1.15107367264116
        );
        const float minEv = -12.47393;
        const float maxEv = 4.026069;
        vec3 v = agxMat * max(val, vec3(1e-6));
        v = clamp(log2(v), minEv, maxEv);
        v = (v - minEv) / (maxEv - minEv);
        v = agxDefaultContrastApprox(v);
        v = agxMatInv * v;
        return clamp(v, 0.0, 1.0);
    }

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 color = max(vec3(0.0), base.rgb) * max(0.01, uExposure);

        if (uMode == 1) {
            color = agxToneMap(color);
        } else if (uMode == 2) {
            color = color / (vec3(1.0) + color);
        } else {
            color = acesFilmic(color * 0.82);
        }

        color *= uTint;
        color = (color - 0.5) * uContrast + 0.5;
        float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color = mix(vec3(lum), color, uSaturation);
        color = clamp(color, 0.0, 1.0);

        float safeGamma = max(0.2, uGamma);
        if (abs(safeGamma - 1.0) > 0.001) {
            color = pow(color, vec3(1.0 / safeGamma));
        }

        gl_FragColor = vec4(color, base.a);
    }
  `,
};

/**
 * FXAA Anti-Aliasing Effect
 * Lightweight luma-based edge smoothing for crisp 3D geometry and sprite silhouettes.
 */
export const fxaa = {
  vs: commonVS,
  defaults: {
    uSubpix: 0.75,
    uEdgeThreshold: 0.125,
    uEdgeThresholdMin: 0.0312,
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uResolution;
    uniform float uSubpix;
    uniform float uEdgeThreshold;
    uniform float uEdgeThresholdMin;

    float luma(vec3 rgb) {
        return dot(rgb, vec3(0.299, 0.587, 0.114));
    }

    void main() {
        vec2 texel = 1.0 / max(vec2(1.0), uResolution);
        vec4 centerSample = texture2D(uTexture, vUV);
        vec3 rgbM = centerSample.rgb;

        vec3 rgbNW = texture2D(uTexture, vUV + vec2(-1.0, -1.0) * texel).rgb;
        vec3 rgbNE = texture2D(uTexture, vUV + vec2( 1.0, -1.0) * texel).rgb;
        vec3 rgbSW = texture2D(uTexture, vUV + vec2(-1.0,  1.0) * texel).rgb;
        vec3 rgbSE = texture2D(uTexture, vUV + vec2( 1.0,  1.0) * texel).rgb;

        float lumaM  = luma(rgbM);
        float lumaNW = luma(rgbNW);
        float lumaNE = luma(rgbNE);
        float lumaSW = luma(rgbSW);
        float lumaSE = luma(rgbSE);

        float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
        float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
        float lumaRange = lumaMax - lumaMin;

        if (lumaRange < max(uEdgeThresholdMin, lumaMax * uEdgeThreshold)) {
            gl_FragColor = centerSample;
            return;
        }

        vec2 dir;
        dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
        dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

        float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.25 * (1.0 / 8.0), 1.0 / 128.0);
        float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
        dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * texel;

        vec3 rgbA = 0.5 * (
            texture2D(uTexture, clamp(vUV + dir * (1.0 / 3.0 - 0.5), 0.0, 1.0)).rgb +
            texture2D(uTexture, clamp(vUV + dir * (2.0 / 3.0 - 0.5), 0.0, 1.0)).rgb
        );
        vec3 rgbB = rgbA * 0.5 + 0.25 * (
            texture2D(uTexture, clamp(vUV + dir * -0.5, 0.0, 1.0)).rgb +
            texture2D(uTexture, clamp(vUV + dir *  0.5, 0.0, 1.0)).rgb
        );

        float lumaB = luma(rgbB);
        vec3 result = (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
        gl_FragColor = vec4(mix(rgbM, result, clamp(uSubpix, 0.0, 1.0)), centerSample.a);
    }
  `,
};

/**
 * Volumetric Screen-Space Light Shafts (God Rays)
 * Radial occlusion-aware light shafts with optional depth-buffer sky masking.
 */
export const lightShafts = {
  vs: commonVS,
  defaults: {
    uLightScreenPos: [0.75, 0.85],
    uDensity: 0.85,
    uWeight: 0.25,
    uDecay: 0.94,
    uExposure: 0.45,
    uThreshold: 0.65,
    uColor: [1.0, 0.94, 0.82],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uDepthTexture;
    uniform float uHasDepthTexture;
    uniform vec2 uLightScreenPos;
    uniform float uDensity;
    uniform float uWeight;
    uniform float uDecay;
    uniform float uExposure;
    uniform float uThreshold;
    uniform vec3 uColor;

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        const int NUM_SAMPLES = 24;
        vec2 deltaUV = (vUV - uLightScreenPos) * (uDensity / float(NUM_SAMPLES));
        vec2 sampleUV = vUV;
        float illuminationDecay = 1.0;
        vec3 accum = vec3(0.0);

        for (int i = 0; i < NUM_SAMPLES; i++) {
            sampleUV -= deltaUV;
            vec2 clampedUV = clamp(sampleUV, 0.0, 1.0);
            vec3 tap = texture2D(uTexture, clampedUV).rgb;
            float lum = dot(tap, vec3(0.2126, 0.7152, 0.0722));
            float mask = smoothstep(uThreshold, uThreshold + 0.35, lum);
            if (uHasDepthTexture > 0.5) {
                float d = texture2D(uDepthTexture, clampedUV).r;
                mask *= smoothstep(0.92, 0.998, d);
            }
            accum += tap * mask * illuminationDecay * uWeight;
            illuminationDecay *= uDecay;
        }

        vec3 shafts = accum * uExposure * uColor;
        gl_FragColor = vec4(base.rgb + shafts, base.a);
    }
  `,
};

/**
 * Lightweight Screen-Space Ambient Occlusion (SSAO) Effect
 * Uses the WebGL2 depth texture (when available) to ground sprites, props, and tile corners.
 * passes through unchanged when no depth texture is bound.
 */
export const ssao = {
  vs: commonVS,
  defaults: {
    uIntensity: 0.45,
    uRadius: 2.8,
    uBias: 0.08,
    uMaxDistance: 4.5,
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uDepthTexture;
    uniform vec2 uResolution;
    uniform float uHasDepthTexture;
    uniform float uCameraNear;
    uniform float uCameraFar;
    uniform float uIntensity;
    uniform float uRadius;
    uniform float uBias;
    uniform float uMaxDistance;

    float linearizeDepth(float depth) {
        float nearP = uCameraNear > 0.001 ? uCameraNear : 0.5;
        float farP = uCameraFar > nearP + 0.1 ? uCameraFar : 160.0;
        float z = depth * 2.0 - 1.0;
        return (2.0 * nearP * farP) / (farP + nearP - z * (farP - nearP));
    }

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        if (uHasDepthTexture < 0.5 || uIntensity <= 0.001) {
            gl_FragColor = base;
            return;
        }

        float centerRaw = texture2D(uDepthTexture, vUV).r;
        if (centerRaw >= 0.999) {
            gl_FragColor = base;
            return;
        }
        float centerDepth = linearizeDepth(centerRaw);
        vec2 texel = 1.0 / max(vec2(1.0), uResolution);
        float radiusPx = max(1.0, uRadius);
        float maxDist = max(0.25, uMaxDistance);

        // Interleaved per-pixel rotation to eliminate banding
        float angle = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
        float ca = cos(angle);
        float sa = sin(angle);
        mat2 rot = mat2(ca, -sa, sa, ca);

        vec2 ssaoKernel = vec2(0.0);
        float occlusion = 0.0;
        for (int i = 0; i < 8; i++) {
            if (i == 0) ssaoKernel = vec2(0.55, 0.0);
            else if (i == 1) ssaoKernel = vec2(0.70710678, 0.70710678);
            else if (i == 2) ssaoKernel = vec2(0.0, 0.55);
            else if (i == 3) ssaoKernel = vec2(-0.70710678, 0.70710678);
            else if (i == 4) ssaoKernel = vec2(-0.55, 0.0);
            else if (i == 5) ssaoKernel = vec2(-0.70710678, -0.70710678);
            else if (i == 6) ssaoKernel = vec2(0.0, -0.55);
            else ssaoKernel = vec2(0.70710678, -0.70710678);
            vec2 dir = rot * ssaoKernel;
            vec2 sampleUV = clamp(vUV + dir * texel * radiusPx * 2.0, 0.0, 1.0);
            float sampleDepth = linearizeDepth(texture2D(uDepthTexture, sampleUV).r);
            float delta = centerDepth - sampleDepth;
            float rangeCheck = smoothstep(maxDist, 0.0, abs(delta));
            occlusion += (delta > uBias ? 1.0 : 0.0) * rangeCheck;
        }

        occlusion = (occlusion / 8.0) * clamp(uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(base.rgb * (1.0 - occlusion * 0.65), base.a);
    }
  `,
};

/**
 * Internal Dual-Kawase Bloom Pipeline Shaders (used by EffectManager multi-mip bloom)
 */
export const bloomPrefilter = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uThreshold;
    uniform float uKnee;

    void main() {
        vec3 c = max(vec3(0.0), texture2D(uTexture, vUV).rgb);
        float brightness = max(c.r, max(c.g, c.b));
        float knee = max(0.001, uKnee);
        float soft = clamp(brightness - uThreshold + knee, 0.0, 2.0 * knee);
        soft = (soft * soft) / (4.0 * knee + 0.0001);
        float contrib = max(soft, brightness - uThreshold) / max(brightness, 0.0001);
        gl_FragColor = vec4(c * max(0.0, contrib), 1.0);
    }
  `,
};

export const kawaseDownsample = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uTexelSize;
    uniform float uOffset;

    void main() {
        vec2 hp = uTexelSize * (0.5 + uOffset);
        vec3 sum = texture2D(uTexture, vUV).rgb * 4.0;
        sum += texture2D(uTexture, vUV - hp).rgb;
        sum += texture2D(uTexture, vUV + hp).rgb;
        sum += texture2D(uTexture, vUV + vec2(hp.x, -hp.y)).rgb;
        sum += texture2D(uTexture, vUV - vec2(hp.x, -hp.y)).rgb;
        gl_FragColor = vec4(sum * 0.125, 1.0);
    }
  `,
};

export const kawaseUpsample = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform vec2 uTexelSize;
    uniform float uOffset;

    void main() {
        vec2 hp = uTexelSize * (0.5 + uOffset);
        vec3 sum = vec3(0.0);
        sum += texture2D(uTexture, vUV + vec2(-hp.x * 2.0, 0.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2(-hp.x,  hp.y)).rgb * 2.0;
        sum += texture2D(uTexture, vUV + vec2( 0.0,   hp.y * 2.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2( hp.x,  hp.y)).rgb * 2.0;
        sum += texture2D(uTexture, vUV + vec2( hp.x * 2.0, 0.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2( hp.x, -hp.y)).rgb * 2.0;
        sum += texture2D(uTexture, vUV + vec2( 0.0,  -hp.y * 2.0)).rgb;
        sum += texture2D(uTexture, vUV + vec2(-hp.x, -hp.y)).rgb * 2.0;
        gl_FragColor = vec4(sum * 0.08333333, 1.0);
    }
  `,
};

export const bloomComposite = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform sampler2D uBloomTexture;
    uniform float uIntensity;

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 glow = max(vec3(0.0), texture2D(uBloomTexture, vUV).rgb);
        vec3 softGlow = glow / (vec3(1.0) + glow * 0.45);
        gl_FragColor = vec4(base.rgb + softGlow * uIntensity, base.a);
    }
  `,
};

/**
 * Get all available effects
 */
/**
 * Planar Water Reflection Effect (2.5HD Optical Signature)
 * Reflects upper-scene pixels across a configurable horizon/waterline with
 * animated ripple distortion and Fresnel tinting.
 */
export const waterReflection = {
  vs: commonVS,
  defaults: {
    uWaterLevelY: 0.32,
    uReflectivity: 0.55,
    uRippleAmplitude: 0.006,
    uRippleFrequency: 38.0,
    uRippleSpeed: 2.2,
    uWaterTint: [0.68, 0.84, 0.96],
  },
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uTime;
    uniform float uWaterLevelY;
    uniform float uReflectivity;
    uniform float uRippleAmplitude;
    uniform float uRippleFrequency;
    uniform float uRippleSpeed;
    uniform vec3 uWaterTint;

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        if (vUV.y > uWaterLevelY || uReflectivity <= 0.001) {
            gl_FragColor = base;
            return;
        }
        float depthBelow = max(0.0, uWaterLevelY - vUV.y);
        float ripple = sin(depthBelow * uRippleFrequency + uTime * uRippleSpeed) * uRippleAmplitude;
        float reflectedY = clamp(uWaterLevelY + depthBelow, 0.0, 1.0);
        vec2 reflectUV = vec2(clamp(vUV.x + ripple * (0.4 + depthBelow * 2.5), 0.0, 1.0), reflectedY);
        vec3 refl = texture2D(uTexture, reflectUV).rgb * uWaterTint;
        float fresnel = clamp(uReflectivity * smoothstep(0.0, 0.08, depthBelow), 0.0, 0.9);
        gl_FragColor = vec4(mix(base.rgb, refl, fresnel), base.a);
    }
  `,
};

/**
 * Fused Final Composite Shader (internal fast-path)
 * Combines toneMap + colorGrade + vignette + filmGrain in a single full-resolution pass.
 */
export const finalComposite = {
  vs: commonVS,
  fs: `
    precision mediump float;
    varying vec2 vUV;
    uniform sampler2D uTexture;
    uniform float uTime;

    // Tone map
    uniform float uApplyToneMap;
    uniform int uTmMode;
    uniform float uTmExposure;
    uniform float uTmGamma;
    uniform float uTmContrast;
    uniform float uTmSaturation;
    uniform vec3 uTmTint;

    // Color grade
    uniform float uApplyColorGrade;
    uniform vec3 uCgTint;
    uniform float uCgExposure;
    uniform float uCgContrast;
    uniform float uCgSaturation;
    uniform float uCgFlash;
    uniform vec3 uCgFlashColor;

    // Vignette
    uniform float uApplyVignette;
    uniform float uVigIntensity;
    uniform float uVigSoftness;

    // Film grain
    uniform float uApplyFilmGrain;
    uniform float uGrainIntensity;

    vec3 acesFilmic(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec3 agxDefaultContrastApprox(vec3 x) {
        vec3 x2 = x * x;
        vec3 x4 = x2 * x2;
        return + 15.5     * x4 * x2
               - 40.14    * x4 * x
               + 31.96    * x4
               - 6.868    * x2 * x
               + 0.4298   * x2
               + 0.1191   * x
               - 0.00232;
    }

    vec3 agxToneMap(vec3 val) {
        const mat3 agxMat = mat3(
            0.842479062253094, 0.0423282422610123, 0.0423756549057051,
            0.0784335999999992, 0.878468636469772, 0.0784336,
            0.0792237451477643, 0.0791661274605434, 0.879142973793104
        );
        const mat3 agxMatInv = mat3(
            1.19687900512017, -0.0528968517574562, -0.0529716355144438,
            -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
            -0.0990297440797205, -0.0989611768448433, 1.15107367264116
        );
        vec3 v = agxMat * max(val, vec3(1e-6));
        v = clamp(log2(v), -12.47393, 4.026069);
        v = (v + 12.47393) / 16.5;
        v = agxMatInv * agxDefaultContrastApprox(v);
        return clamp(v, 0.0, 1.0);
    }

    void main() {
        vec4 base = texture2D(uTexture, vUV);
        vec3 color = base.rgb;

        if (uApplyToneMap > 0.5) {
            color = max(vec3(0.0), color) * max(0.01, uTmExposure);
            if (uTmMode == 1) {
                color = agxToneMap(color);
            } else if (uTmMode == 2) {
                color = color / (vec3(1.0) + color);
            } else {
                color = acesFilmic(color * 0.82);
            }
            color *= uTmTint;
            color = (color - 0.5) * uTmContrast + 0.5;
            float tmLum = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = clamp(mix(vec3(tmLum), color, uTmSaturation), 0.0, 1.0);
            float safeGamma = max(0.2, uTmGamma);
            if (abs(safeGamma - 1.0) > 0.001) {
                color = pow(color, vec3(1.0 / safeGamma));
            }
        }

        if (uApplyColorGrade > 0.5) {
            color = color * uCgTint * uCgExposure;
            color = (color - 0.5) * uCgContrast + 0.5;
            float cgLum = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = mix(vec3(cgLum), color, uCgSaturation);
            color = clamp(mix(color, uCgFlashColor, clamp(uCgFlash, 0.0, 1.0)), 0.0, 1.0);
        }

        if (uApplyVignette > 0.5) {
            float dist = length(vUV - 0.5) * 1.41421356;
            float vig = smoothstep(1.0, 1.0 - max(0.001, uVigSoftness), dist);
            color *= mix(1.0 - uVigIntensity, 1.0, vig);
        }

        if (uApplyFilmGrain > 0.5) {
            vec2 p = vUV * 127.1 + fract(uTime * 1.73) * 31.7;
            float noise = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) * 2.0 - 1.0;
            color = clamp(color + noise * uGrainIntensity * 0.1, 0.0, 1.0);
        }

        gl_FragColor = vec4(color, base.a);
    }
  `,
};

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
  toneMap,
  fxaa,
  lightShafts,
  ssao,
  waterReflection,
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
