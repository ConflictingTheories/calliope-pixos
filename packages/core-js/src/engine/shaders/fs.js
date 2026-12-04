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

  const float Near = 0.1;
  const float Far = 50.0;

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
  uniform float uFogEnabled;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uSilhouettePass;
  uniform vec4 uSilhouetteColor;
  uniform float uRimLightStrength;
  uniform vec3 uRimLightColor;
  uniform float uUseTileOverlay;
  uniform sampler2D uTileOverlayMap;
  uniform vec2 uZoneSize;
  uniform vec2 uZoneBounds;
  uniform float uTime;

  varying vec3 vFragPos;
  varying vec3 vLightDir;
  varying vec3 vViewDir;

  float getAttenuation(PointLight light) {
    float distance_from_light;
    vec3 to_light;

    to_light = light.position - vPosition.xyz;
    distance_from_light = length(to_light);
    
    float attenuation = 1.0 / (
        1.0 + light.attenuation.x
        + light.attenuation.y * distance_from_light 
        + light.attenuation.z * pow(distance_from_light, 2.0)
      );
    return attenuation;
  }

  vec3 getReflectedLightColor(vec3 color) {
    vec3 reflectedLightColor = vec3(0.0);
    vec3 to_camera = normalize(vViewDir);
  
    for(int i = 0; i < 32; i++) {
      if(uLights[i].enabled <= 0.5) continue;
  
      vec3 specular_color;
      vec3 diffuse_color;
      vec3 to_light;
      vec3 reflection;
      float cos_angle;
      float attenuation;
      vec3 normal;
  
      // Calculate a vector from the fragment location to the light source
      to_light = normalize(uLights[i].position - vFragPos);
      normal = normalize(vWorldNormal);
  
      // DIFFUSE calculations
      if (useSampler == 1.0) {
        cos_angle = 0.67 + 0.33 * max(0.0, dot(to_camera, to_light));
      } else {
        cos_angle = clamp(dot(normal, to_light), 0.0, 1.0);
      }
  
      // Scale the color of this fragment based on its angle to the light.
      diffuse_color = uLights[i].color * cos_angle;
  
      // SPECULAR calculations
      reflection = normalize(2.0 * dot(normal, to_light) * normal - to_light);
      cos_angle = clamp(dot(reflection, to_camera), 0.0, 1.0);
      specular_color = uLights[i].color * cos_angle * 0.35;
  
      // ATTENUATION calculations
      attenuation = getAttenuation(uLights[i]);
  
      // Combine and attenuate the colors from this light source
      reflectedLightColor += attenuation * (diffuse_color + specular_color);
    }

    vec3 ambient = length(uAmbientColor) > 0.001 ? uAmbientColor : vec3(0.78, 0.78, 0.84);
    return clamp(color * ambient + color * reflectedLightColor, 0.0, 1.0);
  }

  // Diffuse Colour Calculation
  vec3 calculateDiffuse() {
    vec4 texelColors = texture2D(uDiffuseMap, vTextureCoord);
    vec3 color = uDiffuse;
    if(useDiffuse == 1.0) {
      // If texture has valid data, use it multiplied by material diffuse color
      if(texelColors.a > 0.01) {
        color = texelColors.rgb * uDiffuse;
      }
    }
    return color;
  }

  // Sampler Texture Colour Calculation
  vec3 calculateSampler(vec4 texelColors) {
    vec3 color = texelColors.rgb;
    if(texelColors.a < 0.1) discard;
    return color;
  }

  // linearize depth
  float LinearizeDepth(float depth) {
    float z = depth * 2.0 - 1.0; // back to NDC 
    return (2.0 * Near * Far) / (Far + Near - z * (Far - Near));
  }

  // fog effect based on depth
  vec4 fogEffect(vec4 color4) {
    if (uFogEnabled < 0.5) return color4;
    float fogNear = uFogNear > 0.0 ? uFogNear : 12.0;
    float fogFar = uFogFar > fogNear ? uFogFar : 65.0;
    float linearDepth = LinearizeDepth(gl_FragCoord.z);
    float fogFactor = clamp((linearDepth - fogNear) / (fogFar - fogNear), 0.0, 1.0);
    vec3 fogCol = length(uFogColor) > 0.001 ? uFogColor : vec3(0.08, 0.06, 0.14);
    return vec4(mix(color4.rgb, fogCol, fogFactor), color4.a);
  }

  // Volumetric Calculation (additive light scattering, safe with 0 lights)
  vec4 volumetricCalculation(vec4 color4) {
    vec3 scatteredTotal = vec3(0.0);

    for(int i = 0; i < 32; i++) {
      if(uLights[i].enabled <= 0.5) continue;
      float distance = length(uLights[i].position - vec3(vWorldVertex));
      float scattering = exp(-uLights[i].density * distance);
      vec3 scatteredLight = uLights[i].color * scattering * uLights[i].scatteringCoefficients;
      scatteredTotal += scatteredLight;
    }

    return vec4(clamp(color4.rgb + scatteredTotal * 0.35, 0.0, 1.0), color4.a);
  }

  vec4 applyTileOverlay(vec4 baseColor) {
    if (uUseTileOverlay < 0.5 || uZoneSize.x < 1.0 || uZoneSize.y < 1.0) return baseColor;
    vec2 cellCoord = vFragPos.xy - uZoneBounds;
    if (cellCoord.x < 0.0 || cellCoord.y < 0.0 || cellCoord.x >= uZoneSize.x || cellCoord.y >= uZoneSize.y) {
      return baseColor;
    }
    vec2 uv = (floor(cellCoord) + 0.5) / uZoneSize;
    vec4 ov = texture2D(uTileOverlayMap, uv);
    vec2 localFrac = fract(cellCoord);
    float edgeDist = min(min(localFrac.x, 1.0 - localFrac.x), min(localFrac.y, 1.0 - localFrac.y));
    float isBorder = step(edgeDist, 0.075);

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
      outRgb = mix(outRgb, geoCol, pulse + isBorder * 0.18);
    }

    // Layer 1: Movement Range (G channel)
    if (ov.g > 0.1) {
      vec3 moveCol = vec3(0.2, 0.6, 1.0);
      outRgb = mix(outRgb, moveCol, 0.35 + isBorder * 0.45);
    }

    // Layer 2: Attack / AoE Range (B channel)
    if (ov.b > 0.1) {
      vec3 atkCol = ov.b > 0.75 ? vec3(1.0, 0.75, 0.15) : vec3(1.0, 0.22, 0.22);
      outRgb = mix(outRgb, atkCol, 0.42 + isBorder * 0.45);
    }

    // Layer 3: Active Cursor (A channel)
    if (ov.a > 0.1) {
      float cursorPulse = 0.55 + 0.35 * sin(uTime * 8.0);
      vec3 curCol = vec3(1.0, 0.95, 0.45);
      outRgb = mix(outRgb, curCol, isBorder > 0.5 ? cursorPulse : 0.25);
    }

    return vec4(outRgb, baseColor.a);
  }

  void main(void) {
    vec4 finalColor = vec4(0.0, 0.0, 0.0, 1.0);

    if(runTransition == 1.0) {
      finalColor = vec4(0.0, 0.0, 0.0, 0.0);
      gl_FragColor = finalColor;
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

    if(useSampler == 1.0) { // sampler
      vec4 texelColors = texture2D(uSampler, vTextureCoord);
      vec3 color = calculateSampler(texelColors);
      vec4 litColor = vec4(getReflectedLightColor(color), texelColors.a);
      if (uRimLightStrength > 0.01) {
        float rim = 1.0 - max(0.0, abs(dot(normalize(vWorldNormal), normalize(vViewDir))));
        litColor.rgb += uRimLightColor * pow(rim, 2.0) * uRimLightStrength;
      }
      finalColor = fogEffect(volumetricCalculation(litColor));
      finalColor = applyTileOverlay(finalColor);
    } else { // diffuse
      vec3 color = calculateDiffuse();
      vec4 litColor = vec4(getReflectedLightColor(color), 1.0);
      finalColor = fogEffect(volumetricCalculation(litColor));
    }

    // flash on selection
    if(isSelected == 1.0) {
      finalColor = finalColor * uColorMultiplier;
    }

    gl_FragColor = finalColor;
  }
`;
}
