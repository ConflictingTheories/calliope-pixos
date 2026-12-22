# Directing Cutscenes (`.pxc`) & Pixel-Art VFX

PixoSpritz includes two tightly integrated storytelling & effects tools right inside **PixoSpritz Studio**: **SpritzCut 2.0** (`.pxc`) for directing live-world or portrait cutscenes, and the **VFX & Skill Editor** (`.vfx.json`) for authoring crisp native pixel-art effects and screen transitions.

---

## 1. Directing Cutscenes with SpritzCut 2.0 (`.pxc`)

Open any `.pxc` file in the **Story** perspective to toggle between **Visual Timeline Mode** and **SpritzCut Script Mode**, with a live preview stage right beside your script.

### Basic SpritzCut Syntax

```text
# cutscenes/emberfall_arrival.pxc
@live3d on
@transition iris_in [duration=500]
@music audio/haven_theme.ogg [fade=600]
@camera zoom [target=soraia] [distance=11] [pitch=24] [duration=450]

@sprite soraia anim [name=wave]
SORAIA: Welcome to Emberfall Haven! The Mana lanterns are glowing bright tonight.

@vfx mana_ring [target=soraia] [scale=1.2]
@sfx audio/chime.ogg
*ORIN: Careful — the eastern portal is humming again.

wait 400
@choice "Head to the Sanctum" -> sanctum_route | "Explore the Plaza" -> plaza_route
```

### Core SpritzCut Commands

