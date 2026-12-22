# PixoFX (`.pxfx`) Specification

PixoFX (`.pxfx`) is PixoSpritz's compact, deterministic **Pixel VFX Assembly** sub-DSL and the **single unified runtime** behind every built-in and custom pixel-art visual effect in the engine. Every effect compiles directly onto `PixelVfxBuffer`'s integer-snapped dual framebuffer (`color` + additive `light`), giving creators full pixel-art fidelity without writing JavaScript or WebGL code.

PixoFX completes the PixoSpritz four-format creative suite:

| Format                       | Purpose                                                              |
| ---------------------------- | -------------------------------------------------------------------- |
| **PixoShaderLang (`.pxsl`)** | GPU vertex/fragment shaders, custom skyboxes, and post-processing    |
| **PixoScript (`.pxs`)**      | Gameplay logic, triggers, NPC/object behaviors, state, and callbacks |
| **PixoCut (`.pxc`)**         | Cutscenes, movies, podcasts, dioramas, and scene choreography        |
| **PixoFX (`.pxfx`)**         | Pixel-art VFX assembly, skill impacts, spells, fractals, and weather |

## Quick Example

```pxfx
; Pixel Explosion — shockwave ring, radial Bayer-dissolving fireball, and flying chunks
FX "explosion"
CATEGORY combat
DURATION 0.70
SEED 202
PALETTE #fffbeb #fde047 #f97316 #dc2626 #475569

PHASE 0.00 0.75 back
  RING     x=0 y=4 rx=6..40 ry=3..18 col=1..2 glow=2 thick=2

PHASE 0.00 1.00 front
  FIREBALL x=0 y=0 r=18 rise=6 glow=2
  BURST    n=18 x=0 y=0 speed=18..52 grav=44 col=1..4 glow=2 size=1..2
```

## File Structure & Comments

- Plain UTF-8 text files stored under `vfx/<id>.pxfx` inside a `.pxz` cartridge.
- Line comments begin with `;` or `//` (or `#` when not immediately followed by a 3–6 digit hex color).
- Blank lines and leading/trailing indentation are ignored.

## Header Directives

| Directive     | Syntax                  | Description                                                                                                                     |
| ------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `FX` / `NAME` | `FX "<id>"`             | Unique lowercase effect identifier used by `@vfx` and `pixos.play_pixel_vfx`.                                                   |
| `CATEGORY`    | `CATEGORY <cat>`        | Library category (`combat`, `elements`, `magic`, `feedback`, `environment`, `custom`).                                          |
| `DURATION`    | `DURATION <sec>`        | Total playback duration in seconds (`0.05`–`15.0`, default `0.75`).                                                             |
| `SEED`        | `SEED <int>`            | Deterministic PRNG seed for repeatable particle/fractal shapes.                                                                 |
| `LOOP`        | `LOOP <true\|false>`    | Loops playback continuously (commonly `true` for ambient weather).                                                              |
| `SPACE`       | `SPACE <world\|screen>` | Coordinate space. `world` anchors to a target/tile; `screen` spans the full viewport (`frame.w × frame.h`) at any aspect ratio. |
| `PALETTE`     | `PALETTE <#hex ...>`    | Ordered hex color slots indexed `0..N` by `col=` and `glow=`. Callers may override `palette` at runtime.                        |

## Phases & Dual-Buffer Layering

```pxfx
PHASE <t0> <t1> [front|back|both]
```

- `<t0>` and `<t1>` are normalized timeline bounds in `[0.0, 1.0]`.
- `back` renders behind the anchored actor/sprite.
- `front` renders in front of the anchored actor/sprite.
- `both` runs in both passes for depth-split 3D opcodes (`VORTEX`, `FLAME`, `METEOR`) that automatically wrap behind and in front of the character.

## Animated Ranges & Easing

Any numeric parameter supports a `from..to` animated range interpolated across the active phase's normalized progress `p ∈ [0, 1]`, controlled by `ease=`:

- `ease=linear` (default)
- `ease=out` (`quadOut` — fast launch, smooth settle)
- `ease=in` (`quadIn` — accelerating pull or implosion)
- `ease=io` (`smoothstep` — smooth pulse in and out)

Color indices (`col=0..3`) also interpolate across palette slots over time or arc progress.

## Native Opcodes Reference

### Core Geometric Primitives

| Opcode             | Key Parameters                                                               | Description                                                               |
| ------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `PIXEL`            | `x`, `y`, `col`, `glow`                                                      | Integer-snapped single pixel plot.                                        |
| `RECT`             | `x`, `y`, `w`, `h`, `col`, `glow`                                            | Filled pixel rectangle centered on `(x, y)`.                              |
| `CIRCLE` / `FLASH` | `x`, `y`, `r`, `col`, `glow`                                                 | Filled pixel disc (ideal for impact cores and flashes).                   |
| `RING`             | `x`, `y`, `rx`, `ry`, `thick`, `col`, `glow`                                 | Elliptical / isometric pixel ring.                                        |
| `LINE` / `BEAM`    | `x0`, `y0`, `x1`, `y1`, `w`, `col`, `glow`                                   | Bresenham pixel line or energy beam.                                      |
| `ARC` / `SLASH`    | `x`, `y`, `r`, `a0`, `a1`, `tilt`, `squash`, `sweep`, `thick`, `col`, `glow` | Tapered `sin(u·π)` crescent blade arc with color grading along the sweep. |

### Particles, Waves, Fractals & Dithering

