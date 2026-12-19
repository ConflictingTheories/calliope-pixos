# SpritzCut 2.0 (`.pxc`) Specification & Reference

SpritzCut (`.pxc`) is the declarative cutscene scripting DSL parsed by `packages/core-js/src/engine/core/cutscene/PxcParser.js` and executed at runtime by `PxcPlayer.js`.

## Basic Syntax

- **Comments**: `# This is a comment`
- **Dialogue**: `SPEAKER: [expression=smile,position=left] Text`
- **Multi-line Dialogue**:
  ```text
  SPEAKER: [expression=neutral,position=left]
  """
  Multiple lines of dialogue
  """
  ```
- **Cutin (Dramatic Moment)**: `*SPEAKER: [cutin=size=large,expression=shocked] Text`
- **Choice Options**: Lines starting with `? Label -> target_label` following `@choice`
- **Wait**: `wait 1000`, `@wait 1000`, or `waitInput`
- **Parameters**: Bracketed key-value pairs `[key=value,other="quoted, value",pos=1,2,3]` or inline `key=value` pairs on supported directives (`@camera`, `@char`).

## Complete Directive Reference (`PxcParser`)

### Stage, Characters & Dialogue

| Directive    | Syntax / Example                                        | Description                                                                                                                                                                                              |
| :----------- | :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@backdrop`  | `@backdrop textures/room.png [fadeIn=800]`              | Set or fade in a 2D backdrop image (alias: `@set_backdrop`).                                                                                                                                             |
| `@char`      | `@char HERO sprite=characters/male`                     | Register or configure a character portrait/actor (alias: `@show_cutout`).                                                                                                                                |
| `@speaker`   | `@speaker HERO [position=left]`                         | Set active speaker identity and portrait for subsequent dialogue.                                                                                                                                        |
| `@text`      | `@text "Chapter 1: Dawn"`                               | Display standalone narration or title overlay text.                                                                                                                                                      |
| `@bubble`    | `@bubble HERO "Over here!" [duration=2000,style=shout]` | Show an in-world floating speech bubble above a sprite or 3D object without opening the bottom HUD textbox (`style`: `default`, `thought`, `shout`, `whisper`, `emote`, `system`; pass `clear` to hide). |
| `@stagemode` | `@stagemode overlay` / `@stagemode theater`             | Switch cutscene presentation stage mode.                                                                                                                                                                 |
| `@live3d`    | `@live3d on` / `@live3d off`                            | Toggle live 3D WebGL world rendering behind dialogue.                                                                                                                                                    |

### Camera, Sprites, World & Actions

| Directive | Syntax / Example                                                                                  | Description                                                                                                                         |
| :-------- | :------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------- |
| `@camera` | `@camera zoom target=avatar [distance=11,pitch=22,duration=450]` / `@camera reset [duration=350]` | Move, zoom, focus, pan, shake, or reset the 3D camera.                                                                              |
| `@sprite` | `@sprite hero moveTo [x=8,y=5,duration=600]`                                                      | Control an in-world sprite (`moveTo`, `walk`, `face`, `anim`, `show`, `hide`).                                                      |
| `@action` | `@action HERO moveTo [x=4,y=5,duration=600]`                                                      | Execute a stage actor action: `moveTo`, `fadeIn`, `fadeOut`, `shake` (with optional `duration`, `intensity`, `x`, `y`, `z`).        |
| `@do`     | `@do playSfx [name=audio/chime.ogg]`                                                              | Invoke a runtime hook: `playBgm`, `playSfx`, `playVoice`, `stopBgm`, `stopAll`, `setFlag`, `runScript`, or custom registered hooks. |
| `@zone`   | `@zone ember_sanctum`                                                                             | Load or switch the active world zone (alias: `@load_zone`).                                                                         |
| `@mode`   | `@mode explore`                                                                                   | Switch the active gameplay mode.                                                                                                    |

### Audio, VFX & Transitions

| Directive     | Syntax / Example                                                                      | Description                                                                                                                                                                                                                                                                          |
| :------------ | :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@audio`      | `@audio play [name=audio/theme.ogg,loop=true]`                                        | Control music or sound effect playback.                                                                                                                                                                                                                                              |
| `@music`      | `@music audio/haven_theme.ogg [loop=true]`                                            | Shorthand alias for background music playback.                                                                                                                                                                                                                                       |
| `@sfx`        | `@sfx audio/chime.ogg`                                                                | Shorthand alias for one-shot sound effect playback.                                                                                                                                                                                                                                  |
| `@transition` | `@transition dimension_crack [duration=550]` / `@transition white_out [duration=420]` | Play a pixel-art transition (`bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`) or WebGL shader transition (`fade`, `wipe`, `dissolve`, `blur`, `zoom`, `iris`).                                     |
| `@vfx`        | `@vfx dimension_slash 9 3 1.2` / `@vfx supernova 9 3 1.3`                             | Trigger a pixel-art VFX preset (`slash`, `explosion`, `impact`, `fire`, `lightning`, `ice_nova`, `heal_aura`, `void`, `power_up`, `rain`, `embers`, `sparkle`, `summon_circle`, `holy_beam`, `dimension_slash`, `meteor_rain`, `supernova`, `spirit_storm`) or `.vfx.json` timeline. |
| `@effect`     | `@effect radialBlur uStrength=0.5 duration=400` / `@effect radialBlur disable`        | Enable, tween, or disable any post-processing shader (`bloom`, `focalShift`, `radialBlur`, `colorGrade`, `chromaticAberration`, `vignette`, `displacement`, `crt`, etc.).                                                                                                            |
| `@shader`     | `@shader chromaticAberration uOffset=0.02 duration=350`                               | Alias for `@effect` to configure or tween post-processing shaders.                                                                                                                                                                                                                   |
| `@atmosphere` | `@atmosphere sunIntensity=0.5 fogDensity=0.22`                                        | Update live 3D atmosphere lighting, sun direction/color, and ambient balance.                                                                                                                                                                                                        |
| `@fog`        | `@fog color=#1b1038 density=0.18`                                                     | Configure live 3D volumetric fog color, density, and height falloff.                                                                                                                                                                                                                 |
| `@bloom`      | `@bloom intensity=0.72 threshold=0.52 radius=2.2`                                     | Configure or tween post-processing bloom glow (`intensity=0` disables).                                                                                                                                                                                                              |
| `@focal`      | `@focal focus=0.48 range=0.16 blur=0.5`                                               | Configure 2.5HD tilt-shift depth-of-field focal plane (`blur=0` disables).                                                                                                                                                                                                           |
| `@skybox`     | `@skybox cosmic` / `@skybox neon` / `@skybox sunset`                                  | Switch the active 3D skybox shader (`cosmic`, `sunset`, `morning`, `sky`, `neon`, `matrix`, `texture`).                                                                                                                                                                              |
| `@light`      | `@light flare pos=9,3,3 color=#5ce1ff radius=10 intensity=1.6`                        | Spawn or update a dynamic point light in the active 3D scene.                                                                                                                                                                                                                        |
| `@damage`     | `@damage hero 42 [crit=true]`                                                         | Spawn a floating damage/heal number in world space.                                                                                                                                                                                                                                  |
| `@hitstop`    | `@hitstop 120`                                                                        | Freeze simulation for impact emphasis (ms).                                                                                                                                                                                                                                          |
| `@timescale`  | `@timescale 0.25 [duration=800]`                                                      | Temporarily scale simulation speed (restored automatically on cleanup/skip).                                                                                                                                                                                                         |

