# Clockwork Manor

**Tier:** Tier 2 — Genre Vertical Slice  
**Genre:** Point-n-Click Adventure  
**Version:** `1.0.0` · **Format:** `.pxz` (Spritz `1.2.0`)  
**HUD Theme:** `storybook-walnut`

## Overview

Flagship 4-zone 2.5HD Noir Detective Mystery across Grand Foyer, Lord Vane's Study, Clockwork Conservatory, and the Secret Vault. Features click-to-walk pathfinding, toggleable Silver-Noir post-processing, a 5-clue Case Board, an 11:45 cipher riddle lock, and 3 SpritzCut 2.0 cutscenes with branching accusations.

**Tags:** `Point-n-Click`, `Noir Mystery`, `Detective`, `Puzzle`, `Multi-Zone`, `Cutscenes`

## Contents Snapshot

| Asset Category                     | Count |
| ---------------------------------- | ----: |
| Map JSON files (`maps/`)           |    12 |
| Cutscenes (`cutscenes/*.pxc`)      |     3 |
| Audio assets (`audio/`)            |     9 |
| 3D Models (`models/`)              |     9 |
| VFX definitions (`vfx/`)           |     1 |
| Trigger scripts (`triggers/*.pxs`) |     8 |
| Mode scripts/configs (`modes/`)    |     3 |

## Entry Zones

- `manor_foyer`

## Cutscenes

- `cutscenes/manor_finale.pxc`
- `cutscenes/manor_intro.pxc`
- `cutscenes/vault_reveal.pxc`

## Audio Assets

- `audio/music/manor_mystery.ogg`
- `audio/sfx/clue.ogg`
- `audio/sfx/door_latch.wav`
- `audio/sfx/magnify_ping.wav`
- `audio/sfx/step.ogg`
- `audio/sfx/thunder_distant.wav`
- `audio/sfx/type_tick.wav`
- `audio/sfx/ui_select.wav`
- `audio/sfx/vault_open.ogg`

## Inspect & Play

Open in **PixoSpritz Console** or **PixoSpritz Studio**, or inspect the packaged cartridge:

```sh
node ../../packages/specs/bin/spritz.cjs inspect clockwork-manor-pnc.pxz
```

## License

See repository root `LICENSE` (PixoSpritz Dual License).
