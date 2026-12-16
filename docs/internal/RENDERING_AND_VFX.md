# Rendering & VFX Internals

PixoSpritz has two rendering subsystems in `packages/core-js`: the WebGL2 render pipeline (`renderManager`, `camera`, `effectManager`, `skyboxManager`, `lightManager`) and the pixel-art VFX overlay system (`PixelVfxOverlayRenderer`). This document describes each, the transition systems, and how they interoperate.

## Render Pipeline (`renderManager`)

**File:** `packages/core-js/src/engine/core/render/manager.js`

`RenderManager` owns the WebGL2 context, scene graph, and per-frame render loop:

- `beginScene(timestamp)` / `endScene(timestamp)` — frame boundaries
- `renderParticles()` — particle system rendering
- `updateTransition()` — active transition advancement
- `startTransition({ effect, direction, duration })` — shader-based transitions (`fade`, `cross`, `swirl`, `blur`, `iris_in`, `iris_out`, `diamond_wipe`, `pixel_dissolve`, `curtain`, `wipe`, etc.)
- `camera` — 2.5HD tactical camera with `pushCutaway`, `popCutaway`, `snapYaw`, `bindTarget`, `unbindTarget`, `focusOn`, `enableOrbitMode`, `disableOrbitMode`, `snapshot`, `restore`
- `cameraEffects` — shake (`startShake`/`stopShake`), zoom (`resetZoom`), flash

## Pixel VFX Overlay (`PixelVfxOverlayRenderer`)

**File:** `packages/core-js/src/engine/core/render/PixelVfxOverlayRenderer.js`

`PixelVfxOverlayRenderer` is a separate 2D canvas overlay for pixel-art effects:

- `playPixelVfx(kind, options)` — named particle bursts (`spark`, `fire`, `sparks`, `mana_ring`, etc.) with position, count, duration
- `playPixelTransition(kind, options)` — pixel-transition wipes (`bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`)

Both are exposed on `GLEngine` as `engine.playPixelVfx()` and `engine.playPixelTransition()`.

## Transition Systems (Two)

PixoSpritz maintains **two** transition systems:

| System             | File                              | Types                                                                                                                             | Used by                                                       |
| ------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Shader transitions | `renderManager.startTransition()` | `fade`, `cross`, `swirl`, `blur`, `iris_in/out`, `diamond_wipe`, `pixel_dissolve`, `curtain`, `wipe`                              | `PxcPlayer.doTransition` fallback, `run_transition` binding   |
| Pixel transitions  | `engine.playPixelTransition()`    | `bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out` | `PxcPlayer.doTransition` preferred, `play_transition` binding |

### `PxcPlayer.doTransition` resolution (`PxcPlayer.js:1869-1934`)

1. If the effect name matches a `pixelAliases` key and `engine.playPixelTransition` exists → pixel transition.
2. Else if the name is in `shaderTransitions` set → `renderManager.startTransition`.
3. Else → `console.warn` unknown effect, fall back to `fade`.

The pixel aliases map:

| DSL name                              | Resolves to         |
| ------------------------------------- | ------------------- |
| `bayer_fade`, `iris_in`, `iris_out`   | `iris_wipe`         |
| `scanline_wipe`                       | `scanline_wipe`     |
| `battle_shatter`                      | `battle_shatter`    |
| `pixel_dissolve`, `pixelate_dissolve` | `pixelate_dissolve` |
| `radial_flash`                        | `radial_flash`      |
| `dimension_crack`                     | `dimension_crack`   |
| `white_out`                           | `white_out`         |

## Lighting

`LightManager` (`src/engine/core/render/lightManager.js` or inline in render manager) manages point/directional/spot/ambient lights:

- `addLight(id, position, color, attenuation, direction, intensity, scattering, castShadow, flicker)`
- `updateLight(id, { position, color, density })`
- `removeLight(id)`

Lights created by `@light` commands in cutscenes are registered with id `cutscene_light` by default.

## Skybox

`SkyboxManager` (`src/engine/core/render/skyboxManager.js`):

- `setSkyboxShader(shaderName)` — e.g. `'cosmic'`
- Skybox falls back to a clean sky gradient when no cubemap texture is supplied.