| Opcode    | Key Parameters                                                                       | Description                                                               |
| --------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `BURST`   | `n`, `speed`, `grav`, `size`, `col`, `glow`, `space`                                 | Radial ballistic pixel burst with gravity and fade.                       |
| `SPARK`   | `n`, `r`, `arm`, `col`, `glow`                                                       | 4-point pixel glint stars and sparkles.                                   |
| `WAVE`    | `r`, `amp`, `freq`, `col`, `glow`                                                    | Animated sinusoidal pixel shockwave ring.                                 |
| `FRACTAL` | `kind=branch\|bolt\|crystal\|koch`, `depth`, `len`, `spread`, `angle`, `col`, `glow` | Recursive pixel fractal (lightning bolts, ground fissures, ice crystals). |
| `SMOKE`   | `n`, `rise`, `spread`, `r`, `col`                                                    | Rising 4×4 Bayer-dithered pixel smoke puffs.                              |
| `DITHER`  | `r`, `density`, `col`, `glow`                                                        | Ordered 4×4 Bayer dither disc.                                            |

### High-Fidelity Composite Pixel Primitives

| Opcode     | Key Parameters                                                                                      | Description                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `FIREBALL` | `x`, `y`, `r`, `rise`, `glow`                                                                       | Multi-band radial fireball (`white → yellow → orange → red → smoke`) with Bayer dither dissolve.      |
| `RAYS`     | `n`, `len`, `squash`, `inward`, `col`, `glow`                                                       | Outward ricochet shards or inward imploding starlight streaks.                                        |
| `SIGIL`    | `pts`, `step`, `rx`, `ry`, `rot`, `col`, `col2`, `glow`                                             | Rotating N-pointed arcane star polygon / rune geometry.                                               |
| `COLUMN`   | `x`, `y`, `w`, `rings`, `glow`                                                                      | Full-height shaded light pillar from top of frame with descending halo rings and Bayer fade.          |
| `CUTS`     | `n`, `len`, `glow`                                                                                  | Staggered multi-angle chromatic-split anime slashes.                                                  |
| `METEOR`   | `n`, `x`, `y`, `glow`                                                                               | Diagonal falling meteors with fiery trails, back shockwave rings, and impact fireballs (`both` pass). |
| `VORTEX`   | `n`, `rx`, `rise`, `spin`, `glow`                                                                   | 3D depth-split orbiting/rising energy vortex (`both` pass).                                           |
| `SPIKES`   | `n`, `h`, `spread`, `glow`                                                                          | Rising shaded crystalline/stone spires with Bayer fade.                                               |
| `FLAME`    | `n`, `spread`, `rise`, `glow`                                                                       | Swaying back/front flame tongues cooling along the palette (`both` pass).                             |
| `STREAKS`  | `n`, `vx`, `vy`, `dx`, `dy`, `col`, `glow`                                                          | Screen-space wrapping rain streaks, snow, and floating embers.                                        |
| `GHOSTS`   | `n`, `dx`, `glow`                                                                                   | Staggered Bayer-dithered speed afterimage silhouettes.                                                |
| `BOLT`     | `x0`, `y0`, `x1`, `y1`, `segs`, `jitter`, `forks`, `w`, `flicker`, `col`, `col2`, `forkcol`, `glow` | Jagged multi-segment lightning/plasma polyline with secondary forks and high-frequency flicker.       |
| `TENDRILS` | `n`, `spread`, `h`, `sway`, `col`, `col2`, `tipcol`, `glow`                                         | Swaying vertical shadow/energy tendrils wrapping behind and in front of the target (`both` pass).     |
| `CALL`     | `<preset_id>`, `scale`                                                                              | Composes any existing built-in or custom `.pxfx` effect inside a phase.                               |

## Built-In Unified `.pxfx` Library

Every built-in pixel VFX effect in PixoSpritz is authored in `.pxfx` and can be inspected, forked, and edited directly inside **VFX & Skill Studio → Effect Library → `.pxfx`**:

- **Combat**: `slash`, `explosion`, `impact`, `dash_blink`, `dimension_slash`, `laser_sweep`, `shockwave`, `ground_crack`
- **Elements**: `fire`, `lightning`, `ice_nova`, `meteor_rain`, `splash`, `wind_gust`, `earth_spike`, `energy_arc`
- **Magic**: `void`, `summon_circle`, `holy_beam`, `supernova`, `spirit_storm`, `portal_ring`, `dark_tendrils`, `charge_orb`
- **Feedback**: `heal_aura`, `power_up`, `sparkle`, `shield_aura`, `confetti`
- **Environment**: `rain`, `embers`, `smoke_plume`, `snow`, `firefly`, `star_shower`
- **Designed Variants**: `crimson_flame`, `frost_bloom`, `verdant_spark`, `aether_slash`, `shadow_bolt`, `golden_holy`, `toxic_miasma`, `sakura_drift`, `arcane_sigil`, `storm_fury`, `stardust`, `jade_barrier`

## Using `.pxfx` Across Studio, Cutscenes & Scripts

- **VFX & Skill Studio**: Open **PixoFX (`.pxfx`)** or click **`.pxfx`** on any Effect Library card to edit with Monaco syntax highlighting, live dual-buffer preview (`Both` / `Back` / `Front`), **Save `.pxfx`** to `vfx/<id>.pxfx`, and **Save & Add Beat** to place it on a `.vfx.json` timeline.
- **PixoCut (`.pxc`)**:
  ```text
  @vfx vfx/solar_lance.pxfx [target=boss] [scale=1.25]
  ```
- **PixoScript (`.pxs`)**:
  ```lua
  pixos.play_pixel_vfx("vfx/solar_lance.pxfx", { targetId = "boss", scale = 1.25 })
  ```
