/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */
import { FRAME_UBO_GLSL } from '../core/render/frameUbo.js';

/**
 * Canonical 2.5HD fragment shader. Supports both GLSL ES 1.00 (default) and
 * GLSL ES 3.00 (`{ glsl300: true }`) with std140 `LightsBlock` & `FrameBlock` UBOs.
 * @param {{ glsl300?: boolean }} [options]
 * @returns {string}
 */
export default function fs({ glsl300 = false } = {}) {
  const source100 = `
  precision mediump int;
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif

  struct PointLight {
    float enabled;
    vec3 color;
    vec3 position;
    vec3 attenuation;
    vec3 direction;
    vec3 scatteringCoefficients;
    float density;
    float lightType; // 0 = point, 1 = directional, 2 = spot, 3 = ambient
    float coneCos;   // cos(half-angle) for spot lights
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

  uniform int uLightCount;
  uniform PointLight uLights[32];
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
  uniform float uUnlit;
  uniform float uUseTileOverlay;
  uniform sampler2D uTileOverlayMap;
  uniform vec2 uZoneSize;
  uniform vec2 uZoneBounds;
  uniform float uTime;
  uniform float uHdrOutput;
  uniform float uShowGrid;
  uniform float uHeightHeatmap;

  // Phase 2B: Indirect bounce + sprite/tile normal & emissive maps
  uniform float uBounceStrength;
  uniform float uUseNormalMap;
  uniform sampler2D uNormalMap;
  uniform float uNormalStrength;
  uniform float uUseEmissiveMap;
  uniform sampler2D uEmissiveMap;
  uniform float uEmissiveStrength;
  uniform vec3 uEmissiveColor;

  // Phase 3: Stylized/Hybrid Cook-Torrance GGX PBR + surface wetness
  uniform float uUsePbr;
  uniform float uMetallic;
  uniform float uRoughness;
  uniform float uWetness;

  // Shadow mapping uniforms
  uniform float uShadowsEnabled;
  uniform float uReceiveShadow;
  uniform sampler2D uShadowMap;
  uniform mat4 uLightSpaceMatrix;
  uniform float uShadowBias;
  uniform float uShadowNormalBias;
  uniform float uShadowBillboardOffset;
  uniform float uShadowStrength;
  uniform float uShadowAmbientOcclusion;
  uniform float uShadowSoftness;
  uniform vec2 uShadowTexelSize;

  varying vec3 vFragPos;
  varying vec3 vViewDir;
  varying float vCameraDist;

  vec3 getSafeViewDir() {
    float vlen = length(vViewDir);
    return vlen > 0.001 ? vViewDir / vlen : vec3(0.0, -1.0, 0.5);
  }

  vec3 getBaseNormal() {
    float len = length(vTransformedNormal);
    if (len > 0.001) return vTransformedNormal / len;
    float wlen = length(vWorldNormal);
    if (wlen > 0.001) return vWorldNormal / wlen;
    return vec3(0.0, 0.0, 1.0);
  }

  vec3 getSafeNormal() {
    vec3 baseN = getBaseNormal();
    if (uUseNormalMap < 0.5) return baseN;
    vec3 mapN = texture2D(uNormalMap, vTextureCoord).rgb * 2.0 - 1.0;
    float strength = clamp(uNormalStrength, 0.0, 2.0);
    mapN.xy *= strength;
    float mlen = length(mapN);
    if (mlen <= 0.001) return baseN;
    mapN /= mlen;
    vec3 upRef = abs(baseN.z) < 0.99 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 tangent = normalize(cross(upRef, baseN));
    vec3 bitangent = cross(baseN, tangent);
    vec3 perturbed = tangent * mapN.x + bitangent * mapN.y + baseN * mapN.z;
    float plen = length(perturbed);
    return plen > 0.001 ? perturbed / plen : baseN;
  }

  float getAttenuation(PointLight light) {
    vec3 to_light = light.position - vFragPos;
    float d = length(to_light);
    float kc = max(1.0, light.attenuation.x);
    float kl = max(0.0, light.attenuation.y);
    float kq = max(0.0, light.attenuation.z);
    return 1.0 / (kc + kl * d + kq * d * d);
  }

  float calculateShadow(vec3 normal, vec3 sunDir) {
    if (uShadowsEnabled < 0.5 || uReceiveShadow < 0.5) return 1.0;

    // Offset sample point along surface normal for 3D/tiles to eliminate acne,
    // or slightly toward sun for billboards so sprites never self-shadow themselves
    vec3 samplePos = uIsBillboard > 0.5
      ? vFragPos + sunDir * uShadowBillboardOffset
      : vFragPos + normal * uShadowNormalBias;

    vec4 lightClip = uLightSpaceMatrix * vec4(samplePos, 1.0);
    if (abs(lightClip.w) < 0.0001) return 1.0;
    vec3 projCoords = (lightClip.xyz / lightClip.w) * 0.5 + 0.5;

    if (projCoords.x < 0.0 || projCoords.x > 1.0 ||
        projCoords.y < 0.0 || projCoords.y > 1.0 ||
        projCoords.z > 1.0 || projCoords.z < 0.0) {
      return 1.0;
    }

    float ndotl = max(dot(normal, sunDir), 0.0);
    float bias = uIsBillboard > 0.5
      ? uShadowBias
      : max(uShadowBias * (1.0 - ndotl) * 2.5, uShadowBias * 0.5);

    float currentDepth = projCoords.z - bias;
    float occluded = 0.0;

    if (uShadowSoftness <= 0.01) {
      float pcfDepth = texture2D(uShadowMap, projCoords.xy).r;
      occluded = currentDepth > pcfDepth ? 1.0 : 0.0;
    } else {
      vec2 texelStep = uShadowTexelSize * uShadowSoftness;
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          vec2 offset = vec2(float(x), float(y)) * texelStep;
          float pcfDepth = texture2D(uShadowMap, projCoords.xy + offset).r;
          occluded += currentDepth > pcfDepth ? 1.0 : 0.0;
        }
      }
      occluded /= 9.0;
    }

    // Smoothly fade near shadow frustum edges to avoid hard cutoff lines on large zones
    vec2 edgeDist = min(projCoords.xy, vec2(1.0) - projCoords.xy);
    float edgeFade = smoothstep(0.0, 0.08, min(edgeDist.x, edgeDist.y));
    occluded *= edgeFade;

    // Smoothly fade shadows when sun approaches the horizon
    float sunElevationFade = smoothstep(0.05, 0.22, sunDir.z);
    occluded *= sunElevationFade;

    return 1.0 - occluded * clamp(uShadowStrength, 0.0, 1.0);
  }

  // Atmospheric scattering for local point/spot lights (evaluated in HDR before tone mapping)
  vec3 computeVolumetricScatter(vec3 to_camera) {
    vec3 scatteredTotal = vec3(0.0);
    vec3 viewRay = -to_camera;
    for (int i = 0; i < 32; i++) {
      if (i >= uLightCount) break;
      if (uLights[i].enabled <= 0.5) continue;
      if (uLights[i].lightType > 0.5 && uLights[i].lightType < 1.5) continue;
      if (uLights[i].lightType > 2.5) continue;
      vec3 toLight = uLights[i].position - vFragPos;
      float dist = length(toLight);
      vec3 lightDir = dist > 0.001 ? toLight / dist : vec3(0.0, 0.0, 1.0);
      float density = max(0.0, uLights[i].density);
      // Smooth inverse-quadratic + exponential decay so distant surfaces never get flat haze
      float radialFalloff = exp(-density * dist) / (1.0 + 0.35 * dist * dist);
      // Gentle forward-scatter phase along view direction
      float phase = 0.65 + 0.35 * max(0.0, dot(viewRay, lightDir));
      vec3 scatterCoeff = clamp(uLights[i].scatteringCoefficients, vec3(0.0), vec3(0.5));
      scatteredTotal += uLights[i].color * scatterCoeff * radialFalloff * phase;
    }
    return scatteredTotal * 0.28;
  }

  // Cook-Torrance GGX specular BRDF for stylized/hybrid PBR materials & wet surfaces
  vec3 evalGgxSpecular(vec3 N, vec3 V, vec3 L, vec3 F0, float roughness) {
    vec3 Hraw = L + V;
    float hLen = length(Hraw);
    if (hLen <= 0.001) return vec3(0.0);
    vec3 H = Hraw / hLen;
    float NdotV = max(dot(N, V), 0.001);
    float NdotL = max(dot(N, L), 0.0);
    if (NdotL <= 0.0001) return vec3(0.0);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, V), 0.0);

    float a = roughness * roughness;
    float a2 = max(a * a, 0.0004);
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    float D = a2 / max(3.14159265 * denom * denom, 0.0001);

    float k = ((roughness + 1.0) * (roughness + 1.0)) * 0.125;
    float Gv = NdotV / (NdotV * (1.0 - k) + k);
    float Gl = NdotL / (NdotL * (1.0 - k) + k);
    float G = Gv * Gl;

    float fresPow = pow(clamp(1.0 - HdotV, 0.0, 1.0), 5.0);
    vec3 F = F0 + (vec3(1.0) - F0) * fresPow;
    return (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
  }

  vec3 getReflectedLightColor(vec3 color, out float outShadowFactor) {
    vec3 reflectedLightColor = vec3(0.0);
    vec3 directSpecTotal = vec3(0.0);
    vec3 to_camera = getSafeViewDir();
    vec3 normal = getSafeNormal();

    float wetness = clamp(uWetness, 0.0, 1.0);
    // Porous wet surfaces darken slightly while becoming smoother and more reflective
    float wetTopMask = uIsBillboard > 0.5 ? 0.25 : smoothstep(-0.1, 0.75, normal.z);
    float effWet = wetness * wetTopMask;
    vec3 albedo = color * mix(1.0, 0.72, effWet);
    bool pbrMode = (uUsePbr > 0.5 || effWet > 0.01) && uIsBillboard < 0.5;
    float metallic = clamp(uMetallic, 0.0, 1.0);
    float baseRough = uRoughness > 0.01 ? clamp(uRoughness, 0.05, 1.0) : 0.55;
    float roughness = mix(baseRough, min(baseRough, 0.14), effWet);
    vec3 F0 = mix(vec3(0.04 + 0.04 * effWet), albedo, metallic);
    float diffuseEnergy = pbrMode ? (1.0 - metallic * 0.85) : 1.0;

    // Directional key light (sun / moon) modulated by directional shadow map
    vec3 sunDir = length(uSunDirection) > 0.001 ? normalize(uSunDirection) : normalize(vec3(0.45, -0.55, 0.72));
    vec3 sunCol = length(uSunColor) > 0.001 ? uSunColor : vec3(1.0, 0.96, 0.88);
    float sunStrength = max(0.0, uSunIntensity);
    // Equal continuous Lambertian response for all 3D/tile surfaces; balanced sun+wrap for billboards
    float sunCos = uIsBillboard > 0.5
      ? clamp(max(0.0, sunDir.z) * 0.72 + 0.28 * max(0.0, dot(normal, sunDir)), 0.0, 1.0)
      : max(0.0, dot(normal, sunDir));
    float shadowFactor = sunStrength > 0.001 ? calculateShadow(normal, sunDir) : 1.0;
    outShadowFactor = shadowFactor;
    reflectedLightColor += sunCol * (sunCos * sunStrength * shadowFactor * diffuseEnergy);
    if (pbrMode && sunCos > 0.0 && sunStrength > 0.001) {
      directSpecTotal += evalGgxSpecular(normal, to_camera, sunDir, F0, roughness) * sunCol * (sunCos * sunStrength * shadowFactor);
    }

    float specPow = uSpecularExponent > 1.0 ? uSpecularExponent : 24.0;
    vec3 specTint = length(uSpecular) > 0.001 ? uSpecular : vec3(0.18);

    // Scene lights (point=0, directional=1, spot=2, ambient=3; early exit at active count)
    for (int i = 0; i < 32; i++) {
      if (i >= uLightCount) break;
      if (uLights[i].enabled <= 0.5) continue;

      float lType = uLights[i].lightType;
      if (lType > 2.5) {
        // Ambient fill light
        reflectedLightColor += uLights[i].color * max(0.0, uLights[i].density) * 0.5;
        continue;
      }

      if (lType > 0.5 && lType < 1.5) {
        // Directional light (direction points away from source, so light vector is -direction)
        vec3 dirRaw = length(uLights[i].direction) > 0.001 ? -uLights[i].direction : vec3(0.0, 0.0, 1.0);
        vec3 to_light = normalize(dirRaw);
        float ndotl = dot(normal, to_light);
        float cos_angle = uIsBillboard > 0.5 ? 0.5 + 0.5 * max(0.0, ndotl) : max(0.0, ndotl);
        float lDens = max(0.0, uLights[i].density);
        reflectedLightColor += uLights[i].color * (cos_angle * lDens * diffuseEnergy);
        if (pbrMode && ndotl > 0.0) {
          directSpecTotal += evalGgxSpecular(normal, to_camera, to_light, F0, roughness) * uLights[i].color * (ndotl * lDens);
        }
        continue;
      }

      vec3 lightVec = uLights[i].position - vFragPos;
      float lightDist = length(lightVec);
      vec3 to_light = lightDist > 0.001 ? lightVec / lightDist : vec3(0.0, 0.0, 1.0);

      float spotFactor = 1.0;
      if (lType > 1.5 && lType < 2.5) {
        vec3 spotDir = length(uLights[i].direction) > 0.001
          ? normalize(uLights[i].direction)
          : vec3(0.0, 0.0, -1.0);
        float outerCos = uLights[i].coneCos > 0.0 ? uLights[i].coneCos : 0.7071;
        float innerCos = min(0.999, outerCos + 0.08);
        spotFactor = smoothstep(outerCos, innerCos, dot(-to_light, spotDir));
        if (spotFactor <= 0.001) continue;
      }

      float ndotl = dot(normal, to_light);
      float cos_angle = uIsBillboard > 0.5
        ? 0.5 + 0.5 * max(0.0, ndotl)
        : max(0.0, ndotl);

      float attenuation = getAttenuation(uLights[i]);
      vec3 diffuse_color = uLights[i].color * (cos_angle * diffuseEnergy);
      vec3 specular_color = vec3(0.0);
      if (ndotl > 0.0 && uIsBillboard < 0.5) {
        if (pbrMode) {
          directSpecTotal += evalGgxSpecular(normal, to_camera, to_light, F0, roughness) * uLights[i].color * (ndotl * attenuation * spotFactor);
        } else {
          // Gate Blinn-Phong specular strictly to front-facing surfaces (guard pow/normalize against NaN on Metal/ANGLE)
          vec3 halfRaw = to_light + to_camera;
          float halfLen = length(halfRaw);
          if (halfLen > 0.001) {
            vec3 halfVec = halfRaw / halfLen;
            float specAngle = max(0.0, dot(normal, halfVec));
            if (specAngle > 0.001) {
              specular_color = uLights[i].color * specTint * pow(specAngle, specPow) * smoothstep(0.0, 0.2, ndotl);
            }
          }
        }
      }

      reflectedLightColor += attenuation * spotFactor * (diffuse_color + specular_color);
    }

    // Hemisphere sky/ground ambient + scoped indirect sun/ground bounce modulated by vertex AO & shadow occlusion
    vec3 skyCol = max(vec3(0.0), uSkyAmbient);
    vec3 groundCol = max(vec3(0.0), uGroundAmbient);
    float hemiMix = uIsBillboard > 0.5 ? 0.72 : clamp(normal.z * 0.5 + 0.5, 0.0, 1.0);
    float shadowAo = mix(1.0 - clamp(uShadowAmbientOcclusion, 0.0, 0.85), 1.0, shadowFactor);
    float bounceAmt = clamp(uBounceStrength, 0.0, 1.5);
    vec3 indirectBounce = (sunCol * sunStrength * max(0.0, sunDir.z) * 0.25 + groundCol * 0.35) * bounceAmt * (0.45 + 0.55 * (1.0 - hemiMix)) * vVertexAO;
    vec3 ambient = mix(groundCol, skyCol, hemiMix) * vVertexAO * shadowAo * diffuseEnergy + indirectBounce;

    // Stylized hemisphere IBL reflection for metallic PBR & wet surfaces
    vec3 envSpec = vec3(0.0);
    if (pbrMode) {
      vec3 reflDir = reflect(-to_camera, normal);
      float reflSky = clamp(reflDir.z * 0.5 + 0.5, 0.0, 1.0);
      vec3 envColor = mix(groundCol, skyCol * 1.15 + sunCol * (sunStrength * 0.2), reflSky);
      float ndotv = clamp(dot(normal, to_camera), 0.0, 1.0);
      vec3 fresnelEnv = F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(1.0 - ndotv, 5.0);
      envSpec = envColor * fresnelEnv * (1.0 - roughness * 0.72) * vVertexAO * (0.4 + 0.6 * shadowFactor);
    }

    // Emissive channel (vertex emissive + optional emissive map + material Ke) ignores darkness & adds self-illumination
    vec3 emissiveTex = uUseEmissiveMap > 0.5 ? texture2D(uEmissiveMap, vTextureCoord).rgb * max(0.0, uEmissiveStrength) : vec3(0.0);
    vec3 emissiveGlow = albedo * max(0.0, vVertexEmissive) * 1.15 + emissiveTex + max(vec3(0.0), uEmissiveColor);

    // Atmospheric point-light scatter in HDR space before tone mapping
    vec3 scatter = computeVolumetricScatter(to_camera);

    // Soft filmic rolloff prevents harsh channel clipping on sunlit marble & glowing lanterns
    vec3 hdr = max(vec3(0.0), albedo * (ambient + reflectedLightColor) + directSpecTotal + envSpec + emissiveGlow + scatter);
    if (uHdrOutput > 0.5) {
      return hdr;
    }
    vec3 toneMapped = hdr / (vec3(1.0) + hdr * 0.22);
    return clamp(toneMapped, 0.0, 1.0);
  }

  // Diffuse Colour Calculation (supports alpha-cutout textures on 3D foliage/props)
  vec3 calculateDiffuse(out float outAlpha) {
    vec4 texelColors = texture2D(uDiffuseMap, vTextureCoord);
    vec3 color = uDiffuse;
    outAlpha = 1.0;
    if (useDiffuse == 1.0) {
      if (texelColors.a < 0.15) discard;
      color = texelColors.rgb * uDiffuse;
      outAlpha = texelColors.a;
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

  // Fog effect based on projection-independent camera distance and optional height attenuation
  vec4 fogEffect(vec4 color4) {
    if (uFogEnabled < 0.5) return color4;
    float fogNear = max(0.0, uFogNear);
    float fogFar = uFogFar > fogNear + 0.01 ? uFogFar : fogNear + 65.0;
    float linearDepth = vCameraDist > 0.0001 ? vCameraDist : LinearizeDepth(gl_FragCoord.z);
    float fogFactor = clamp((linearDepth - fogNear) / (fogFar - fogNear), 0.0, 1.0);
    if (uFogHeightFalloff > 0.001) {
      fogFactor *= clamp(1.0 - max(0.0, vFragPos.z) * uFogHeightFalloff, 0.25, 1.0);
    }
    vec3 fogCol = max(vec3(0.0), uFogColor);
    float emissiveSuppress = clamp(1.0 - vVertexEmissive * 0.65, 0.25, 1.0);
    return vec4(mix(color4.rgb, fogCol, fogFactor * emissiveSuppress), color4.a);
  }

  // Volumetric Calculation (integrated in HDR inside getReflectedLightColor)
  vec4 volumetricCalculation(vec4 color4) {
    return color4;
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
      // 4x4 Bayer screen-space dither for crisp 2.5HD occluded silhouettes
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

    if (uUnlit > 0.5) {
      if (useSampler == 1.0) {
        vec4 texelColors = texture2D(uSampler, vTextureCoord);
        if (texelColors.a < 0.02) discard;
        finalColor = fogEffect(texelColors * uColorMultiplier);
      } else {
        finalColor = fogEffect(vec4(uDiffuse, 1.0) * uColorMultiplier);
      }
      gl_FragColor = finalColor;
      return;
    }

    if (useSampler == 1.0) {
      vec4 texelColors = texture2D(uSampler, vTextureCoord);
      vec3 color = calculateSampler(texelColors);
      float shadowFactor = 1.0;
      vec4 litColor = vec4(getReflectedLightColor(color, shadowFactor), texelColors.a);
      if (uRimLightStrength > 0.01) {
        float rim = clamp(1.0 - abs(dot(getSafeNormal(), getSafeViewDir())), 0.0, 1.0);
        litColor.rgb += uRimLightColor * (rim * rim * rim) * uRimLightStrength * (0.35 + 0.65 * shadowFactor);
      }
      finalColor = fogEffect(volumetricCalculation(litColor));
      finalColor = applyTileOverlay(finalColor);
    } else {
      float diffAlpha = 1.0;
      vec3 color = calculateDiffuse(diffAlpha);
      float shadowFactor = 1.0;
      vec4 litColor = vec4(getReflectedLightColor(color, shadowFactor), diffAlpha);
      if (uRimLightStrength > 0.01) {
        float rim = clamp(1.0 - abs(dot(getSafeNormal(), getSafeViewDir())), 0.0, 1.0);
        litColor.rgb += uRimLightColor * (rim * rim * rim) * uRimLightStrength * (0.35 + 0.65 * shadowFactor);
      }
      finalColor = fogEffect(volumetricCalculation(litColor));
    }

    if (uHeightHeatmap > 0.5 && abs(getSafeNormal().z) > 0.5) {
      float hNorm = clamp((vFragPos.z + 2.0) / 8.0, 0.0, 1.0);
      vec3 heatCol = mix(vec3(0.18, 0.52, 0.92), vec3(0.96, 0.42, 0.2), hNorm);
      finalColor.rgb = mix(finalColor.rgb, heatCol, 0.28);
    }

    if (uShowGrid > 0.5 && abs(getSafeNormal().z) > 0.5) {
      vec2 grid = fract(vFragPos.xy);
      if (grid.x < 0.02 || grid.x > 0.98 || grid.y < 0.02 || grid.y > 0.98) {
        finalColor.rgb = mix(finalColor.rgb, vec3(0.16, 0.18, 0.24), 0.42);
      }
    }

    if (isSelected == 1.0) {
      finalColor = finalColor * uColorMultiplier;
    } else if (uColorMultiplier != vec4(1.0, 1.0, 1.0, 1.0)) {
      finalColor = finalColor * uColorMultiplier;
    }

    gl_FragColor = finalColor;
  }
`;

  if (!glsl300) {
    return source100;
  }

  const uboBlock = `layout(std140) uniform LightsBlock {
    ivec4 uLightMeta;
    vec4 uLightPosType[32];
    vec4 uLightColorEnabled[32];
    vec4 uLightAttenDensity[32];
    vec4 uLightDirCone[32];
    vec4 uLightScatter[32];
  };
  ${FRAME_UBO_GLSL}
  #define uSunDirection uFrameSunDirIntensity.xyz
  #define uSunIntensity uFrameSunDirIntensity.w
  #define uSunColor uFrameSunColCamFar.xyz
  #define uCameraNear uFrameCameraPosNear.w
  #define uCameraFar uFrameSunColCamFar.w
  #define uSkyAmbient uFrameSkyAmbientBounce.xyz
  #define uBounceStrength uFrameSkyAmbientBounce.w
  #define uGroundAmbient uFrameGroundAmbientFogEn.xyz
  #define uFogEnabled uFrameGroundAmbientFogEn.w
  #define uFogColor uFrameFogColorNear.xyz
  #define uFogNear uFrameFogColorNear.w
  #define uFogFar uFrameFogFarFalloffTime.x
  #define uFogHeightFalloff uFrameFogFarFalloffTime.y
  #define uTime uFrameFogFarFalloffTime.z
  #define uHdrOutput uFrameWindDirStrHdr.w
  PointLight getLight(int i) {
    PointLight l;
    l.position = uLightPosType[i].xyz;
    l.lightType = uLightPosType[i].w;
    l.color = uLightColorEnabled[i].rgb;
    l.enabled = uLightColorEnabled[i].a;
    l.attenuation = uLightAttenDensity[i].xyz;
    l.density = uLightAttenDensity[i].w;
    l.direction = uLightDirCone[i].xyz;
    l.coneCos = uLightDirCone[i].w;
    l.scatteringCoefficients = uLightScatter[i].rgb;
    return l;
  }
  out vec4 fragColor;`;

  return (
    '#version 300 es\n' +
    source100
      .replace(/\bvarying\s+/g, 'in ')
      .replace(/uniform int uLightCount;\s*uniform PointLight uLights\[32\];/, uboBlock)
      .replace(
        /^\s*uniform\s+(?:float|vec3)\s+(?:uSunDirection|uSunColor|uSunIntensity|uSkyAmbient|uGroundAmbient|uCameraNear|uCameraFar|uFogEnabled|uFogColor|uFogNear|uFogFar|uFogHeightFalloff|uTime|uHdrOutput|uBounceStrength);\s*$/gm,
        ''
      )
      .replace(/\buLightCount\b/g, 'uLightMeta.x')
      .replace(/\buLights\[i\]/g, 'getLight(i)')
      .replace(/\btexture2D\s*\(/g, 'texture(')
      .replace(/\bgl_FragColor\b/g, 'fragColor')
  );
}
