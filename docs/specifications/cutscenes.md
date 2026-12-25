# SpritzCut 2.0 (`.pxc`) Specification & Reference

SpritzCut (`.pxc`) is the declarative cutscene scripting format used across PixoSpritz Studio and the PixoSpritz Console runtime.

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

## Complete Directive Reference

### Stage, Characters & Dialogue

| Directive    | Syntax / Example                                                              | Description                                                                                                                                                                                              |
| :----------- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@backdrop`  | `@backdrop textures/room.png [fadeIn=800]`                                    | Set or fade in a 2D backdrop image.                                                                                                                                                                      |
| `@char`      | `@char HERO sprite=characters/male [slot=left]`                               | Register or configure a character portrait/actor with optional stage slot (`left`, `center`, `right`).                                                                                                   |
| `@speaker`   | `@speaker HERO [position=left]`                                               | Set active speaker identity and portrait for subsequent dialogue.                                                                                                                                        |
| `@portrait`  | `@portrait HERO textures/portraits/hero.png [position=left,expression=happy]` | Set, update, or clear (`@portrait clear`) the active character portrait and expression without redefining `@char`.                                                                                       |
| `@cutin`     | `@cutin HERO "Hold everything!" [position=right,expression=determined]`       | Directive form of `*SPEAKER:` dramatic cut-in dialogue.                                                                                                                                                  |
| `@text`      | `@text "Chapter 1: Dawn"`                                                     | Display standalone narration or title overlay text.                                                                                                                                                      |
| `@bubble`    | `@bubble HERO "Over here!" [duration=2000,style=shout]`                       | Show an in-world floating speech bubble above a sprite or 3D object without opening the bottom HUD textbox (`style`: `default`, `thought`, `shout`, `whisper`, `emote`, `system`; pass `clear` to hide). |
| `@stagemode` | `@stagemode overlay` / `@stagemode theater`                                   | Switch cutscene presentation stage mode.                                                                                                                                                                 |
| `@live3d`    | `@live3d on` / `@live3d off`                                                  | Toggle live 3D WebGL world rendering behind dialogue.                                                                                                                                                    |

### Camera, Sprites, World & Actions

| Directive | Syntax / Example                                                                                                   | Description                                                                                                                         |
| :-------- | :----------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| `@camera` | `@camera zoom target=avatar [distance=11,pitch=22,duration=450]` / `@camera rail (4,6,0) (10,6,0) [duration=1400]` | Move, zoom, focus, pan, roll, rail-follow, shake, or reset the 3D camera.                                                           |
| `@sprite` | `@sprite hero path (4,6) (8,5) [duration=1200,ease=smoothstep]`                                                    | Control an in-world sprite (`moveTo`, `walk`, `path`, `spline`, `face`, `anim`, `show`, `hide`).                                    |
| `@action` | `@action HERO moveTo [x=4,y=5,duration=600]`                                                                       | Execute a stage actor action: `moveTo`, `fadeIn`, `fadeOut`, `shake` (with optional `duration`, `intensity`, `x`, `y`, `z`).        |
| `@do`     | `@do playSfx [name=audio/chime.ogg]`                                                                               | Invoke a runtime hook: `playBgm`, `playSfx`, `playVoice`, `stopBgm`, `stopAll`, `setFlag`, `runScript`, or custom registered hooks. |
| `@script` | `@script scripts/event.pxs`                                                                                        | Execute an external PixoScript file inside the cutscene timeline.                                                                   |
| `@zone`   | `@zone ember_sanctum`                                                                                              | Load or switch the active world zone.                                                                                               |
| `@mode`   | `@mode explore`                                                                                                    | Switch the active gameplay mode.                                                                                                    |

### Audio, VFX & Transitions

| Directive     | Syntax / Example                                                                      | Description                                                                                                                                                                                                                                                                          |
| :------------ | :------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@audio`      | `@audio play [name=audio/theme.ogg,loop=true]`                                        | Control music or sound effect playback.                                                                                                                                                                                                                                              |
| `@music`      | `@music audio/haven_theme.ogg [loop=true]`                                            | Shorthand alias for background music playback (`play`, `stop`, `crossfade`, or direct track path).                                                                                                                                                                                   |
| `@bgm`        | `@bgm audio/haven_theme.ogg [loop=true]`                                              | Canonical alias of `@music` for background music playback.                                                                                                                                                                                                                           |
| `@sfx`        | `@sfx audio/chime.ogg`                                                                | Shorthand alias for one-shot sound effect playback.                                                                                                                                                                                                                                  |
| `@voice`      | `@voice audio/voice/host_01.wav [actor=HOST,blocking=true,volume=1.0]`                | Play voiceover audio on the dialogue channel with optional actor lip-sync metadata.                                                                                                                                                                                                  |
| `@emotion`    | `@emotion HOST smile`                                                                 | Update the active or named character's expression state on the cast stage.                                                                                                                                                                                                           |
| `@subtitle`   | `@subtitle "Live from Emberfall" [speaker=HOST,duration=2500]` / `@subtitle clear`    | Display or clear broadcast captions (also exportable as `.srt` / `.vtt`).                                                                                                                                                                                                            |
| `@transition` | `@transition dimension_crack [duration=550]` / `@transition white_out [duration=420]` | Play a pixel-art transition (`bayer_fade`, `iris_wipe`, `scanline_wipe`, `battle_shatter`, `pixelate_dissolve`, `radial_flash`, `dimension_crack`, `white_out`) or WebGL shader transition (`fade`, `wipe`, `dissolve`, `blur`, `zoom`, `iris`).                                     |
| `@flash`      | `@flash [color=#ffffff,duration=200,intensity=0.85]`                                  | Shorthand alias for `@effect flash` to trigger a timed screen impact flash.                                                                                                                                                                                                          |
| `@vfx`        | `@vfx dimension_slash 9 3 1.2` / `@vfx supernova 9 3 1.3`                             | Trigger a pixel-art VFX preset (`slash`, `explosion`, `impact`, `fire`, `lightning`, `ice_nova`, `heal_aura`, `void`, `power_up`, `rain`, `embers`, `sparkle`, `summon_circle`, `holy_beam`, `dimension_slash`, `meteor_rain`, `supernova`, `spirit_storm`) or `.vfx.json` timeline. |
| `@effect`     | `@effect radialBlur uStrength=0.5 duration=400` / `@effect radialBlur disable`        | Enable, tween, or disable any post-processing shader (`bloom`, `focalShift`, `radialBlur`, `colorGrade`, `chromaticAberration`, `vignette`, `displacement`, `crt`, etc.).                                                                                                            |
| `@shader`     | `@shader chromaticAberration uOffset=0.02 duration=350`                               | Alias for `@effect` to configure or tween post-processing shaders.                                                                                                                                                                                                                   |
| `@atmosphere` | `@atmosphere noir [duration=600]` / `@atmosphere dusk [duration=600]`                 | Apply a named 2.5HD atmosphere preset (`astral`, `eclipse`, `celestial`, `clear`, `dawn`, `dusk`, `night`, `storm`, `mist`, `noir`; aliases: `detective`, `monochrome`, `dark`, `sunset`, `sunrise`, `foggy`, `calm`, `holy`) or explicit lighting/fog overrides.                    |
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
| `@jump`                      | `@jump branch_accept`                          | Alias/jump instruction targeting a named label.                        |
| `@branch`                    | `@branch alt_scene [when=flag_name]`           | Conditional or unconditional branch to a target label.                 |
| `@choice` / `?`              | `@choice "Proceed?"` followed by `? Yes -> go` | Present interactive player choices branching to labels.                |
| `@set`                       | `@set met_elder=true`                          | Set a persistent game flag.                                            |
| `@if` / `@else` / `@endif`   | `@if met_elder == true` ... `@endif`           | Conditional branching against game flags.                              |
| `@parallel` / `@endparallel` | `@parallel` ... `@endparallel`                 | Run enclosed commands concurrently until all complete.                 |
| `@sync`                      | `@sync`                                        | Synchronization barrier between concurrent cutscene beats.             |
| `@end`                       | `@end`                                         | End cutscene execution and run cleanup.                                |

