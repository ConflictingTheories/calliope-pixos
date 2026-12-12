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

| Command                      | Purpose                                                                                              |
| :--------------------------- | :--------------------------------------------------------------------------------------------------- |
| `SPEAKER: text`              | Standard dialogue box with speaker name and expression                                               |
| `*SPEAKER: text`             | Dramatic character cut-in portrait                                                                   |
| `@live3d on / off`           | Stage the cutscene directly inside the active 2.5D/3D Zone                                           |
| `@camera zoom / pan / shake` | Smooth camera rails, tactical zoom-ins, and impact shakes                                            |
| `@sprite <id> move / anim`   | Direct NPC and hero movement or animations on the live map                                           |
| `@vfx <preset-or-file>`      | Fire a native PixoSpritz pixel-art VFX burst (`summon_circle`, `holy_beam`, `dimension_slash`, `meteor_rain`, `supernova`, `spirit_storm`, `sparkle`, etc.) or `.vfx.json` timeline |
| `@transition <type>`         | Crisp pixel transitions (`bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`) |
| `@skybox` / `@atmosphere` / `@fog` | Live-switch 3D skybox shaders (`cosmic`, `sunset`, `neon`, `matrix`, `morning`), atmospheric lighting, and volumetric fog |
| `@bloom` / `@focal` / `@effect` | Control HD-2D tilt-shift depth-of-field (`focalShift`), `bloom`, `radialBlur` speed-lines, `colorGrade`, and `chromaticAberration` with smooth tweening |
| `@light <id> ...`            | Spawn or update dynamic colored point lights in the active 3D scene |
| `@music` / `@sfx`            | Play, crossfade, or trigger OGG/WAV audio cues                                                       |
| `wait <ms>` / `waitInput`    | Pause for beat timing or wait for player confirmation                                                |

---

## 2. Authoring Native Pixel-Art VFX (`.vfx.json`)

Open the **VFX & Skill Editor** from the **Craft** perspective to compose multi-layered pixel-art effects on a millisecond timeline without writing code.

### Built-In Native Pixel-Art Effects

Every effect renders on PixoSpritz's crisp pixel-art canvas (nearest-neighbor scaled, palette-quantized, and frame-locked to your game's art style):

- **Elemental & Ambient Bursts**: `fire`, `embers`, `ice_nova`, `lightning`, `rain`, `sparkle`, `heal_aura`, `power_up`, `void`
- **Boss & Overdrive Cinematic VFX**: `summon_circle`, `holy_beam`, `dimension_slash`, `meteor_rain`, `supernova`, `spirit_storm`
- **Impact Rings & Slashes**: `slash`, `explosion`, `impact`, `dash_blink`
- **Pixel-Art Transitions**: `bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`
- **Camera, Shaders & Hit Feel**: Screen shake, hit-stop freeze frames, `focalShift` tilt-shift DOF, `radialBlur` anime speed lines, `chromaticAberration`, `bloom`, and cutaway zooms (see `packages/demos/astral-sanctum` for full working examples)

### Staging a Multi-Beat Skill or Event Timeline

1. Click **New VFX** (`vfx/sunforge_slash.vfx.json`) in the VFX & Skill Editor.
2. Add tracks along the timeline:
   - `0 ms`: `@camera zoom [distance=10] [pitch=24] [duration=250]`
   - `200 ms`: `@sprite hero anim [name=attack]`
   - `320 ms`: `@vfx mana_slash [target=enemy] [color=#ffd93d]`
   - `350 ms`: `@sfx audio/slash_impact.ogg` + `@camera shake [intensity=0.4] [duration=220]`
3. Click **Preview** to watch the animation live, then **Save** or **Export to `.pxc`** to reuse it directly inside any cutscene or PixoScript (`pixos.play_vfx("vfx/sunforge_slash.vfx.json")`).