### Flow Control, State & Timing

| Directive                    | Syntax / Example                               | Description                                                            |
| :--------------------------- | :--------------------------------------------- | :--------------------------------------------------------------------- |
| `@wait` / `wait`             | `@wait 1000` / `waitInput`                     | Pause for milliseconds or wait for player input (cancellable on skip). |
| `@label`                     | `@label branch_accept`                         | Define a jump target label.                                            |
| `@goto`                      | `@goto branch_accept`                          | Jump unconditionally to a label.                                       |
| `@choice` / `?`              | `@choice "Proceed?"` followed by `? Yes -> go` | Present interactive player choices branching to labels.                |
| `@set`                       | `@set met_elder=true`                          | Set a persistent game flag.                                            |
| `@if` / `@else` / `@endif`   | `@if met_elder == true` ... `@endif`           | Conditional branching against game flags.                              |
| `@parallel` / `@endparallel` | `@parallel` ... `@endparallel`                 | Run enclosed commands concurrently until all complete.                 |
| `@sync`                      | `@sync`                                        | Synchronization barrier between concurrent cutscene beats.             |
| `@end`                       | `@end`                                         | End cutscene execution and run cleanup.                                |

## Preview vs. Runtime Scope

- **Studio Preview Stage (`CutscenePlayer.jsx`)**: Parses `.pxc` scripts with the shared `PxcParser` to preview dialogue, portraits, cutins, timing, choices, and 2D backdrop transitions.
- **Full Engine Runtime (`PxcPlayer.js` in `core-js`)**: Executes the full SpritzCut 2.0 directive set including `@live3d`, `@camera`, `@sprite`, `@vfx`, `@damage`, `@hitstop`, `@timescale`, `@zone`, and `@mode`. Use **Playtest (`Ctrl+T`)** to verify live 3D cutscenes in context.

## Expressions & Positions

- **Expressions**: `smile`, `sad`, `annoyed`, `shocked`, `neutral`, `smirk`, `worried`, `tired`
- **Positions**: `left`, `right`, `center`, `top-left`, `top-right`, `top-center`

## Examples

See working cutscenes inside the bundled demos:

- `packages/demos/emberfall-haven/cutscenes/`
- `packages/demos/verdant-sanctum/cutscenes/`
- `packages/demos/aether-chronicles/cutscenes/`

## Related Documentation

- **Studio IDE Guide (Story Perspective -> Cutscene Director)**: [Studio IDE Guide](../creator/STUDIO_IDE.md)
- **Getting Started**: [Getting Started Guide](../GETTING_STARTED.md)
- **Spritz Archive Spec**: [SPRITZ_FORMAT.md](../../packages/specs/SPRITZ_FORMAT.md)