## Studio Preview vs. In-Game Playback

- **Studio Preview Stage**: Previews `.pxc` scripts with live 2.5HD dioramas, multi-slot L/C/R cast portraits, expression badges, `@subtitle` captions, `@voice` lip-sync activity, a 6-lane synchronized timeline, aspect-ratio framing (`16:9`/`9:16`/`1:1`/`4:5`), safe-zone guides, `.srt`/`.vtt` export, and video+audio export.
- **In-Game Runtime**: Executes the full SpritzCut 2.0 directive set in-game with deterministic playback and cleanup. Use **Playtest (`Ctrl+T`)** in Studio to verify live 3D cutscenes in context.

## Expressions & Positions

- **Expressions**: `smile`, `sad`, `annoyed`, `shocked`, `neutral`, `smirk`, `worried`, `tired`
- **Positions**: `left`, `right`, `center`, `top-left`, `top-right`, `top-center`

## Related Documentation

- **Studio IDE Guide (Story Perspective -> Cutscene Director)**: [Studio IDE Guide](../creator/STUDIO_IDE.md)
- **Getting Started**: [Getting Started Guide](../GETTING_STARTED.md)
- **Spritz Archive Spec**: [SPRITZ_FORMAT.md](../../packages/specs/SPRITZ_FORMAT.md)
