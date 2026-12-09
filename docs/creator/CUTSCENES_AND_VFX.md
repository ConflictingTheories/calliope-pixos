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
| `@vfx <preset-or-file>`      | Fire a native PixoSpritz pixel-art VFX burst or `.vfx.json` timeline                                 |
| `@transition <type>`         | Crisp pixel transitions (`fade`, `iris_in`, `iris_out`, `diamond_wipe`, `pixel_dissolve`, `curtain`) |
| `@music` / `@sfx`            | Play, crossfade, or trigger OGG/WAV audio cues                                                       |
| `wait <ms>` / `waitInput`    | Pause for beat timing or wait for player confirmation                                                |

---

## 2. Authoring Native Pixel-Art VFX (`.vfx.json`)

Open the **VFX & Skill Editor** from the **Craft** perspective to compose multi-layered pixel-art effects on a millisecond timeline without writing code.

### Built-In Native Pixel-Art Effects

Every effect renders on PixoSpritz's crisp pixel-art canvas (nearest-neighbor scaled, palette-quantized, and frame-locked to your game's art style):

- **Elemental Bursts**: Fire bursts, ember showers, frost shards, lightning bolts, and mana sparkles
- **Impact Rings & Slashes**: Expanding shockwaves, arcane rune circles, and sword slash arcs
- **Pixel-Art Transitions**: Iris wipes, diamond wipes, pixel dissolves, and horizontal curtains
- **Camera & Hit Feel**: Screen shake, flash tints, hit-stop freeze frames, and cutaway zooms

### Staging a Multi-Beat Skill or Event Timeline

1. Click **New VFX** (`vfx/sunforge_slash.vfx.json`) in the VFX & Skill Editor.
2. Add tracks along the timeline:
   - `0 ms`: `@camera zoom [distance=10] [pitch=24] [duration=250]`
   - `200 ms`: `@sprite hero anim [name=attack]`
   - `320 ms`: `@vfx mana_slash [target=enemy] [color=#ffd93d]`
   - `350 ms`: `@sfx audio/slash_impact.ogg` + `@camera shake [intensity=0.4] [duration=220]`
3. Click **Preview** to watch the animation live, then **Save** or **Export to `.pxc`** to reuse it directly inside any cutscene or PixoScript (`pixos.play_vfx("vfx/sunforge_slash.vfx.json")`).
