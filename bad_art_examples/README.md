# Bad Art Examples (Preserved Post-Mortem)

This directory preserves the procedural outputs and scripts from Pass 1 as an explicit negative reference for what **does not** meet the PixoSpritz visual standard.

## Why These Outputs Were Rejected

1. **Primitive procedural geometry (`scripts/pixospritz-art-kit.mjs`):**
   - Built tiles, props, portraits, and panel borders from crude `ctx.rect` / `ctx.bevelRect` / sine-wave stripes and harsh algorithmic outlines.
   - Produced flat, blocky, repetitive textures that clash sharply with PixoSpritz's hand-authored/painterly 2.5D HD RPG art direction.
2. **Blind, unbalanced engine/demo overrides (`scripts/formalize-demos.mjs`):**
   - Injected aggressive `postProcessing` (`bloom` with low thresholds `0.68-0.80` and high intensity, `colorGrade` pre-toneMap exposure) and `shadows` across every demo manifest.
   - Mutated demo `tileset.json` (`tileSize` / `tileLights` / `tileMetadata.flags.solid` on extra/animated tiles) and `sprites/*.json` (`boundingBox` / `collisionType`), hurting visual readability and battle/zone behavior.

## Permanent Rule

**Never** use primitive procedural JS rectangle/shape generators to produce or overwrite PixoSpritz brand art, sprites, portraits, tilesets, or UI assets. Genuine art assets must be high-craft (hand-authored or curated AI-generated pilot sheets reviewed and approved visually before integration).