## HDR Post-Processing, Fog, Bloom, Tone Mapping & Depth-of-Field

Managed through `RenderManager` and `EffectManager` (`src/engine/core/render/EffectManager.js`):

- **WebGL2 HDR & MSAA Pipeline:** When running on WebGL2 with `EXT_color_buffer_float` (or `EXT_color_buffer_half_float`), `EffectManager` allocates `RGBA16F` half-float FBOs, a sampleable `DEPTH_COMPONENT24` depth texture, and an optional 4× MSAA renderbuffer FBO resolved via `gl.blitFramebuffer` (color + depth). The main fragment shader (`src/engine/shaders/fs.js`) bypasses early LDR clamping when `uHdrOutput > 0.5`, passing unclamped linear radiance into the HDR FBO; on WebGL1 or headless contexts it degrades cleanly to 8-bit `RGBA` + `DEPTH_COMPONENT16` renderbuffers.
- **Dual-Kawase Multi-Mip Bloom (`bloom`):** Replaces single-pass 9×9 blur with a 4-level half-resolution mip pyramid (soft-knee bright prefilter → Kawase downsample → additive Kawase upsample → composite), configurable via `renderManager.configurePostPipeline({ dualKawaseBloom, bloomMipLevels })`.
- **Filmic Tone Mapping (`toneMap`):** Supports ACES Filmic (`uMode: 0`), AgX (`uMode: 1`), and Reinhard (`uMode: 2`) with exposure, gamma, contrast, saturation, and tint. Automatically appended at the end of `endScene()` whenever HDR rendering is active and no explicit `toneMap` pass is queued.
- **Depth-Aware Depth-of-Field (`focalShift`):** Supports both classic 2.5HD tilt-shift (`uUseDepth: 0.0`) and true depth-buffer Circle-of-Confusion DoF (`uUseDepth: 1.0`, `uFocusDistance`, `uFocusDepthRange`) reading `uDepthTexture`.
- **Anti-Aliasing (`fxaa`), Depth-Buffer SSAO (`ssao`) & Volumetric Light Shafts (`lightShafts`):** Built-in FXAA 3.11-style luma edge smoothing, 8-tap rotated depth-buffer Screen-Space Ambient Occlusion (`uDepthTexture`), and depth-masked radial screen-space god-rays.
- **2.5D HD Surface Maps, Indirect Bounce & Contact Shadows (Phase 2B):** `fs.js` supports tangent-space normal maps (`uUseNormalMap`/`uNormalMap`/`uNormalStrength` on `TEXTURE3`), emissive maps (`uUseEmissiveMap`/`uEmissiveMap`/`uEmissiveStrength` on `TEXTURE4`), and hemisphere/sun-ground indirect bounce (`uBounceStrength`). `Sprite.js` loads optional `normalMapSrc`/`emissiveMapSrc` textures, and `ShadowManager` renders always-grounded sprite contact shadows (`contactShadow`) alongside directional PCF shadows.
- **Hybrid PBR, Surface Wetness, Sort Layers, Decals & Pixel-Art Scaling (Phase 3):** `fs.js` uses a Cook-Torrance GGX microfacet specular term paired with global surface wetness (`uWetness` — darkening albedo and boosting specular sheen/roughness tightness). Entities support explicit `SORT_LAYERS` (`background`, `ground`, `default`, `character`, `foreground`, `overlay`) plus per-entity clip-space `uDepthBias`. `DecalManager` (`src/engine/core/render/DecalManager.js`) renders procedural ground decals (`rune`, `scorch`, `crater`, `blood`, `puddle`, `ring`) with full PixoScript lifecycle (`spawn_decal`, `remove_decal`, `get_decal_count`, `clear_decals`). `RenderManager.setPixelArtScaling(enabled)` configures crisp nearest-neighbor/integer canvas presentation alongside MSAA/FXAA.
- **Game Feel & GPU Secondary Motion (Phase 4):** `InputManager` provides action input buffering (`bufferAction`, `consumeBufferedAction`) and Web Gamepad haptics (`triggerHaptics`); `PhysicsBody` provides jump coyote time (`coyoteTimeMs`, `canCoyoteJump`); `Sprite.js` supports foot-anchored elastic squash & stretch (`triggerSquashStretch`); and `vs.js` drives GPU wind-sway vertex displacement via `uWindStrength`, `uWindDirection`, `uTime`, and per-entity `swayWeight`.
- **Spatial Reverb, Chunk Streaming, Frame Profiling & Shader Precaching (Phase 5):** `AudioSystem` supports algorithmic convolution reverb presets (`none`, `outdoor`, `room`, `hall`, `cavern`, `cathedral`), 3D spatial reverb zones (`addReverbZone` / `updateReverbZones` ticked per frame in `GLEngine.render()`), and surface-aware footsteps (`playFootstep`). `Zone` and `ZoneRenderer` support named biome/state layer visibility toggles (`setLayerVisible`) and radial chunk culling (`chunkStreamRadius`) using chunk `center`/`radius` bounds built in `ZoneMeshBuilder`. `RenderStats.recordFrameTime()` tracks rolling 60-frame budget reports (`avgFrameMs`, `p95FrameMs`, `fps`, `withinBudget`), and `RenderManager.precacheShaders()` warms core/effect/post shader programs upfront.
- **Fog:** `fogEnabled`, `fogColor`, `fogNear`, `fogFar`, `fogHeightFalloff` — evaluated with projection-independent `vCameraDist` from `vs.js` so both 3D perspective and 2D ortho views stay clean.

