# Tutorial 9: Authoring Custom Pixel VFX with PixoFX (`.pxfx`)

**Time:** ~10 minutes  
**Workspaces:** Story · Systems  
**Goal:** Fork a built-in pixel VFX effect in `.pxfx`, craft a custom multi-phase spell effect in the **PixoFX Workshop**, save it into your cartridge, and trigger it in cutscenes and PixoScript.

---

## 1. Inspect Any Built-In Effect in PixoFX

Every built-in pixel VFX effect in PixoSpritz (`explosion`, `slash`, `lightning`, `summon_circle`, `holy_beam`, `supernova`, `rain`, and all designed variants) is written in native **PixoFX (`.pxfx`)** assembly—there is no hidden hardcoded engine version.

1. Open **Story → VFX & Skill Studio** (`vfx-skill-editor`).
2. Click **Effect Library** in the top bar.
3. Search or filter by category (for example, `summon_circle` or `explosion`) and click **`.pxfx`** on the card.
4. The **PixoFX Workshop** opens with that effect's live `.pxfx` source in the editor on the left and its real-time dual-buffer pixel preview on the right.

## 2. Create a Custom Multi-Phase Spell (`vfx/solar_sigil.pxfx`)

Replace the source in the **PixoFX Workshop** with a custom three-phase spell that combines a rotating arcane sigil behind the character (`back`), a depth-split swirling vortex (`both`), and an explosive celestial finisher (`front`):

```pxfx
; Solar Sigil — custom multi-phase pixel VFX
FX "solar_sigil"
CATEGORY magic
DURATION 1.15
SEED 77
PALETTE #ffffff #fef08a #fb923c #dc2626 #7c2d12

PHASE 0.00 0.70 back
  RING   x=0 y=4 rx=6..34 ry=3..15 col=1..2 glow=1 thick=2 ease=out
  SIGIL  x=0 y=4 pts=6 step=2 rx=6..30 ry=3..13 rot=0..3.1 col=1 col2=3 glow=1

PHASE 0.15 0.85 both
  VORTEX n=14 x=0 y=4 rx=26 rise=38 spin=7.5 glow=1

PHASE 0.55 1.00 front
  FIREBALL x=0 y=-4 r=16 rise=4 glow=2
  RAYS     n=16 x=0 y=-4 len=34 squash=0.75 col=0..1 glow=1
  SPARK    n=12 x=0 y=-4 r=6..28 arm=2..1 col=0 glow=0
```

### Live Preview Controls

- Switch between **Both**, **Back**, and **Front** above the preview canvas to verify which elements wrap behind the character (`back`) versus in front (`front`).
- Adjust the scale (`0.75×`–`1.75×`) to check pixel crispness at different sizes.
- Use the **Insert opcode** chips (`+ RING`, `+ BURST`, `+ FRACTAL`, `+ SLASH`, etc.) to quickly append new primitives.

## 3. Save to Your Cartridge & Add as a Skill Beat

1. Click **Save & Add Beat** in the PixoFX Workshop.
2. Studio saves `vfx/solar_sigil.pxfx` directly into your `.pxz` package (visible under **VFX & Skills** in the Asset Catalog) and inserts a `@vfx solar_sigil` beat at the current playhead in your `.vfx.json` skill timeline.
3. Click **Play** on the main VFX stage to preview `solar_sigil` together with camera zoom, hitstop, and damage popups.

## 4. Trigger Your `.pxfx` Effect Anywhere

### In a SpritzCut Cutscene (`.pxc`)

```text
@live3d on
@camera zoom [target=hero] [distance=11] [pitch=22] [duration=350]
@vfx vfx/solar_sigil.pxfx [target=hero] [scale=1.2]
@sfx audio/spell_cast.ogg
```

### In PixoScript (`.pxs`)

```lua
pixos.play_pixel_vfx("vfx/solar_sigil.pxfx", {
  targetId = "hero",
  scale = 1.2,
})
```

### Screen-Space Ambient Weather

For full-viewport weather that adapts automatically to any aspect ratio (16:9, 4:3, or mobile 19.5:9), add `SPACE screen` and `LOOP true`:

```pxfx
FX "aurora_ash"
CATEGORY environment
SPACE screen
LOOP true
DURATION 1.30
SEED 305
PALETTE #a5f3fc #38bdf8 #c084fc

PHASE 0.00 1.00 front
  STREAKS n=34 vx=12 vy=-22 dx=0 dy=0 col=0 glow=1
```

## Reference

See the complete [PixoFX (`.pxfx`) Specification](../../specifications/pxfx.md) for all 27 native opcodes, animated `from..to` ranges, and easing modes.
