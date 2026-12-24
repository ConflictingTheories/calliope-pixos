# Prism Sanctuary

**Tier:** Tier 2 — Genre Vertical Slice  
**Genre:** Spatial Puzzle  
**Version:** `1.0.0` · **Format:** `.pxz` (Spritz `1.2.0`)  
**HUD Theme:** `classic-crystal`

## Overview

Flagship 4-chamber 2.5HD Spatial Puzzle Adventure across Marble Sanctum, Hall of Twin Pillars, Twilight Cloister, and the Apex of Light. Features crystal pushing, infinite Undo/Reset, Par Move mastery ratings, shifting day-to-moonlit atmospheres, and 3 SpritzCut 2.0 cutscenes.

**Tags:** `Puzzle`, `Spatial Adventure`, `Sokoban`, `Undo`, `Multi-Chamber`, `Cutscenes`

## Contents Snapshot

| Asset Category                     | Count |
| ---------------------------------- | ----: |
| Map JSON files (`maps/`)           |    12 |
| Cutscenes (`cutscenes/*.pxc`)      |     3 |
| Audio assets (`audio/`)            |     9 |
| 3D Models (`models/`)              |     6 |
| VFX definitions (`vfx/`)           |     1 |
| Trigger scripts (`triggers/*.pxs`) |     3 |
| Mode scripts/configs (`modes/`)    |     3 |

## Entry Zones

- `chamber_alpha`

## Cutscenes

- `cutscenes/chamber_resonance.pxc`
- `cutscenes/sanctuary_awakening.pxc`
- `cutscenes/sanctuary_entry.pxc`

## Audio Assets

- `audio/music/sanctuary.ogg`
- `audio/sfx/beam_activate.wav`
- `audio/sfx/lock.ogg`
- `audio/sfx/prism_solve.wav`
- `audio/sfx/push.ogg`
- `audio/sfx/reset_chamber.wav`
- `audio/sfx/rune_glow.wav`
- `audio/sfx/stone_scrape.wav`
- `audio/sfx/undo_step.wav`

## Inspect & Play

Open in **PixoSpritz Console** or **PixoSpritz Studio**, or inspect the packaged cartridge:

```sh
node ../../packages/specs/bin/spritz.cjs inspect prism-sanctuary-puzzle.pxz
```

## License

See repository root `LICENSE` (PixoSpritz Dual License).
