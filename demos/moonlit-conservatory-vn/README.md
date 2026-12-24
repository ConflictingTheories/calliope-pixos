# Moonlit Conservatory

**Tier:** Tier 2 — Genre Vertical Slice  
**Genre:** Visual Novel  
**Version:** `1.0.0` · **Format:** `.pxz` (Spritz `1.2.0`)  
**HUD Theme:** `illuminated-parchment`

## Overview

Flagship two-scene branching 2.5HD visual novel across a moonlit botanical glasshouse atrium and starlight observatory balcony. Features 8-dir painterly characters, 160x160 illustrated portraits, multi-act SpritzCut 2.0 branching choices, persistent trust/mystery flags, full stage camera controls, and custom starlight_petals.pxfx.

**Tags:** `Visual Novel`, `Branching Narrative`, `SpritzCut`, `Portraits`, `2.5HD`, `Multi-Scene`

## Contents Snapshot

| Asset Category                     | Count |
| ---------------------------------- | ----: |
| Map JSON files (`maps/`)           |     9 |
| Cutscenes (`cutscenes/*.pxc`)      |     3 |
| Audio assets (`audio/`)            |     9 |
| 3D Models (`models/`)              |    15 |
| VFX definitions (`vfx/`)           |     2 |
| Trigger scripts (`triggers/*.pxs`) |     3 |
| Mode scripts/configs (`modes/`)    |     3 |

## Entry Zones

- `conservatory_hall`

## Cutscenes

- `cutscenes/act1_arrival.pxc`
- `cutscenes/act2_confession.pxc`
- `cutscenes/act3_starlight_ending.pxc`

## Audio Assets

- `audio/music/conservatory.ogg`
- `audio/sfx/chime.ogg`
- `audio/sfx/choice.ogg`
- `audio/sfx/choice_confirm.wav`
- `audio/sfx/heart_pulse.wav`
- `audio/sfx/page.ogg`
- `audio/sfx/petal_shimmer.wav`
- `audio/sfx/scene_fade.wav`
- `audio/sfx/trust_up.wav`

## Inspect & Play

Open in **PixoSpritz Console** or **PixoSpritz Studio**, or inspect the packaged cartridge:

```sh
node ../../packages/specs/bin/spritz.cjs inspect moonlit-conservatory-vn.pxz
```

## License

See repository root `LICENSE` (PixoSpritz Dual License).
