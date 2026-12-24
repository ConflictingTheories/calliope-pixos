# Ashen Cathedral

**Tier:** Tier 2 — Genre Vertical Slice  
**Genre:** Souls-Lite Action RPG  
**Version:** `1.0.0` · **Format:** `.pxz` (Spritz `1.2.0`)  
**HUD Theme:** `obsidian-forge`

## Overview

Flagship 5-zone gothic 2.5HD Souls-like Action RPG across Cinder Courtyard, Cloister of Embers, Ossuary Crypt, Ashen Nave, and the Belfry Spire. Features light/heavy combos, i-frame dodge rolls, perfect parry & 2.5x riposte crits, Bonfire leveling, bloodstain soul recovery, relic upgrades, a 2-phase Hollow Prelate boss, and 4 SpritzCut 2.0 cutscenes with branching endings.

**Tags:** `Souls-Lite`, `Action RPG`, `Boss Fight`, `Parry & Riposte`, `Multi-Zone`, `Cutscenes`

## Contents Snapshot

| Asset Category                     | Count |
| ---------------------------------- | ----: |
| Map JSON files (`maps/`)           |    15 |
| Cutscenes (`cutscenes/*.pxc`)      |     4 |
| Audio assets (`audio/`)            |     9 |
| 3D Models (`models/`)              |     9 |
| VFX definitions (`vfx/`)           |     3 |
| Trigger scripts (`triggers/*.pxs`) |     7 |
| Mode scripts/configs (`modes/`)    |     3 |

## Entry Zones

- `cinder_courtyard`

## Cutscenes

- `cutscenes/belfry_epilogue.pxc`
- `cutscenes/cathedral_arrival.pxc`
- `cutscenes/prelate_intro.pxc`
- `cutscenes/prelate_phase2.pxc`

## Audio Assets

- `audio/music/cathedral_boss.ogg`
- `audio/sfx/bonfire_kindle.wav`
- `audio/sfx/boss_stomp.wav`
- `audio/sfx/cathedral_bell.wav`
- `audio/sfx/clang.ogg`
- `audio/sfx/ember_flask.wav`
- `audio/sfx/parry_ring.wav`
- `audio/sfx/roll.ogg`
- `audio/sfx/slash.ogg`

## Inspect & Play

Open in **PixoSpritz Console** or **PixoSpritz Studio**, or inspect the packaged cartridge:

```sh
node ../../packages/specs/bin/spritz.cjs inspect ashen-cathedral-souls.pxz
```

## License

See repository root `LICENSE` (PixoSpritz Dual License).