| Command                            | Purpose                                                                                                                                                                             |
| :--------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SPEAKER: text`                    | Standard dialogue box with speaker name and expression                                                                                                                              |
| `*SPEAKER: text`                   | Dramatic character cut-in portrait                                                                                                                                                  |
| `@live3d on / off`                 | Stage the cutscene directly inside the active 2.5D/3D Zone                                                                                                                          |
| `@camera zoom / pan / shake`       | Smooth camera rails, tactical zoom-ins, and impact shakes                                                                                                                           |
| `@sprite <id> move / anim`         | Direct NPC and hero movement or animations on the live map                                                                                                                          |
| `@vfx <preset-or-file>`            | Fire a native PixoSpritz pixel-art VFX burst (`summon_circle`, `holy_beam`, `dimension_slash`, `meteor_rain`, `supernova`, `spirit_storm`, `sparkle`, etc.) or `.vfx.json` timeline |
| `@transition <type>`               | Crisp pixel transitions (`bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`)                         |
| `@skybox` / `@atmosphere` / `@fog` | Live-switch 3D skybox shaders (`cosmic`, `sunset`, `neon`, `matrix`, `morning`), atmospheric lighting, and volumetric fog                                                           |
| `@bloom` / `@focal` / `@effect`    | Control 2.5HD tilt-shift depth-of-field (`focalShift`), `bloom`, `radialBlur` speed-lines, `colorGrade`, and `chromaticAberration` with smooth tweening                             |
| `@light <id> ...`                  | Spawn or update dynamic colored point lights in the active 3D scene                                                                                                                 |
| `@music` / `@sfx`                  | Play, crossfade, or trigger OGG/WAV audio cues                                                                                                                                      |
| `wait <ms>` / `waitInput`          | Pause for beat timing or wait for player confirmation                                                                                                                               |

---

## 2. Authoring Native Pixel-Art VFX (`.vfx.json`)

Open the **VFX & Skill Editor** from the **Systems** workspace to compose multi-layered pixel-art effects on a millisecond timeline without writing code.

### Built-In Native Pixel-Art Effects

Every effect renders on PixoSpritz's crisp pixel-art canvas (nearest-neighbor scaled, palette-quantized, and frame-locked to your game's art style):

- **Elemental & Ambient Bursts**: `fire`, `embers`, `ice_nova`, `lightning`, `rain`, `snow`, `splash`, `wind_gust`, `earth_spike`, `energy_arc`, `laser_sweep`, `smoke_plume`, `firefly`, `sparkle`, `heal_aura`, `power_up`, `void`
- **Boss & Overdrive Cinematic VFX**: `summon_circle`, `portal_ring`, `holy_beam`, `dimension_slash`, `meteor_rain`, `supernova`, `spirit_storm`, `charge_orb`, `dark_tendrils`
- **Impact Rings & Slashes**: `slash`, `explosion`, `impact`, `dash_blink`, `shockwave`, `ground_crack`
- **Feedback & Celebration**: `shield_aura`, `confetti`, `star_shower`
- **Pixel-Art Transitions**: `bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`, `clock_wipe`, `vortex_swirl`, `glitch_tear`
- **Camera, Shaders & Hit Feel**: Screen shake, hit-stop freeze frames, `focalShift` tilt-shift DOF, `radialBlur` anime speed lines, `chromaticAberration`, `bloom`, and cutaway zooms (open **Astral Sanctum** from the Pixoverse Gallery and click **Remix in Studio** for full working examples)

### Designed Variants, Cloning & PixoFX (`.pxfx`) Assembly

Every built-in pixel VFX effect—both the 35 base effects and the 12 designed variants (`crimson_flame`, `frost_bloom`, `verdant_spark`, `aether_slash`, `shadow_bolt`, `golden_holy`, `toxic_miasma`, `sakura_drift`, `arcane_sigil`, `storm_fury`, `stardust`, `jade_barrier`)—is authored directly in **PixoFX (`.pxfx`)**, PixoSpritz's native pixel VFX assembly sub-DSL.

Open the **Effect Library** in the VFX & Skill Editor to browse every effect by category, click **+ Insert** to place it at the playhead, or click **`.pxfx`** on any effect card to open its live `.pxfx` assembly in the **PixoFX Workshop**, tweak opcodes/palettes/phases with live `Both`/`Back`/`Front` preview, and save it as `vfx/<name>.pxfx`. See the [PixoFX (`.pxfx`) Specification](../specifications/pxfx.md) and [Tutorial 9: Authoring Custom Pixel VFX with PixoFX](tutorials/09-pixofx-custom-pixel-vfx.md) for the full 27-opcode reference.

### Per-Effect Pixel Controls

Every `@vfx` keyframe accepts shared tuning brackets so you can dial in pixel-perfect looks without editing shaders:

| Parameter                | Effect                                                        |
| :----------------------- | :------------------------------------------------------------ |
| `[scale=1.4]`            | Multiplies effect size (fireball radius, slash reach, etc.)   |
| `[intensity=1.5]`        | Multiplies emissive/glow brightness                           |
| `[duration=0.9]`         | Overrides the effect's lifetime in seconds                    |
| `[count=64]`             | Particle / flame-tongue / chunk count                         |
| `[palette=#fff,#f43f5e]` | Full palette replacement (comma-separated hex)                |
| `[seed=101]`             | Deterministic randomness; change it to reroll a shape         |
| `[loop=true]`            | Ambient looping (rain, snow, embers, fireflies, star showers) |
| `[ambient=true]`         | Anchor to the screen instead of a world position              |

```text
@vfx meteor_rain [x=5] [y=5] [scale=1.6] [count=9] [palette=#fff,#fde047,#f97316,#7f1d1d] [seed=88]
@transition vortex_swirl [duration=700] [color=#090d1a] [accent=#38bdf8]
@skybox neon [timeScale=0.4] [tint=1.0,0.4,0.9]
@atmosphere night
```

### Registering & Playing Custom VFX from Scripts (`.pxs`)

```lua
-- Register a descriptor once, then play it by id anywhere.
pixos.register_vfx_definition({
  id = 'royal_flame',
  base = 'fire',
  label = 'Royal Flame',
  overrides = { palette = { '#fff7ed', '#fdba74', '#ea580c', '#7c2d12' }, count = 40, scale = 1.3 },
})
pixos.play_pixel_vfx('royal_flame', { target = 'boss', scale = 1.5 })

-- Or play a built-in preset directly with inline palette overrides.
pixos.play_pixel_vfx('ice_nova', { x = 5, y = 5, palette = { '#fff', '#67e8f9' } })

-- Introspect and control the overlay.
local defs = pixos.list_pixel_vfx('combat')
pixos.pause_pixel_vfx(true)
pixos.set_pixel_vfx_time_scale(0.35)
pixos.clear_pixel_vfx('embers')

-- Tune atmosphere / skybox uniforms at runtime.
pixos.set_atmosphere_preset('eclipse', { bloom = 0.7 })
pixos.set_skybox_params({ timeScale = 0.5, tint = { 1.0, 0.6, 0.9 } })
```

### Writing Pixel-Art & Atmosphere Shaders (PXSL)

The **Shader Editor** now ships PXSL templates for pixel-art control and sky/atmosphere work. New built-in functions:

| Function                                         | Purpose                                                       |
| :----------------------------------------------- | :------------------------------------------------------------ |
| `snapPixel(uv, grid)`                            | Snap UVs to a logical low-res grid for crisp nearest sampling |
| `bayer4(pixel)` / `dither(value, pixel)`         | 4×4 Bayer ordered dithering for retro gradients               |
| `quantize(color, steps)`                         | Quantize a color to a fixed palette band count                |
| `pixelOutline(tex, uv, texel, thickness, color)` | Crisp 1px sprite outline                                      |
| `composite(src, dst)`                            | Alpha-over composite of an effect onto the scene              |
| `skyGradient(horizon, zenith, elevation)`        | Vertical sky gradient                                         |
| `sunDisc(viewDir, sunDir, size, softness)`       | Sun disc with soft corona                                     |
| `stars(dir, density)`                            | Procedural star field for night skyboxes                      |
| `heightFog(worldY, base, falloff, density)`      | Atmospheric height fog                                        |
| `edgeFade(uv, margin)`                           | Soft fade-out at viewport edges                               |

### Staging a Multi-Beat Skill or Event Timeline

1. Click **New VFX** (`vfx/sunforge_slash.vfx.json`) in the VFX & Skill Editor.
2. Add tracks along the timeline:
   - `0 ms`: `@camera zoom [distance=10] [pitch=24] [duration=250]`
   - `200 ms`: `@sprite hero anim [name=attack]`
   - `320 ms`: `@vfx mana_slash [target=enemy] [color=#ffd93d]`
   - `350 ms`: `@sfx audio/slash_impact.ogg` + `@camera shake [intensity=0.4] [duration=220]`
3. Click **Preview** to watch the animation live, then **Save** or **Export to `.pxc`** to reuse it directly inside any cutscene or PixoScript (`pixos.play_vfx("vfx/sunforge_slash.vfx.json")`).
