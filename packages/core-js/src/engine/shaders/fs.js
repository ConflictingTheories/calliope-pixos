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
export default function fs() {
  return `
  precision mediump int;
  precision mediump float;

  struct PointLight {
    float enabled;
    vec3 color;
    vec3 position;
    vec3 attenuation;
    vec3 direction;
    vec3 scatteringCoefficients;
    float density;
  };

  float unpack(vec4 color) {
    const vec4 bitShifts = vec4(1.0, 1.0 / 255.0, 1.0 / (255.0 * 255.0), 1.0 / (255.0 * 255.0 * 255.0));
    return dot(color, bitShifts);
  }

  varying vec4 vWorldVertex;
  varying vec3 vWorldNormal;
  varying vec3 vTransformedNormal;
  varying vec4 vPosition;
  varying vec2 vTextureCoord;
  varying float vVertexAO;
  varying float vVertexEmissive;

  varying vec3 vLighting;

  uniform PointLight uLights[32];
  uniform sampler2D uDepthMap;
  uniform vec4 u_id;

  uniform float runTransition;
  uniform float useSampler;
  uniform float useDiffuse;
  uniform float isSelected;
  uniform vec4 uColorMultiplier;
  uniform sampler2D uSampler;
  uniform sampler2D uDiffuseMap;

  uniform vec3 uDiffuse;
  uniform vec3 uSpecular;
  uniform float uSpecularExponent;

  uniform vec3 uLightColor;
  uniform vec3 uAmbientColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform vec3 uSkyAmbient;
  uniform vec3 uGroundAmbient;
  uniform float uCameraNear;
  uniform float uCameraFar;
  uniform float uFogEnabled;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uFogHeightFalloff;
  uniform float uSilhouettePass;
  uniform vec4 uSilhouetteColor;
  uniform float uRimLightStrength;
  uniform vec3 uRimLightColor;
  uniform float uIsBillboard;
  uniform float uUseTileOverlay;
  uniform sampler2D uTileOverlayMap;
  uniform vec2 uZoneSize;
  uniform vec2 uZoneBounds;
  uniform float uTime;

  varying vec3 vFragPos;
  varying vec3 vLightDir;
  varying vec3 vViewDir;

  vec3 getSafeNormal() {
    float len = length(vWorldNormal);
    if (len > 0.001) return vWorldNormal / len;
    return vec3(0.0, 0.0, 1.0);
  }

  float getAttenuation(PointLight light) {
    vec3 to_light = light.position - vPosition.xyz;
    float distance_from_light = length(to_light);
    return 1.0 / (
      1.0 + light.attenuation.x
      + light.attenuation.y * distance_from_light
      + light.attenuation.z * distance_from_light * distance_from_light
    );
  }

  vec3 getReflectedLightColor(vec3 color) {
    vec3 reflectedLightColor = vec3(0.0);
    vec3 to_camera = length(vViewDir) > 0.001 ? normalize(vViewDir) : vec3(0.0, -1.0, 0.5);
    vec3 normal = getSafeNormal();

    // Directional key light (sun / moon)
    vec3 sunDir = length(uSunDirection) > 0.001 ? normalize(uSunDirection) : normalize(vec3(0.45, -0.55, 0.72));
    vec3 sunCol = length(uSunColor) > 0.001 ? uSunColor : vec3(1.0, 0.96, 0.88);
    float sunStrength = uSunIntensity > 0.0 ? uSunIntensity : 0.42;
    float sunCos = uIsBillboard > 0.5
      ? 0.65 + 0.35 * max(0.0, dot(normal, sunDir))
      : clamp(dot(normal, sunDir), 0.0, 1.0);
    // Subtle wrap on vertical walls so shadowed cliffs still retain texture detail
    if (uIsBillboard < 0.5 && normal.z < 0.5) {
      sunCos = max(sunCos, 0.16);
    }
    reflectedLightColor += sunCol * (sunCos * sunStrength);

    float specPow = uSpecularExponent > 1.0 ? uSpecularExponent : 16.0;
    vec3 specTint = length(uSpecular) > 0.001 ? uSpecular : vec3(0.28);

    // Local point lights
    for (int i = 0; i < 32; i++) {
      if (uLights[i].enabled <= 0.5) continue;

      vec3 lightVec = uLights[i].position - vFragPos;
      float lightDist = length(lightVec);
      vec3 to_light = lightDist > 0.001 ? lightVec / lightDist : vec3(0.0, 0.0, 1.0);

      float cos_angle = uIsBillboard > 0.5
        ? 0.55 + 0.45 * max(0.0, dot(normal, to_light))
        : clamp(dot(normal, to_light) * 0.85 + 0.15, 0.0, 1.0);

      vec3 diffuse_color = uLights[i].color * cos_angle;
      vec3 reflection = reflect(-to_light, normal);
      float specAngle = clamp(dot(reflection, to_camera), 0.0, 1.0);
      vec3 specular_color = uLights[i].color * specTint * pow(specAngle, specPow);

      float attenuation = getAttenuation(uLights[i]);
      reflectedLightColor += attenuation * (diffuse_color + specular_color);
    }

    // Hemisphere sky/ground ambient modulated by vertex AO
    vec3 skyCol = length(uSkyAmbient) > 0.001
      ? uSkyAmbient
      : (length(uAmbientColor) > 0.001 ? uAmbientColor : vec3(0.68, 0.72, 0.82));
    vec3 groundCol = length(uGroundAmbient) > 0.001
      ? uGroundAmbient
      : skyCol * vec3(0.58, 0.56, 0.64);
    float hemiMix = uIsBillboard > 0.5 ? 0.75 : clamp(normal.z * 0.5 + 0.5, 0.0, 1.0);
    vec3 ambient = mix(groundCol, skyCol, hemiMix) * vVertexAO;

    // Emissive channel ignores darkness & adds vibrant self-illumination
    vec3 emissiveGlow = color * max(0.0, vVertexEmissive) * 1.15;

    // Soft filmic rolloff prevents harsh channel clipping on sunlit marble & glowing lanterns
    vec3 hdr = max(vec3(0.0), color * (ambient + reflectedLightColor) + emissiveGlow);
    vec3 toneMapped = hdr / (vec3(1.0) + hdr * 0.22);
    return clamp(toneMapped, 0.0, 1.0);
  }

  // Diffuse Colour Calculation
  vec3 calculateDiffuse() {
    vec4 texelColors = texture2D(uDiffuseMap, vTextureCoord);
    vec3 color = uDiffuse;
    if (useDiffuse == 1.0 && texelColors.a > 0.01) {
      color = texelColors.rgb * uDiffuse;
    }
    return color;
  }

  // Sampler Texture Colour Calculation
  vec3 calculateSampler(vec4 texelColors) {
    if (texelColors.a < 0.1) discard;
    return texelColors.rgb;
  }

  // Linearize depth using actual camera frustum planes
  float LinearizeDepth(float depth) {
    float nearP = uCameraNear > 0.001 ? uCameraNear : 0.5;
    float farP = uCameraFar > nearP + 0.1 ? uCameraFar : 160.0;
    float z = depth * 2.0 - 1.0;
    return (2.0 * nearP * farP) / (farP + nearP - z * (farP - nearP));
  }

  // Fog effect based on linearized depth and optional height attenuation
  vec4 fogEffect(vec4 color4) {
    if (uFogEnabled < 0.5) return color4;
    float fogNear = uFogNear > 0.0 ? uFogNear : 18.0;
    float fogFar = uFogFar > fogNear ? uFogFar : 85.0;
    float linearDepth = LinearizeDepth(gl_FragCoord.z);
    float fogFactor = clamp((linearDepth - fogNear) / (fogFar - fogNear), 0.0, 1.0);
    if (uFogHeightFalloff > 0.001) {
      fogFactor *= clamp(1.0 - max(0.0, vFragPos.z) * uFogHeightFalloff, 0.25, 1.0);
    }
    vec3 fogCol = length(uFogColor) > 0.001 ? uFogColor : vec3(0.08, 0.06, 0.14);
    float emissiveSuppress = clamp(1.0 - vVertexEmissive * 0.65, 0.25, 1.0);
    return vec4(mix(color4.rgb, fogCol, fogFactor * emissiveSuppress), color4.a);
  }

  // Volumetric Calculation (additive light scattering, safe with 0 lights)
  vec4 volumetricCalculation(vec4 color4) {
    vec3 scatteredTotal = vec3(0.0);

    for (int i = 0; i < 32; i++) {
      if (uLights[i].enabled <= 0.5) continue;
      float distance = length(uLights[i].position - vec3(vWorldVertex));
      float scattering = exp(-uLights[i].density * distance);
      vec3 scatteredLight = uLights[i].color * scattering * uLights[i].scatteringCoefficients;
      scatteredTotal += scatteredLight;
    }

    return vec4(clamp(color4.rgb + scatteredTotal * 0.3, 0.0, 1.0), color4.a);
  }

  vec4 applyTileOverlay(vec4 baseColor) {
    if (uUseTileOverlay < 0.5 || uZoneSize.x < 1.0 || uZoneSize.y < 1.0) return baseColor;
    // Mask overlay strictly to upward-facing tile tops so borders never bleed down cliff walls
    vec3 normal = getSafeNormal();
    float topMask = smoothstep(0.55, 0.85, normal.z);
    if (topMask < 0.01) return baseColor;

    vec2 cellCoord = vFragPos.xy - uZoneBounds;
    if (cellCoord.x < 0.0 || cellCoord.y < 0.0 || cellCoord.x >= uZoneSize.x || cellCoord.y >= uZoneSize.y) {
      return baseColor;
    }
    vec2 uv = (floor(cellCoord) + 0.5) / uZoneSize;
    vec4 ov = texture2D(uTileOverlayMap, uv);
    vec2 localFrac = fract(cellCoord);
    float edgeDist = min(min(localFrac.x, 1.0 - localFrac.x), min(localFrac.y, 1.0 - localFrac.y));
    float isBorder = step(edgeDist, 0.08);

    vec3 outRgb = baseColor.rgb;
    // Layer 0: Geo Panel (R channel: 1..6)
    float geoId = floor(ov.r * 255.0 + 0.5);
    if (geoId >= 1.0) {
      vec3 geoCol = vec3(0.95, 0.25, 0.25); // 1: Red
      if (geoId == 2.0) geoCol = vec3(0.25, 0.55, 1.0); // 2: Blue
      else if (geoId == 3.0) geoCol = vec3(0.2, 0.9, 0.45); // 3: Green
      else if (geoId == 4.0) geoCol = vec3(1.0, 0.85, 0.2); // 4: Yellow
      else if (geoId == 5.0) geoCol = vec3(0.8, 0.3, 0.95); // 5: Purple
      else if (geoId >= 6.0) geoCol = vec3(0.2, 0.9, 0.95); // 6: Aqua
      float pulse = 0.22 + 0.08 * sin(uTime * 3.0 + (cellCoord.x + cellCoord.y) * 0.6);
      outRgb = mix(outRgb, geoCol, (pulse + isBorder * 0.18) * topMask);
    }

    // Layer 1: Movement Range (G channel)
    if (ov.g > 0.1) {
      vec3 moveCol = vec3(0.22, 0.65, 1.0);
      outRgb = mix(outRgb, moveCol, (0.36 + isBorder * 0.46) * topMask);
    }

    // Layer 2: Attack / AoE Range (B channel)
    if (ov.b > 0.1) {
      vec3 atkCol = ov.b > 0.75 ? vec3(1.0, 0.75, 0.15) : vec3(1.0, 0.24, 0.24);
      outRgb = mix(outRgb, atkCol, (0.42 + isBorder * 0.45) * topMask);
    }

    // Layer 3: Active Cursor (A channel)
    if (ov.a > 0.1) {
      float cursorPulse = 0.6 + 0.35 * sin(uTime * 8.0);
      vec3 curCol = vec3(1.0, 0.95, 0.45);
      outRgb = mix(outRgb, curCol, (isBorder > 0.5 ? cursorPulse : 0.28) * topMask);
    }

    return vec4(outRgb, baseColor.a);
  }

  void main(void) {
    vec4 finalColor = vec4(0.0, 0.0, 0.0, 1.0);

    if (runTransition == 1.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
      return;
    }

    if (uSilhouettePass > 0.5) {
      if (useSampler == 1.0) {
        vec4 texelColors = texture2D(uSampler, vTextureCoord);
        if (texelColors.a < 0.15) discard;
      }
      // 4x4 Bayer screen-space dither for crisp HD-2D occluded silhouettes
      vec2 p = floor(mod(gl_FragCoord.xy, 4.0));
      float bayer = 0.0;
      if (p.y < 0.5) {
        bayer = p.x < 0.5 ? 0.0 : (p.x < 1.5 ? 8.0 : (p.x < 2.5 ? 2.0 : 10.0));
      } else if (p.y < 1.5) {
        bayer = p.x < 0.5 ? 12.0 : (p.x < 1.5 ? 4.0 : (p.x < 2.5 ? 14.0 : 6.0));
      } else if (p.y < 2.5) {
        bayer = p.x < 0.5 ? 3.0 : (p.x < 1.5 ? 11.0 : (p.x < 2.5 ? 1.0 : 9.0));
      } else {
        bayer = p.x < 0.5 ? 15.0 : (p.x < 1.5 ? 7.0 : (p.x < 2.5 ? 13.0 : 5.0));
      }
      if (uSilhouetteColor.a <= (bayer + 0.5) / 16.0) discard;
      gl_FragColor = vec4(uSilhouetteColor.rgb, 1.0);
      return;
    }

    if (useSampler == 1.0) {
      vec4 texelColors = texture2D(uSampler, vTextureCoord);
      vec3 color = calculateSampler(texelColors);
      vec4 litColor = vec4(getReflectedLightColor(color), texelColors.a);
      if (uRimLightStrength > 0.01) {
        float rim = 1.0 - max(0.0, abs(dot(getSafeNormal(), normalize(vViewDir))));
        litColor.rgb += uRimLightColor * pow(rim, 2.0) * uRimLightStrength;
      }
      finalColor = fogEffect(volumetricCalculation(litColor));
      finalColor = applyTileOverlay(finalColor);
    } else {
      vec3 color = calculateDiffuse();
      vec4 litColor = vec4(getReflectedLightColor(color), 1.0);
      if (uRimLightStrength > 0.01) {
        float rim = 1.0 - max(0.0, abs(dot(getSafeNormal(), normalize(vViewDir))));
        litColor.rgb += uRimLightColor * pow(rim, 2.0) * uRimLightStrength;
      }
      finalColor = fogEffect(volumetricCalculation(litColor));
    }

    if (isSelected == 1.0) {
      finalColor = finalColor * uColorMultiplier;
    } else if (uColorMultiplier != vec4(1.0, 1.0, 1.0, 1.0)) {
      finalColor = finalColor * uColorMultiplier;
    }

    gl_FragColor = finalColor;
  }
`;
}
