/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Single Unified PixoFX (.pxfx) Built-in Library.
 *
 * Every built-in Pixel VFX effect in PixoSpritz is authored directly in native
 * `.pxfx` assembly using the engine's dual-buffer pixel opcodes — one system,
 * zero duplicate implementations, 100% editable in PixoSpritz Studio.
 */

export const BUILTIN_PXFX_EFFECTS = Object.freeze([
  // ---------------------------------------------------------------------------
  // Combat
  // ---------------------------------------------------------------------------
  {
    id: 'slash',
    label: 'Blade Slash',
    category: 'combat',
    description: 'White-hot crescent blade cut with echo trail and sparks.',
    source: `; PixoFX (.pxfx) — Blade Slash
FX "slash"
CATEGORY combat
DURATION 0.42
SEED 101
PALETTE #ffffff #7dd3fc #2563eb

PHASE 0.00 1.00 front
  SLASH  x=0 y=0 r=26 a0=-78 a1=78 tilt=-20 squash=0.65 sweep=1 col=2..0 glow=1 thick=5

PHASE 0.15 0.90 front
  BURST  n=14 x=0 y=0 speed=14..28 grav=6 col=0..1 glow=1 size=1
`,
  },
  {
    id: 'explosion',
    label: 'Pixel Explosion',
    category: 'combat',
    description: 'Multi-stage blast: shockwave, fireball, flying chunks, and smoke.',
    source: `; PixoFX (.pxfx) — Pixel Explosion
FX "explosion"
CATEGORY combat
DURATION 0.70
SEED 202
PALETTE #fffbeb #fde047 #f97316 #dc2626 #475569

PHASE 0.00 0.75 back
  RING     x=0 y=4 rx=6..40 ry=3..18 col=1..2 glow=2 thick=2

PHASE 0.00 1.00 front
  FIREBALL x=0 y=0 r=18 rise=6 glow=2
  BURST    n=18 x=0 y=0 speed=18..52 grav=44 col=1..4 glow=2 size=1..2
`,
  },
  {
    id: 'impact',
    label: 'Hit Impact & Sparks',
    category: 'combat',
    description: 'Crisp impact star burst with directional ricochet shards.',
    source: `; PixoFX (.pxfx) — Hit Impact & Sparks
FX "impact"
CATEGORY combat
DURATION 0.38
SEED 303
PALETTE #ffffff #fde047 #cbd5e1

PHASE 0.00 0.45 front
  SPARK  n=1 x=0 y=0 r=0 arm=9..1 col=0 glow=1

PHASE 0.00 1.00 front
  RING   x=0 y=0 rx=4..22 ry=2..13 col=1..2 glow=1 thick=1
  RAYS   n=12 x=0 y=0 len=28 squash=1 col=0..1 glow=1
`,
  },
  {
    id: 'dash_blink',
    label: 'Dash & Blink Afterimages',
    category: 'combat',
    description: 'Speed silhouettes trailing an actor with pixel dust puffs.',
    source: `; PixoFX (.pxfx) — Dash & Blink Afterimages
FX "dash_blink"
CATEGORY combat
DURATION 0.48
SEED 307
PALETTE #38bdf8 #818cf8 #cbd5e1

PHASE 0.00 0.90 back
  GHOSTS n=4 x=0 y=0 dx=48 glow=0
  BURST  n=8 x=-16 y=0 speed=10..26 grav=2 col=2 size=1
`,
  },
  {
    id: 'dimension_slash',
    label: 'Dimension Sever Slash',
    category: 'combat',
    description: 'Multi-angle screen-splitting anime slashes with chromatic tear.',
    source: `; PixoFX (.pxfx) — Dimension Sever Slash
FX "dimension_slash"
CATEGORY combat
DURATION 0.75
SEED 1212
PALETTE #ffffff #f43f5e #22d3ee #1e1b4b

PHASE 0.00 0.90 front
  CUTS   n=5 x=0 y=0 len=54 glow=1

PHASE 0.52 0.92 front
  RING   x=0 y=0 rx=6..52 ry=6..52 col=0 glow=1 thick=2
  SPARK  n=1 x=0 y=0 r=0 arm=14..1 col=1 glow=1
`,
  },
  {
    id: 'laser_sweep',
    label: 'Laser Sweep',
    category: 'combat',
    description: 'Searing horizontal plasma beam slicing cleanly across the arena.',
    source: `; PixoFX (.pxfx) — Laser Sweep
FX "laser_sweep"
CATEGORY combat
DURATION 0.45
SEED 43
PALETTE #ffffff #f0abfc #a855f7

PHASE 0.00 1.00 front
  BEAM   x0=-16..-160 y0=0 x1=16..160 y1=0 w=3..1 col=2 glow=2 ease=out
  BEAM   x0=-16..-160 y0=0 x1=16..160 y1=0 w=2..1 col=1 glow=1 ease=out
  BEAM   x0=-16..-160 y0=0 x1=16..160 y1=0 w=1 col=0 glow=1 ease=out

PHASE 0.00 0.50 front
  CIRCLE x=0 y=0 r=2 col=0 glow=1
`,
  },

  // ---------------------------------------------------------------------------
  // Elements
  // ---------------------------------------------------------------------------
  {
    id: 'fire',
    label: 'Pixel Fire & Flames',
    category: 'elements',
    description: 'Layered licking flames and rising embers wrapping back and front.',
    source: `; PixoFX (.pxfx) — Pixel Fire & Flames
FX "fire"
CATEGORY elements
DURATION 0.80
SEED 404
PALETTE #fef3c7 #fde047 #f97316 #dc2626

PHASE 0.00 1.00 both
  FLAME  n=28 x=0 y=4 spread=26 rise=34 glow=2
`,
  },
  {
    id: 'lightning',
    label: 'Forked Lightning',
    category: 'elements',
    description: 'Jagged bolt slamming from the sky with chain forks and ground sparks.',
    source: `; PixoFX (.pxfx) — Forked Lightning
FX "lightning"
CATEGORY elements
DURATION 0.50
SEED 505
PALETTE #ffffff #fef08a #7dd3fc

PHASE 0.00 1.00 front
  BOLT   x0=0 y0=-68 x1=0 y1=0 segs=9 jitter=18 forks=2 w=2..1 flicker=24 col=0 col2=1 forkcol=2 glow=2
  RING   x=0 y=0 rx=4..24 ry=2..11 col=1 glow=2 thick=1
`,
  },
  {
    id: 'ice_nova',
    label: 'Frost Nova & Ice Spikes',
    category: 'elements',
    description: 'Crystalline frost ring, rising ice spikes, and glittering shards.',
    source: `; PixoFX (.pxfx) — Frost Nova & Ice Spikes
FX "ice_nova"
CATEGORY elements
DURATION 0.72
SEED 601
PALETTE #f0f9ff #7dd3fc #0284c7

PHASE 0.00 1.00 back
  RING   x=0 y=0 rx=6..36 ry=3..16 col=1 glow=1 thick=1

PHASE 0.00 1.00 front
  SPIKES n=5 x=0 y=0 h=24 spread=36 glow=1
  SPARK  n=6 x=0 y=-14 r=8..18 arm=3..1 col=0 glow=1
`,
  },
  {
    id: 'meteor_rain',
    label: 'Cataclysm Meteor Rain',
    category: 'elements',
    description:
      'Volley of blazing pixel meteors slamming down with fiery trails and crater shockwaves.',
    source: `; PixoFX (.pxfx) — Cataclysm Meteor Rain
FX "meteor_rain"
CATEGORY elements
DURATION 1.20
SEED 1313
PALETTE #fffbeb #fde047 #f97316 #dc2626 #475569

PHASE 0.00 1.00 both
  METEOR n=6 x=0 y=4 glow=2
`,
  },
  {
    id: 'splash',
    label: 'Water Splash',
    category: 'elements',
    description: 'Rippling foam rings with arcing water droplets and spray.',
    source: `; PixoFX (.pxfx) — Water Splash
FX "splash"
CATEGORY elements
DURATION 0.60
SEED 67
PALETTE #f0f9ff #bae6fd #0284c7

PHASE 0.00 1.00 back
  RING   x=0 y=0 rx=5..31 ry=2..11 col=1 glow=0 thick=1 ease=out

PHASE 0.00 1.00 front
  BURST  n=20 x=0 y=-4 speed=14..34 grav=60 col=0..2 size=1

PHASE 0.65 1.00 front
  CIRCLE x=0 y=0 r=3..1 col=2
`,
  },
  {
    id: 'shockwave',
    label: 'Shockwave',
    category: 'combat',
    description: 'Crisp expanding isometric kinetic shockwave ring.',
    source: `; PixoFX (.pxfx) — Shockwave
FX "shockwave"
CATEGORY combat
DURATION 0.50
SEED 71
PALETTE #ffffff #cbd5e1

PHASE 0.00 1.00 back
  RING   x=0 y=0 rx=6..54 ry=2..22 col=0..1 glow=0 thick=2 ease=out
`,
  },
  {
    id: 'ground_crack',
    label: 'Ground Crack',
    category: 'combat',
    description: 'Radial dark seismic fissures with hot glowing tips and rising dust.',
    source: `; PixoFX (.pxfx) — Ground Crack
FX "ground_crack"
CATEGORY combat
DURATION 0.70
SEED 73
PALETTE #0f172a #fde047 #94a3b8

PHASE 0.00 1.00 back
  RAYS   n=7 x=0 y=0 len=32 squash=0.5 col=0
  SPARK  n=7 x=0 y=0 r=8..26 arm=1 col=1 glow=1

PHASE 0.05 0.90 front
  BURST  n=14 x=0 y=0 speed=10..24 grav=-10 col=2 size=1
`,
  },
  {
    id: 'wind_gust',
    label: 'Wind Gust',
    category: 'elements',
    description: 'Crisp horizontal wind streaks sweeping across with leaf flecks.',
    source: `; PixoFX (.pxfx) — Wind Gust
FX "wind_gust"
CATEGORY elements
DURATION 0.55
SEED 79
PALETTE #f0fdfa #a7f3d0 #22c55e

PHASE 0.00 1.00 front
  LINE   x0=-32..16 y0=-10 x1=-8..40 y1=-10 w=1 col=0 glow=0
  LINE   x0=-26..22 y0=-4 x1=-2..46 y1=-4 w=1 col=1 glow=0
  LINE   x0=-36..12 y0=2 x1=-10..38 y1=2 w=1 col=0 glow=0
  LINE   x0=-22..26 y0=8 x1=2..50 y1=8 w=1 col=1 glow=0
  BURST  n=10 x=-12..18 y=0 speed=12..28 grav=-4 col=2 size=1
`,
  },
  {
    id: 'earth_spike',
    label: 'Earth Spike',
    category: 'elements',
    description: 'Jagged mossy stone spires erupting upward with dust and rubble.',
    source: `; PixoFX (.pxfx) — Earth Spike
FX "earth_spike"
CATEGORY elements
DURATION 0.70
SEED 83
PALETTE #a8a29e #57534e #65a30d

PHASE 0.00 0.85 back
  RING   x=0 y=2 rx=4..24 ry=2..10 col=1 thick=1 ease=out

PHASE 0.00 1.00 front
  SPIKES n=5 x=0 y=2 h=24 spread=34
  BURST  n=14 x=0 y=2 speed=12..30 grav=40 col=0..2 size=1
`,
  },

  // ---------------------------------------------------------------------------
  // Magic
  // ---------------------------------------------------------------------------
  {
    id: 'void',
    label: 'Void Singularity',
    category: 'magic',
    description: 'Imploding dark core with violet lensed accretion arcs.',
    source: `; PixoFX (.pxfx) — Void Singularity
FX "void"
CATEGORY magic
DURATION 0.75
SEED 89
PALETTE #090414 #f3e8ff #c084fc #6b21a8

PHASE 0.00 1.00 back
  RING   x=0 y=0 rx=10..28 ry=5..13 col=3 glow=2 thick=2 ease=io

PHASE 0.00 1.00 front
  RING   x=0 y=0 rx=7..18 ry=7..18 col=2 glow=2 thick=1 ease=io
  CIRCLE x=0 y=0 r=2..8 col=0 ease=io
  RAYS   n=12 x=0 y=0 len=28 squash=0.7 inward=true col=1 glow=2
`,
  },
  {
    id: 'summon_circle',
    label: 'Astral Summon Circle',
    category: 'magic',
    description:
      'Ornate concentric pixel rune sigil expanding beneath the caster with rising light pillars.',
    source: `; PixoFX (.pxfx) — Astral Summon Circle
FX "summon_circle"
CATEGORY magic
DURATION 1.15
SEED 97
PALETTE #ffffff #fde047 #38bdf8 #4f46e5

PHASE 0.00 1.00 back
  RING   x=0 y=4 rx=8..34 ry=3..14 col=0..2 glow=2 thick=2 ease=out
  RING   x=0 y=4 rx=6..24 ry=2..10 col=1 glow=2 thick=1 ease=out
  SIGIL  x=0 y=4 pts=6 step=2 rx=8..31 ry=3..13 rot=0..3.4 col=1 col2=3 glow=2

PHASE 0.05 1.00 front
  VORTEX n=8 x=0 y=4 rx=26 rise=36 spin=4.5 glow=2
  SPARK  n=10 x=0 y=-14 r=10..28 arm=2 col=1 glow=2
`,
  },
  {
    id: 'holy_beam',
    label: 'Celestial Holy Beam',
    category: 'magic',
    description:
      'Colossal orbital pillar of golden-white light with rotating halo rings and starlight.',
    source: `; PixoFX (.pxfx) — Celestial Holy Beam
FX "holy_beam"
CATEGORY magic
DURATION 1.00
SEED 101
PALETTE #ffffff #fef08a #7dd3fc #a855f7

PHASE 0.00 1.00 back
  RING   x=0 y=2 rx=10..48 ry=4..20 col=1 glow=1 thick=2
  RING   x=0 y=2 rx=6..30 ry=3..13 col=2 glow=1 thick=1

PHASE 0.00 1.00 front
  COLUMN x=0 y=4 w=20 rings=3 glow=1
`,
  },
  {
    id: 'supernova',
    label: 'Cosmic Supernova',
    category: 'magic',
    description: 'Cosmic implosion followed by multi-ring starlight detonation.',
    source: `; PixoFX (.pxfx) — Cosmic Supernova
FX "supernova"
CATEGORY magic
DURATION 1.35
SEED 1414
PALETTE #ffffff #fde047 #38bdf8 #e879f9 #312e81

PHASE 0.00 0.42 back
  RING   x=0 y=0 rx=48..4 ry=28..2 col=4 glow=3 thick=2

PHASE 0.00 0.42 front
  RAYS   n=24 x=0 y=0 len=52 squash=0.75 inward=true col=2 glow=3
  CIRCLE x=0 y=0 r=3..10 col=3..0 glow=3

PHASE 0.42 1.00 back
  RING   x=0 y=0 rx=8..80 ry=4..44 col=3 glow=3 thick=2
  RING   x=0 y=0 rx=4..60 ry=2..33 col=2 glow=3 thick=1

PHASE 0.42 1.00 front
  FIREBALL x=0 y=0 r=26 rise=0 glow=3
  RAYS     n=24 x=0 y=0 len=68 squash=0.75 col=0..1 glow=3
  SPARK    n=1 x=0 y=0 r=0 arm=22..1 col=0 glow=3
`,
  },
  {
    id: 'spirit_storm',
    label: 'Astral Spirit Storm',
    category: 'magic',
    description: 'Swirling twin vortex of glowing arcane orbs and energy ribbons.',
    source: `; PixoFX (.pxfx) — Astral Spirit Storm
FX "spirit_storm"
CATEGORY magic
DURATION 1.05
SEED 109
PALETTE #ffffff #38bdf8 #c084fc #fde047

PHASE 0.00 1.00 both
  VORTEX n=16 x=0 y=4 rx=30 rise=46 spin=9.0 glow=1
`,
  },
  {
    id: 'portal_ring',
    label: 'Portal Ring',
    category: 'magic',
    description: 'Tall swirling dimensional gateway ring with dark core and orbiting runes.',
    source: `; PixoFX (.pxfx) — Portal Ring
FX "portal_ring"
CATEGORY magic
DURATION 1.10
SEED 113
PALETTE #ffffff #c084fc #4c1d95 #22d3ee

PHASE 0.00 1.00 back
  CIRCLE x=0 y=0 r=4..16 col=2 ease=io
  RING   x=0 y=0 rx=6..22 ry=8..28 col=1 glow=1 thick=2 ease=io

PHASE 0.00 1.00 front
  SPARK  n=8 x=0 y=0 r=18..24 arm=2..1 col=3 glow=0
`,
  },
  {
    id: 'dark_tendrils',
    label: 'Dark Tendrils',
    category: 'magic',
    description:
      'Swaying vertical shadow tendrils rising around the target with glowing violet tips.',
    source: `; PixoFX (.pxfx) — Dark Tendrils
FX "dark_tendrils"
CATEGORY magic
DURATION 0.90
SEED 127
PALETTE #0b0614 #7c3aed #c4b5fd

PHASE 0.00 1.00 both
  TENDRILS n=6 x=0 y=4 spread=35 h=34 sway=3 col=0 col2=1 tipcol=2 glow=1
`,
  },
  {
    id: 'charge_orb',
    label: 'Charge Orb',
    category: 'magic',
    description: 'Swelling golden energy sphere pulling inward motes before release.',
    source: `; PixoFX (.pxfx) — Charge Orb
FX "charge_orb"
CATEGORY magic
DURATION 1.00
SEED 131
PALETTE #ffffff #fbbf24 #b45309

PHASE 0.00 1.00 front
  RAYS   n=12 x=0 y=0 len=28 squash=1 inward=true col=1 glow=1
  RING   x=0 y=0 rx=6..14 ry=6..14 col=2 glow=1 thick=1 ease=io
  CIRCLE x=0 y=0 r=1..9 col=1 glow=1 ease=io
  CIRCLE x=0 y=0 r=1..5 col=0 glow=1 ease=io
`,
  },
  {
    id: 'energy_arc',
    label: 'Energy Arc',
    category: 'elements',
    description: 'High-frequency crackling horizontal plasma arc.',
    source: `; PixoFX (.pxfx) — Energy Arc
FX "energy_arc"
CATEGORY elements
DURATION 0.40
SEED 137
PALETTE #ffffff #22d3ee

PHASE 0.00 1.00 front
  BOLT   x0=-28 y0=0 x1=28 y1=0 segs=5 jitter=14 forks=0 w=2 flicker=30 col=0 col2=1 glow=1
`,
  },

  // ---------------------------------------------------------------------------
  // Feedback
  // ---------------------------------------------------------------------------
  {
    id: 'heal_aura',
    label: 'Heal & Mana Aura',
    category: 'feedback',
    description: 'Rising pixel crosses and soft emerald motes wrapping around a character.',
    source: `; PixoFX (.pxfx) — Heal & Mana Aura
FX "heal_aura"
CATEGORY feedback
DURATION 0.85
SEED 606
PALETTE #f0fdf4 #4ade80 #16a34a

PHASE 0.00 1.00 back
  RING   x=0 y=2 rx=12..20 ry=6 col=1 glow=1 thick=1 ease=io

PHASE 0.00 1.00 front
  BURST  n=12 x=0 y=4 speed=6..18 grav=-26 col=0..2 glow=1 size=1
  SPARK  n=12 x=0 y=-6 r=6..20 arm=2..1 col=0..1 glow=1
`,
  },
  {
    id: 'power_up',
    label: 'Power-Up Aura',
    category: 'feedback',
    description: 'Rising speed streaks and glowing aura gripping the character.',
    source: `; PixoFX (.pxfx) — Power-Up Aura
FX "power_up"
CATEGORY feedback
DURATION 0.75
SEED 149
PALETTE #fef9c3 #38bdf8

PHASE 0.00 1.00 back
  RING   x=0 y=4 rx=8..34 ry=3..14 col=1 glow=1 thick=1

PHASE 0.00 1.00 both
  VORTEX n=10 x=0 y=6 rx=14 rise=34 spin=5.5 glow=1
  SPARK  n=8 x=0 y=-8 r=6..18 arm=2..1 col=0 glow=1
`,
  },
  {
    id: 'sparkle',
    label: 'Pixel Sparkle Burst',
    category: 'feedback',
    description: 'Crisp glittering stars and golden motes for pickups and enchantments.',
    source: `; PixoFX (.pxfx) — Pixel Sparkle Burst
FX "sparkle"
CATEGORY feedback
DURATION 0.55
SEED 909
PALETTE #ffffff #fde047 #7dd3fc

PHASE 0.00 1.00 front
  SPARK  n=14 x=0 y=0 r=6..24 arm=3..1 col=0..2 glow=1
`,
  },
  {
    id: 'shield_aura',
    label: 'Shield Aura',
    category: 'feedback',
    description: 'Tall rotating hexagonal energy barrier enveloping the target.',
    source: `; PixoFX (.pxfx) — Shield Aura
FX "shield_aura"
CATEGORY feedback
DURATION 0.90
SEED 157
PALETTE #e0f2fe #38bdf8 #1d4ed8

PHASE 0.00 1.00 back
  RING   x=0 y=0 rx=20 ry=26 col=2 glow=1 thick=1

PHASE 0.00 1.00 front
  SIGIL  x=0 y=0 pts=6 step=1 rx=20 ry=26 rot=0..2.4 col=1 col2=0 glow=1
`,
  },
  {
    id: 'confetti',
    label: 'Confetti Celebration',
    category: 'feedback',
    description: 'Festive multicolor confetti shower for victories and milestones.',
    source: `; PixoFX (.pxfx) — Confetti Celebration
FX "confetti"
CATEGORY feedback
DURATION 1.15
SEED 163
PALETTE #f43f5e #facc15 #38bdf8 #4ade80 #c084fc

PHASE 0.00 1.00 front
  BURST  n=36 x=0 y=-10 speed=14..42 grav=28 col=0..4 size=2
  SPARK  n=10 x=0 y=-6 r=6..28 arm=2..1 col=1 glow=0
`,
  },

  // ---------------------------------------------------------------------------
  // Environment
  // ---------------------------------------------------------------------------
  {
    id: 'rain',
    label: 'Slanted Pixel Rain',
    category: 'environment',
    description: 'Ambient slanted rain streaks with ground splash ripples.',
    source: `; PixoFX (.pxfx) — Slanted Pixel Rain
FX "rain"
CATEGORY environment
SPACE screen
LOOP true
DURATION 1.00
SEED 707
PALETTE #bae6fd #e0f2fe

PHASE 0.00 1.00 front
  STREAKS n=36 vx=-26 vy=105 dx=-2 dy=5 col=0
`,
  },
  {
    id: 'embers',
    label: 'Floating Embers',
    category: 'environment',
    description: 'Warm glowing cinders and ash drifting upward on a breeze.',
    source: `; PixoFX (.pxfx) — Floating Embers
FX "embers"
CATEGORY environment
SPACE screen
LOOP true
DURATION 1.20
SEED 808
PALETTE #fef08a #fb923c #94a3b8

PHASE 0.00 1.00 front
  STREAKS n=32 vx=14 vy=-26 dx=0 dy=0 col=0 glow=1
`,
  },
  {
    id: 'smoke_plume',
    label: 'Smoke Plume',
    category: 'environment',
    description: 'Soft Bayer-dithered rising smoke column for chimneys and craters.',
    source: `; PixoFX (.pxfx) — Smoke Plume
FX "smoke_plume"
CATEGORY environment
DURATION 1.10
SEED 179
PALETTE #f1f5f9 #cbd5e1 #64748b #334155

PHASE 0.00 1.00 back
  SMOKE  n=18 x=0 y=4 rise=28 spread=18 r=6..2 col=1..3
  DITHER x=0 y=0 r=10..4 density=0.5..0 col=2
`,
  },
  {
    id: 'snow',
    label: 'Snowfall',
    category: 'environment',
    description: 'Gentle drifting pixel snowflakes for winter zones.',
    source: `; PixoFX (.pxfx) — Snowfall
FX "snow"
CATEGORY environment
SPACE screen
LOOP true
DURATION 1.40
SEED 181
PALETTE #ffffff #e0f2fe #bae6fd

PHASE 0.00 1.00 front
  STREAKS n=30 vx=8 vy=28 dx=0 dy=0 col=0
`,
  },
  {
    id: 'firefly',
    label: 'Fireflies',
    category: 'environment',
    description: 'Soft glowing forest fireflies drifting in warm arcs.',
    source: `; PixoFX (.pxfx) — Fireflies
FX "firefly"
CATEGORY environment
DURATION 1.30
SEED 191
PALETTE #fef9c3 #fde047 #a3e635

PHASE 0.00 1.00 front
  SPARK  n=12 x=0 y=0 r=8..26 arm=1..2 col=0..2 glow=1
  BURST  n=10 x=0 y=4 speed=4..12 grav=-6 col=0..1 glow=1 size=1
`,
  },
  {
    id: 'star_shower',
    label: 'Star Shower',
    category: 'environment',
    description: 'Cascading cosmic stardust and twinkling stars.',
    source: `; PixoFX (.pxfx) — Star Shower
FX "star_shower"
CATEGORY environment
DURATION 1.25
SEED 193
PALETTE #ffffff #fef08a #c084fc #38bdf8

PHASE 0.00 1.00 front
  BURST  n=24 x=0 y=-14 speed=10..28 grav=20 col=0..3 glow=1 size=1
  SPARK  n=16 x=0 y=-4 r=6..30 arm=2..1 col=0..2 glow=1
`,
  },
]);