## Single-Renderer Unification & Shared Debug Overlays

Both the runtime engine and the Studio Map Editor viewport now share a single WebGL rendering pipeline in `packages/core-js`:

- **`UnifiedViewportRenderer.js` (`src/engine/core/render/UnifiedViewportRenderer.js`):** Runs the exact same `core-js` rendering pipeline as the live runtime: canonical `vs.js`/`fs.js` shaders, `resolveAtmosphereConfig`, `LightManager` light normalization (zeroed inactive slots, unscaled color + density), real `ShadowManager` directional depth shadow pass, real `EffectManager` HDR/MSAA/Dual-Kawase/ToneMap/SSAO/DoF post-processing via `ZonePostEffects.applyPostEffects`, and optional `uShowGrid` / `uHeightHeatmap` debug uniforms gated to `0.0` at runtime. `packages/editor/src/map-editor/render/mapWebGLRenderer.js` is a thin facade delegating directly to `UnifiedViewportRenderer`.
- **`ViewportMeshBuilder.js` (`src/engine/core/render/ViewportMeshBuilder.js`):** Shared static terrain, cliff-skirt, multi-level structure (`emitMultiLevelStructure`), effective-elevation, and 2D/3D ray-box picking (`screenToCell`) implementation.
- **`DebugOverlayRenderer.js` (`src/engine/core/debug/DebugOverlayRenderer.js`):** Canonical 3D WebGL debug & editor overlay renderer wired into both `UnifiedViewportRenderer` (editor halos, cell attributes, ground contact shadows, entity/light/emitter markers, trigger volumes) and `RenderManager.debugOverlay` (runtime grid/heatmap toggles via `setDebugOverlayOptions`, immediate-mode `drawBox` / `drawMarker` / `drawTriggerVolume`, and `renderDebugOverlays(zone)`).

## Known Divergences

1. **Two transition engines**: Shader transitions and pixel transitions are separate code paths. `PxcPlayer.doTransition` prefers pixel transitions for known names, but the `pixos.play_transition` PixoScript binding checks `engine.playPixelTransition` first, then falls back to `renderManager.startTransition`. The two systems can produce different visual results for the same-named effect.
2. **Unknown transition names degrade silently**: `doTransition` warns and falls back to `fade`. A creator authoring `@transition diamond_wipe` in a `.pxc` file will get a plain fade without any editor-time error.
3. **`@camera` subcommand coverage**: `handleCameraCommand` supports `shake`, `zoom`, `pan`, `pop`, `bind`/`follow`, `unbind`, `focus`, `reset`, `target`, `spline`, `rail`. Unknown subcommands are silently ignored.
