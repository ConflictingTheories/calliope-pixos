# Rendering & VFX Internals

PixoSpritz has two rendering subsystems in `packages/core-js`: the WebGL2 render pipeline (`renderManager`, `camera`, `effectManager`, `skyboxManager`, `lightManager`) and the pixel-art VFX overlay system (`PixelVfxOverlayRenderer`). This document describes each, the transition systems, and how they interoperate.

## Render Pipeline (`renderManager`)

**File:** `packages/core-js/src/engine/core/render/manager.js`

`RenderManager` owns the WebGL2 context, scene graph, and per-frame render loop:

- `beginScene(timestamp)` / `endScene(timestamp)` — frame boundaries
- `renderParticles()` — particle system rendering
- `updateTransition()` — active transition advancement
- `startTransition({ effect, direction, duration })` — shader-based transitions (`fade`, `cross`, `swirl`, `blur`, `iris_in`, `iris_out`, `diamond_wipe`, `pixel_dissolve`, `curtain`, `wipe`, etc.)
- `camera` — HD-2D tactical camera with `pushCutaway`, `popCutaway`, `snapYaw`, `bindTarget`, `unbindTarget`, `focusOn`, `enableOrbitMode`, `disableOrbitMode`, `snapshot`, `restore`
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

## Fog / Bloom / Focal Shift

Managed through `RenderManager` and `EffectManager`:

- `fogEnabled`, `fogColor`, `fogNear`, `fogFar` — `@fog` / `@atmosphere`
- Bloom (`uThreshold`, `uIntensity`, `uRadius`) — `@bloom` / `@atmosphere`
- Focal shift (`uFocusY`, `uFocusRange`, `uBlurAmount`, `uBokehBoost`, `uTiltAngle`) — `@focal` / `@atmosphere`

## Known Divergences

1. **Two transition engines**: Shader transitions and pixel transitions are separate code paths. `PxcPlayer.doTransition` prefers pixel transitions for known names, but the `pixos.play_transition` PixoScript binding checks `engine.playPixelTransition` first, then falls back to `renderManager.startTransition`. The two systems can produce different visual results for the same-named effect.
2. **Unknown transition names degrade silently**: `doTransition` warns and falls back to `fade`. A creator authoring `@transition diamond_wipe` in a `.pxc` file will get a plain fade without any editor-time error.
3. **`@camera` subcommand coverage**: `handleCameraCommand` supports `shake`, `zoom`, `pan`, `pop`, `bind`/`follow`, `unbind`, `focus`, `reset`, `target`, `spline`, `rail`. Unknown subcommands are silently ignored.