const BUILTIN_PXFX_BY_ID = new Map(BUILTIN_PXFX_EFFECTS.map(item => [item.id, item]));

/** Curated starter templates — references into BUILTIN_PXFX_EFFECTS (zero duplication). */
export const BUILTIN_PXFX_TEMPLATES = Object.freeze(
  ['explosion', 'lightning', 'summon_circle', 'slash', 'smoke_plume']
    .map(id => BUILTIN_PXFX_BY_ID.get(id))
    .filter(Boolean)
);

/**
 * Generates an editable `.pxfx` assembly source for a designed variant definition
 * (`BUILTIN_VFX_DEFINITIONS`) by starting from its base `.pxfx` effect and applying
 * its palette, duration, seed, and category overrides.
 * @param {Record<string, any>} def
 * @returns {string}
 */
export function buildPxfxFromDefinition(def) {
  const baseId = String(def?.base || def?.preset || def?.id || 'fire').toLowerCase();
  const baseEntry = BUILTIN_PXFX_BY_ID.get(baseId) || BUILTIN_PXFX_BY_ID.get('fire');
  const overrides = def?.overrides || {};
  const id = String(def?.id || baseId).toLowerCase();
  const category = String(def?.category || baseEntry?.category || 'custom').toLowerCase();

  let src = baseEntry.source;
  src = src.replace(/^FX\s+.*$/m, `FX "${id}"`);
  src = src.replace(/^CATEGORY\s+.*$/m, `CATEGORY ${category}`);
  if (Number.isFinite(Number(overrides.duration))) {
    src = src.replace(/^DURATION\s+.*$/m, `DURATION ${Number(overrides.duration).toFixed(2)}`);
  }
  if (Number.isFinite(Number(overrides.seed))) {
    src = src.replace(/^SEED\s+.*$/m, `SEED ${Math.floor(Number(overrides.seed))}`);
  }
  if (Array.isArray(overrides.palette) && overrides.palette.length > 0) {
    src = src.replace(/^PALETTE\s+.*$/m, `PALETTE ${overrides.palette.join(' ')}`);
  }
  const headerComment = `; PixoFX (.pxfx) — ${def?.label || id}${def?.description ? ` (${def.description})` : ''}`;
  if (/^;.*$/m.test(src)) {
    src = src.replace(/^;.*$/m, headerComment);
  } else {
    src = `${headerComment}\n${src}`;
  }
  return src;
}
