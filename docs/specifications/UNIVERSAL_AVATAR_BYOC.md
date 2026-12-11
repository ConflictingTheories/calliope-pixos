# Universal Avatar & Bring Your Own Character (BYOC) Specification (`.pxa`)

**Status:** Normative v1.0.0 (`packages/specs/src/byoc.js`, `packages/specs/formats/avatar-bundle.schema.json`)

## Concept: A Portable D&D Character Across Every PixoSpritz World

A **`.pxa` (PixoSpritz Universal Avatar)** is a self-contained local character archive that combines a player's **visual identity, accumulated wardrobe/armor/hairstyles, earned items, learned skills, and isolated per-world save logs**. Players can maintain multiple `.pxa` files for different personas (e.g., a serious knight, a chaos mage, a cozy explorer) and bring them into any opt-in BYOC game.

## Archive Layout (`.pxa`)

```
aria-lantern.pxa
├── avatar.json                 # Validated against avatar-bundle.schema.json
├── assets/
│   ├── portrait.png            # Character portrait
│   ├── body.png                # Canonical 'body' overlay sheet
│   ├── outfit.png              # Base outfit sheet
│   └── earned/                 # Local copies of shareable outfits/armor/weapons earned in games
│       └── emberfall_cloak.png
```

## BYOC Game Policy Spectrum (`manifest.byoc`)

Each game chooses how much of a player's accumulated `.pxa` history enters its world:

| Policy             | Level & Stats                                                                                                                                            | Cross-World Wardrobe           | Cross-World Items & Skills                                             | Use Case                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| **`base-only`**    | Resets to Level 1 (`defaultStats`)                                                                                                                       | Allowed (visual identity)      | Forbidden                                                              | Balanced RPGs, competitive campaigns, first-time playthroughs |
| **`universe`**     | Preserved within same/allowed `universeId` (with optional `levelCap` / `statCaps`)                                                                       | Allowed within universe        | Allowed for `shareable: true` items/skills from same/allowed universes | Episodic series & shared creator universes                    |
| **`unrestricted`** | Preserved across all worlds (optional caps)                                                                                                              | All shareable wardrobe allowed | All `shareable: true` items & skills allowed                           | Sandbox worlds, party games, chaotic crossover arenas         |
| **`custom`**       | Fine-grained booleans (`allowCrossWorldWardrobe`, `allowCrossWorldItems`, `allowCrossWorldSkills`, `allowCrossWorldStats`, `allowedTags`, `blockedTags`) | Configurable                   | Configurable                                                           | Specialized game modes                                        |

## Earning & Accumulating Shareable Gear

When a game saves via `commitWorldSaveToAvatar()`:

1. The world's isolated state is written to `saves["<universeId>/<worldId>"]`.
2. Any newly earned wardrobe pieces, items, or skills marked `shareable: true` are copied into the `.pxa`'s persistent `wardrobe[]`, `items[]`, and `skills[]` lists (tagged with `originUniverse`, `originWorld`, and `earnedAt`).
3. Quest-bound or non-shareable items (`shareable: false`) stay strictly inside that world's `saves[...]` namespace and are never exported to other games.

## Security & Sandbox Rules

- All asset paths inside `.pxa` are validated with `isSafeAvatarAssetPath()` (no `..`, no leading `/`, no URI schemes).
- `projectAvatarForWorld()` clamps imported stats against `statCaps` and levels against `levelCap`, and returns `deniedItems` / `deniedSkills` so the player clearly sees what was left at the border.
- Desktop (`packages/player-desktop`) stores avatars under `userData/avatars/` and enforces an explicit user-authorized file allowlist; handheld (`packages/core-c`) stores them under `~/.local/share/pixospritz/avatars/`.
