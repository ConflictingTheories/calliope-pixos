# Skyward Citadel

**Tier:** Tier 1 — Flagship Showcase  
**Genre:** 2.5HD Action-Platformer  
**Version:** `1.0.0` · **Format:** `.pxz` (Spritz `1.2.0`)  
**HUD Theme:** `cobalt-filigree`

## Overview

Action-Platformer showcase built with real 3D .obj/.mtl/.glb assets, multi-action 2.5HD sprites (walk, run, jump, attack, pickup, talk), real-time enemy combat, and multi-tier 3D maps.

## Contents Snapshot

| Asset Category                     | Count |
| ---------------------------------- | ----: |
| Map JSON files (`maps/`)           |     8 |
| Cutscenes (`cutscenes/*.pxc`)      |     3 |
| Audio assets (`audio/`)            |     7 |
| 3D Models (`models/`)              |    40 |
| VFX definitions (`vfx/`)           |     2 |
| Trigger scripts (`triggers/*.pxs`) |     7 |
| Mode scripts/configs (`modes/`)    |     4 |

## Entry Zones

- `sunlit_keep`

## Cutscenes

- `cutscenes/lyra_talk.pxc`
- `cutscenes/sentinel_challenge.pxc`
- `cutscenes/victory.pxc`

## Audio Assets

- `audio/music/skyward_theme.ogg`
- `audio/sfx/cat_meow_high.wav`
- `audio/sfx/cat_meow_low.wav`
- `audio/sfx/cat_purr.wav`
- `audio/sfx/jump.ogg`
- `audio/sfx/pickup.ogg`
- `audio/sfx/slash.ogg`

## Inspect & Play

Open in **PixoSpritz Console** or **PixoSpritz Studio**, or inspect the packaged cartridge:

```sh
node ../../packages/specs/bin/spritz.cjs inspect skyward-citadel.pxz
```

## License

See repository root `LICENSE` (PixoSpritz Dual License).
