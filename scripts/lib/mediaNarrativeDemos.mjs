/*
 * Flagship Media, Narrative, Adventure, Puzzle, Life Sim & City Builder Demos (7).
 * Built exclusively with real 1024x512 HD-2D painted tilesets, 384x1024 8-dir (96x128)
 * painterly character sprites, 160x160 illustrated portraits, painted skyboxes,
 * and rich 10-16 model 2.5HD Kenney CC0 & diorama 3D sets.
 */

function grid(w, h, fn) {
  return Array.from({ length: h }, (_r, y) => Array.from({ length: w }, (_c, x) => fn(x, y)));
}

export const MEDIA_NARRATIVE_DEMOS = [
  // =========================================================================
  // 1. VISUAL NOVEL — Moonlit Conservatory
  // =========================================================================
  {
    id: 'moonlit-conservatory-vn',
    title: 'Moonlit Conservatory',
    kind: 'visual-novel',
    genre: 'Visual Novel',
    themePreset: 'illuminated-parchment',
    startLabel: 'Begin Story',
    tags: ['Visual Novel', 'Branching Narrative', 'SpritzCut', 'Portraits', '2.5HD'],
    description:
      'Flagship branching 2.5HD visual novel set inside a moonlit botanical glasshouse & starlight terrace. Features 8-dir painterly characters, 160x160 illustrated portraits, multi-act SpritzCut 2.0 choices, koi pond diorama staging, trust/mystery meters, and custom starlight_petals.pxfx.',
    controls: {
      advance: 'Space / Enter',
      chapters: '1 / 2 / 3 (Jump Act)',
      camera: 'C (Toggle Stage Angle)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'verdant-sanctum',
      name: 'garden',
      grade: { hue: 215, sat: 0.85, val: 0.78, tint: [38, 44, 88], tintStrength: 0.24 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: 15, sat: 1.05, val: 0.92 },
    },
    models: [
      { kit: 'Fantasy Town Kit', file: 'fountain-round-detail.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseOpen.obj' },
      { kit: 'Furniture Kit', file: 'chairCushion.obj' },
      { kit: 'Furniture Kit', file: 'desk.obj' },
      { kit: 'Fantasy Town Kit', file: 'lantern.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bench.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-oak-tree.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Night at the Beach.ogg', dst: 'audio/music/conservatory.ogg' },
      { src: 'Audio/Interface Sounds/Audio/select_002.ogg', dst: 'audio/sfx/choice.ogg' },
      { src: 'Audio/RPG Audio/Audio/bookFlip1.ogg', dst: 'audio/sfx/page.ogg' },
    ],
    sprites: [
      { id: 'celeste', fromDemo: 'astral-sanctum', fromSprite: 'sera_summoner', grade: { hue: 10, sat: 1.08, val: 1.04 } },
      { id: 'rowan', fromDemo: 'verdant-sanctum', fromSprite: 'elder_rowan', grade: { hue: -12, sat: 0.96, val: 0.96 } },
      { id: 'archivist', fromDemo: 'astral-sanctum', fromSprite: 'orion_chronomage', grade: { hue: 18, sat: 1.04, val: 1.0 } },
      { id: 'familiar_cat', fromDemo: 'emberfall-haven', fromSprite: 'tuxedo_cat' },
    ],
    zones: [
      {
        id: 'conservatory_hall',
        name: 'Moonlit Conservatory — Glasshouse Atrium',
        width: 16,
        height: 14,
        audioSrc: 'audio/music/conservatory.ogg',
        atmosphere: {
          sunDirection: [-0.22, 0.44, 0.86],
          sunColor: [0.58, 0.68, 1.0],
          sunIntensity: 0.28,
          skyAmbient: [0.16, 0.18, 0.34],
          groundAmbient: [0.08, 0.1, 0.16],
          fogColor: [0.09, 0.1, 0.22],
          fogDensity: 0.011,
          rimLightColor: [0.76, 0.56, 1.0],
          rimLightStrength: 0.48,
          wetness: 0.32,
          shadows: { enabled: true, softness: 0.55, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 14, (x, y) => {
          if (x === 0 || y === 0 || x === 15 || y === 13) return 'ROSE_HEDGE';
          if ((x === 7 || x === 8) && y === 4) return 'STAIR_N';
          if (y <= 3) return x >= 6 && x <= 9 ? 'MARBLE_PLAZA' : 'GROTTO_FLOOR';
          if ((x <= 3 || x >= 12) && y >= 5 && y <= 10) return 'KOI_WATER';
          if (x === 7 || x === 8) return 'PATH_STONE';
          if (x >= 5 && x <= 10 && y >= 6 && y <= 9) return 'MARBLE_PLAZA';
          return (x + y) % 3 === 0 ? 'WILDFLOWER' : 'GRASS';
        }),
        heights: grid(16, 14, (x, y) => {
          if (x === 0 || y === 0 || x === 15 || y === 13) return 2;
          if (y <= 3) return 1;
          if ((x <= 3 || x >= 12) && y >= 5 && y <= 10) return 0;
          return 0;
        }),
        sprites: [
          { id: 'celeste', type: 'celeste', pos: [6, 7.5, 0], bindCamera: true, facing: 'E' },
          { id: 'rowan', type: 'rowan', pos: [9.5, 7.5, 0], facing: 'W', trigger: 'triggers/talk_rowan.pxs' },
          { id: 'archivist', type: 'archivist', pos: [7.5, 2.2, 1], facing: 'S', trigger: 'triggers/talk_archivist.pxs' },
          { id: 'familiar_cat', type: 'familiar_cat', pos: [5.2, 8.8, 0], facing: 'E' },
        ],
        lights: [
          { id: 'moon_key', pos: [7.5, 7, 6], color: [0.72, 0.82, 1.0], range: 16, intensity: 1.3 },
          { id: 'lantern_west', pos: [4.5, 6, 2.5], color: [1.0, 0.78, 0.46], range: 10, intensity: 1.2 },
          { id: 'lantern_east', pos: [10.5, 6, 2.5], color: [0.78, 0.52, 1.0], range: 10, intensity: 1.15 },
          { id: 'altar_glow', pos: [7.5, 2, 3], color: [0.95, 0.85, 1.0], range: 9, intensity: 1.25 },
        ],
        emitters: [
          { id: 'moon_motes', pos: [7.5, 7, 2], preset: 'fireflies', rate: 14 },
        ],
        objects: [
          { id: 'atrium_fountain', type: 'fountain-round-detail', pos: [7.5, 7.5, 0], scale: 1.0 },
          { id: 'north_arch', type: 'diorama-stone-arch', pos: [7.5, 4.2, 0.5], scale: 1.15 },
          { id: 'shelf_w1', type: 'bookcaseOpen', pos: [4.5, 1.8, 1], scale: 1.1 },
          { id: 'shelf_e1', type: 'bookcaseOpen', pos: [10.5, 1.8, 1], scale: 1.1 },
          { id: 'desk_n', type: 'desk', pos: [7.5, 1.4, 1], scale: 1.0 },
          { id: 'bench_w', type: 'diorama-bench', pos: [5, 10.5, 0], scale: 1.0 },
          { id: 'bench_e', type: 'diorama-bench', pos: [10, 10.5, 0], scale: 1.0 },
          { id: 'lantern_1', type: 'lantern', pos: [4.5, 5.5, 0], scale: 1.1 },
          { id: 'lantern_2', type: 'lantern', pos: [10.5, 5.5, 0], scale: 1.1 },
          { id: 'tree_nw', type: 'diorama-oak-tree', pos: [2, 2.2, 1], scale: 1.1 },
          { id: 'tree_ne', type: 'diorama-oak-tree', pos: [13.5, 2.2, 1], scale: 1.1 },
          { id: 'bush_sw', type: 'diorama-bush', pos: [4.5, 11.5, 0], scale: 1.0 },
          { id: 'bush_se', type: 'diorama-bush', pos: [10.5, 11.5, 0], scale: 1.0 },
        ],
      },
    ],
    modeName: 'visual_novel',
    modeSetup: `-- Moonlit Conservatory — Flagship Visual Novel Mode
VN = VN or { act = 1, trust = 50, mystery = 20, angleIdx = 0 }

function vn_refresh_hud()
  pixos.ui.meter('trust', { label = 'Rowan Trust', value = VN.trust, max = 100, color = '#38bdf8' })
  pixos.ui.meter('mystery', { label = 'Starlight Clue', value = VN.mystery, max = 100, color = '#c084fc' })
  pixos.ui.panel('vn_controls', {
    title = 'MOONLIT CONSERVATORY · VISUAL NOVEL',
    lines = {
      'Act ' .. tostring(VN.act) .. ' of 3 · [1] Arrival  [2] Ledger  [3] Starlight Vow',
      '[C] Cycle Camera Angle  |  [Space] Replay Scene'
    }
  })
end

pixos.register_mode('visual_novel', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(22, 25, 10.2, 0)
    pixos.camera_focus(7.5, 7.2, 0.7)
    pixos.set_bloom({ intensity = 0.48, threshold = 0.70 })
    pixos.play_bgm('audio/music/conservatory.ogg', { volume = 0.65 })
    vn_refresh_hud()
    pixos.play_cutscene('cutscenes/act1_arrival.pxc')
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if pixos.input_pressed('1') then
    VN.act = 1; pixos.play_sfx('audio/sfx/page.ogg'); vn_refresh_hud()
    pixos.play_cutscene('cutscenes/act1_arrival.pxc')
  elseif pixos.input_pressed('2') then
    VN.act = 2; VN.trust = math.min(100, VN.trust + 25); VN.mystery = math.min(100, VN.mystery + 35)
    pixos.play_sfx('audio/sfx/choice.ogg'); vn_refresh_hud()
    pixos.play_cutscene('cutscenes/act2_confession.pxc')
  elseif pixos.input_pressed('3') then
    VN.act = 3; VN.mystery = 100; pixos.play_sfx('audio/sfx/choice.ogg'); vn_refresh_hud()
    pixos.play_cutscene('cutscenes/act3_starlight_ending.pxc')
  elseif pixos.input_pressed('c') then
    VN.angleIdx = (VN.angleIdx + 1) % 3
    if VN.angleIdx == 0 then pixos.camera_set_angle(22, 25, 10.2, 550)
    elseif VN.angleIdx == 1 then pixos.camera_set_angle(-28, 20, 8.6, 550)
    else pixos.camera_set_angle(0, 38, 13.5, 550) end
  elseif pixos.input_pressed('space') then
    local scene = VN.act == 1 and 'cutscenes/act1_arrival.pxc' or (VN.act == 2 and 'cutscenes/act2_confession.pxc' or 'cutscenes/act3_starlight_ending.pxc')
    pixos.play_cutscene(scene)
  end
end
`,
    trophies: [
      { id: 'vn_starlight', title: 'Starlight Vow', description: 'Reach the Starlight Finale of Moonlit Conservatory.' },
    ],
    extraFiles: {
      'vfx/starlight_petals.pxfx': `; PixoFX (.pxfx) — Starlight Petals
FX "starlight_petals"
CATEGORY magic
DURATION 1.15
SEED 711
PALETTE #ffffff #e9d5ff #c084fc #fde047

PHASE 0.00 1.00 both
  VORTEX n=14 x=0 y=4 rx=24 rise=38 spin=5.0 glow=1
  SPARK  n=12 x=0 y=-10 r=8..26 arm=2..1 col=3 glow=1
`,
      'cutscenes/act1_arrival.pxc': `# Moonlit Conservatory — Act I: The Glasshouse Bell
@mode live
@transition fade_in [duration=700]
@camera pan [x=7.5,y=7.2,duration=900]
@subtitle "ACT I · The Glasshouse Bell"
@char Celeste portrait=textures/portraits/celeste.png
@char Rowan portrait=textures/portraits/rowan.png
@vfx vfx/starlight_petals.pxfx [target=celeste]
Celeste: "The astronomical bell rang twice past midnight. You said the Starlight Orchid only blooms on an eclipse."
@camera pan [x=9.5,y=7.5,duration=700]
Rowan: "Look at the fountain terrace. Someone unlatched the glass dome before either of us arrived."
? How do you respond to Rowan?
  -> "Trust Rowan and inspect the Starlight Orchid together" => @goto trust_path
  -> "Climb the north terrace to question the Archivist" => @goto archivist_path

@label trust_path
@vfx sparkle [target=rowan]
Rowan: "Thank you, Celeste. Whatever the glasshouse is keeping, we'll face it together."
@end

@label archivist_path
@camera pan [x=7.5,y=2.2,duration=850]
Archivist: "Sharp eyes, apprentice. The dome was never forced—it opened for you."
@end
`,
      'cutscenes/act2_confession.pxc': `# Moonlit Conservatory — Act II: The Eclipse Ledger
@mode live
@camera pan [x=7.5,y=2.2,duration=900]
@subtitle "ACT II · The Eclipse Ledger"
@char Archivist portrait=textures/portraits/archivist.png
@char Celeste portrait=textures/portraits/celeste.png
Archivist: "Every petal in this dome records a memory of the city below. Read the final page aloud."
@vfx portal_ring [target=archivist]
Celeste: "Wait... this handwriting is mine—dated a year from tonight."
@end
`,
      'cutscenes/act3_starlight_ending.pxc': `# Moonlit Conservatory — Act III: Starlight Vow
@mode live
@camera zoom 13 [duration=1000]
@subtitle "FINALE · Starlight Vow"
@vfx vfx/starlight_petals.pxfx [target=celeste]
@vfx holy_beam [target=archivist]
Celeste: "Then open the dome to the stars. Some stories are meant to be remembered forward."
Rowan: "And I'll be right beside you when dawn reaches the glass."
@end
`,
      'triggers/talk_rowan.pxs': `pixos.play_cutscene('cutscenes/act2_confession.pxc')\n`,
      'triggers/talk_archivist.pxs': `pixos.play_cutscene('cutscenes/act3_starlight_ending.pxc')\n`,
    },
  },

  // =========================================================================
  // 2. MOVIE / ANIMATED CINEMA — Clockwork Elegy
  // =========================================================================
  {
    id: 'clockwork-elegy-cinema',
    title: 'Clockwork Elegy',
    kind: 'movie',
    genre: 'Animated Film',
    themePreset: 'obsidian-forge',
    startLabel: 'Roll Film',
    tags: ['Cinema', 'Movie', 'Machinima', 'Camera Rails', '2.5HD', 'VFX'],
    description:
      'Flagship 2.5HD animated short film directed in SpritzCut 2.0 on a rain-slicked clocktower bridge. Showcases painterly 8-dir actors, sweeping camera rails, wet cobblestone speculars, lantern towers, rain & bloom, and custom clockwork_pulse.pxfx choreography.',
    controls: {
      replay: 'Space (Play Current Reel)',
      acts: '1 / 2 / 3 (Jump Act)',
      lens: 'C (Toggle Wide / Close / Crane)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: -8, sat: 0.88, val: 0.84, tint: [24, 30, 56], tintStrength: 0.22 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: -12, sat: 0.92, val: 0.82 },
    },
    models: [
      { fromDemo: 'emberfall-haven', file: 'diorama-lantern-tower.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-bridge.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-streetlamp.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-parapet.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-cottage-slate.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Sad Descent.ogg', dst: 'audio/music/elegy_score.ogg' },
      { src: 'Audio/Impact Sounds/Audio/impactMetal_heavy_000.ogg', dst: 'audio/sfx/chime_bell.ogg' },
      { src: 'Audio/Sci-Fi Sounds/Audio/forceField_000.ogg', dst: 'audio/sfx/clock_pulse.ogg' },
    ],
    sprites: [
      { id: 'automaton', fromDemo: 'verdant-sanctum', fromSprite: 'gilded_golem', grade: { hue: -15, sat: 1.05, val: 0.96 } },
      { id: 'watchmaker', fromDemo: 'emberfall-haven', fromSprite: 'orin', grade: { hue: 195, sat: 0.82, val: 0.95 } },
    ],
    zones: [
      {
        id: 'clocktower_viaduct',
        name: 'Clockwork Elegy — Rain Viaduct',
        width: 16,
        height: 12,
        audioSrc: 'audio/music/elegy_score.ogg',
        atmosphere: {
          sunDirection: [-0.35, 0.45, 0.72],
          sunColor: [0.92, 0.56, 0.34],
          sunIntensity: 0.22,
          skyAmbient: [0.12, 0.14, 0.24],
          groundAmbient: [0.06, 0.06, 0.1],
          fogColor: [0.08, 0.09, 0.16],
          fogDensity: 0.017,
          rimLightColor: [1.0, 0.68, 0.32],
          rimLightStrength: 0.58,
          wetness: 0.72,
          shadows: { enabled: true, softness: 0.6, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 12, (x, y) => {
          if (y <= 1 || y >= 10) return 'WATER';
          if (y === 2 || y === 9) return 'CASTLE_WALL';
          if (x === 8 && y === 5) return 'RUNE_PAD';
          if (y >= 5 && y <= 6) return 'COBBLESTONE_WET';
          return 'MARBLE_PLAZA';
        }),
        heights: grid(16, 12, (x, y) => (y <= 1 || y >= 10 ? 0 : y === 2 || y === 9 ? 2 : 1)),
        sprites: [
          { id: 'automaton', type: 'automaton', pos: [4.5, 5.5, 1], bindCamera: true, facing: 'E' },
          { id: 'watchmaker', type: 'watchmaker', pos: [11.5, 5.5, 1], facing: 'W' },
        ],
        lights: [
          { id: 'amber_key', pos: [8, 5.5, 4.5], color: [1.0, 0.66, 0.28], range: 15, intensity: 1.6 },
          { id: 'cyan_rim', pos: [13.5, 2.5, 5], color: [0.38, 0.78, 1.0], range: 14, intensity: 0.95 },
          { id: 'lamp_w', pos: [4, 4, 3], color: [1.0, 0.72, 0.35], range: 9, intensity: 1.1 },
          { id: 'lamp_e', pos: [12, 7, 3], color: [1.0, 0.72, 0.35], range: 9, intensity: 1.1 },
        ],
        emitters: [
          { id: 'viaduct_rain', pos: [8, 6, 5], preset: 'rain', rate: 32 },
        ],
        objects: [
          { id: 'tower_nw', type: 'diorama-lantern-tower', pos: [2.2, 2.5, 2], scale: 1.2 },
          { id: 'tower_ne', type: 'diorama-lantern-tower', pos: [13.8, 2.5, 2], scale: 1.2 },
          { id: 'arch_mid', type: 'diorama-stone-arch', pos: [8, 3.2, 1], scale: 1.3 },
          { id: 'lamp_1', type: 'diorama-streetlamp', pos: [4.5, 3.5, 1], scale: 1.1 },
          { id: 'lamp_2', type: 'diorama-streetlamp', pos: [11.5, 3.5, 1], scale: 1.1 },
          { id: 'lamp_3', type: 'diorama-streetlamp', pos: [4.5, 7.8, 1], scale: 1.1 },
          { id: 'lamp_4', type: 'diorama-streetlamp', pos: [11.5, 7.8, 1], scale: 1.1 },
          { id: 'parapet_1', type: 'diorama-parapet', pos: [6, 2.4, 2], scale: 1.0 },
          { id: 'parapet_2', type: 'diorama-parapet', pos: [10, 2.4, 2], scale: 1.0 },
          { id: 'cottage_bg', type: 'diorama-cottage-slate', pos: [1.5, 8.8, 2], scale: 1.0 },
          { id: 'col_w', type: 'column-large', pos: [3, 8.8, 2], scale: 1.1 },
          { id: 'col_e', type: 'column-large', pos: [13, 8.8, 2], scale: 1.1 },
        ],
      },
    ],
    modeName: 'cinema',
    modeSetup: `-- Clockwork Elegy — 2.5HD Animated Film Transport
Cinema = Cinema or { act = 1, lens = 0 }

function cinema_hud()
  pixos.ui.panel('cinema_bar', {
    title = 'CLOCKWORK ELEGY · 2.5HD SHORT FILM',
    lines = {
      'Reel Act ' .. tostring(Cinema.act) .. ' of 3  |  [1/2/3] Select Act',
      '[Space] Replay Reel  |  [C] Camera Lens  |  Export in SpritzCut'
    }
  })
end

pixos.register_mode('cinema', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(18, 21, 10.5, 0)
    pixos.set_bloom({ intensity = 0.55, threshold = 0.68 })
    pixos.set_focal_shift(0.5, 0.28, 1.6)
    pixos.play_bgm('audio/music/elegy_score.ogg', { volume = 0.72 })
    cinema_hud()
    pixos.play_cutscene('cutscenes/act1_overture.pxc')
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if pixos.input_pressed('1') then
    Cinema.act = 1; cinema_hud(); pixos.play_cutscene('cutscenes/act1_overture.pxc')
  elseif pixos.input_pressed('2') then
    Cinema.act = 2; cinema_hud(); pixos.play_cutscene('cutscenes/act2_ascension.pxc')
  elseif pixos.input_pressed('3') then
    Cinema.act = 3; cinema_hud(); pixos.play_cutscene('cutscenes/act3_finale.pxc')
  elseif pixos.input_pressed('c') then
    Cinema.lens = (Cinema.lens + 1) % 3
    if Cinema.lens == 0 then pixos.camera_set_angle(18, 21, 10.5, 650)
    elseif Cinema.lens == 1 then pixos.camera_set_angle(-32, 16, 7.8, 650)
    else pixos.camera_set_angle(0, 44, 15.5, 650) end
  elseif pixos.input_pressed('space') then
    local f = Cinema.act == 1 and 'cutscenes/act1_overture.pxc' or (Cinema.act == 2 and 'cutscenes/act2_ascension.pxc' or 'cutscenes/act3_finale.pxc')
    pixos.play_cutscene(f)
  end
end
`,
    extraFiles: {
      'vfx/clockwork_pulse.pxfx': `; PixoFX (.pxfx) — Clockwork Golden Resonance
FX "clockwork_pulse"
CATEGORY magic
DURATION 1.10
SEED 412
PALETTE #fffbeb #fde047 #f59e0b #78350f

PHASE 0.00 1.00 back
  RING   x=0 y=2 rx=6..42 ry=3..18 col=2 glow=1 thick=2 ease=out
  SIGIL  x=0 y=2 pts=8 step=3 rx=8..34 ry=4..15 rot=0..2.8 col=1 col2=2 glow=1

PHASE 0.15 1.00 front
  SPARK  n=14 x=0 y=-6 r=6..26 arm=3..1 col=0..1 glow=1
`,
      'cutscenes/act1_overture.pxc': `# Clockwork Elegy — Act I: The Final Winding
@mode live
@transition fade_in [duration=900]
@camera pan [x=4.5,y=5.5,duration=1300]
@subtitle "CLOCKWORK ELEGY · A 2.5HD PixoSpritz Short Film"
@wait 900
@camera pan [x=8,y=5.5,duration=1500]
@vfx vfx/clockwork_pulse.pxfx [target=automaton]
@subtitle "Rain falls on the Brass Viaduct. One last spring remains unwound."
@char Automaton portrait=textures/portraits/automaton.png
@char Watchmaker portrait=textures/portraits/watchmaker.png
Automaton: "Every gear in this bridge still keeps time with your footsteps, Maker."
@camera pan [x=11.5,y=5.5,duration=1400]
Watchmaker: "Then step into the lantern light once more—before midnight claims the spire."
@end
`,
      'cutscenes/act2_ascension.pxc': `# Clockwork Elegy — Act II: Resonance
@mode live
@camera zoom 14 [duration=1100]
@subtitle "ACT II · The Brass Resonance"
@vfx lightning [target=automaton]
@vfx vfx/clockwork_pulse.pxfx [target=watchmaker]
Watchmaker: "Hear that chime? Every pendulum in the valley is answering yours."
@end
`,
      'cutscenes/act3_finale.pxc': `# Clockwork Elegy — Act III: Dawn Over the Viaduct
@mode live
@camera pan [x=8,y=5.5,duration=1400]
@subtitle "ACT III · Dawn Over the Viaduct"
@vfx holy_beam [target=automaton]
@vfx sparkle [target=watchmaker]
Automaton: "The clocktower turns again. Goodbye, old friend."
@transition fade_out [duration=1000]
@end
`,
    },
  },

  // =========================================================================
  // 3. ANIMATED PODCAST — Midnight Frequency
  // =========================================================================
  {
    id: 'midnight-frequency-podcast',
    title: 'Midnight Frequency',
    kind: 'interactive',
    genre: 'Animated Podcast',
    themePreset: 'storybook-walnut',
    startLabel: 'Go On Air',
    tags: ['Podcast', 'Audio Drama', 'Subtitles', '2.5HD', '9:16 Ready'],
    description:
      'Flagship 2.5HD animated podcast studio with two hosts, a guest, and a studio cat on a warm amber/cyan broadcast set. Features painterly 8-dir hosts, 160x160 portraits, reactive speaker camera cuts, live @subtitle captions, and soundwave_pulse.pxfx.',
    controls: {
      segments: '1 / 2 / 3 (Episode Segments)',
      replay: 'Space (Replay Segment)',
      camera: 'C (Host A / Host B / Wide Desk)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: 8, sat: 0.94, val: 0.88, tint: [54, 34, 24], tintStrength: 0.18 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: 14, sat: 1.0, val: 0.78 },
    },
    models: [
      { kit: 'Furniture Kit', file: 'desk.obj' },
      { kit: 'Furniture Kit', file: 'chairDesk.obj' },
      { kit: 'Furniture Kit', file: 'chairCushion.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseClosed.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseOpen.obj' },
      { kit: 'Furniture Kit', file: 'lampRoundTable.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Swinging Pants.ogg', dst: 'audio/music/lofi_bed.ogg' },
      { src: 'Audio/Music Loops/Idents/Beat ident.ogg', dst: 'audio/sfx/ident.ogg' },
      { src: 'Audio/Interface Sounds/Audio/tick_001.ogg', dst: 'audio/sfx/cue.ogg' },
    ],
    sprites: [
      { id: 'host_maya', fromDemo: 'emberfall-haven', fromSprite: 'soraia', grade: { hue: -14, sat: 1.08, val: 1.02 } },
      { id: 'host_devon', fromDemo: 'aether-chronicles', fromSprite: 'kael', grade: { hue: 12, sat: 1.0, val: 1.02 } },
      { id: 'guest_kairo', fromDemo: 'lantern-plaza-mp', fromSprite: 'traveler', grade: { hue: 32, sat: 1.06, val: 1.0 } },
      { id: 'studio_cat', fromDemo: 'emberfall-haven', fromSprite: 'orange_tabby_cat' },
    ],
    zones: [
      {
        id: 'broadcast_studio',
        name: 'Midnight Frequency — Studio B (ON AIR)',
        width: 14,
        height: 11,
        audioSrc: 'audio/music/lofi_bed.ogg',
        atmosphere: {
          sunDirection: [0.1, 0.35, 0.9],
          sunColor: [1.0, 0.78, 0.54],
          sunIntensity: 0.24,
          skyAmbient: [0.16, 0.14, 0.24],
          groundAmbient: [0.09, 0.07, 0.06],
          fogColor: [0.08, 0.06, 0.12],
          fogDensity: 0.009,
          rimLightColor: [0.22, 0.82, 1.0],
          rimLightStrength: 0.52,
          shadows: { enabled: true, softness: 0.5, bias: 0.004, resolution: 1024 },
        },
        cells: grid(14, 11, (x, y) => {
          if (x === 0 || y === 0 || x === 13 || y === 10) return 'CASTLE_WALL';
          if (x >= 4 && x <= 9 && y >= 4 && y <= 7) return 'MARBLE_PLAZA';
          if (y <= 2) return 'SANCTUM_FLOOR';
          return 'WOOD_BRIDGE';
        }),
        heights: grid(14, 11, (x, y) => (y <= 1 || x === 0 || x === 13 ? 1 : 0)),
        sprites: [
          { id: 'host_maya', type: 'host_maya', pos: [4.8, 5.5, 0], bindCamera: true, facing: 'E' },
          { id: 'host_devon', type: 'host_devon', pos: [8.8, 5.5, 0], facing: 'W' },
          { id: 'guest_kairo', type: 'guest_kairo', pos: [6.8, 4.0, 0], facing: 'S' },
          { id: 'studio_cat', type: 'studio_cat', pos: [3.2, 7.2, 0], facing: 'E' },
        ],
        lights: [
          { id: 'warm_key', pos: [6.8, 5.5, 3.8], color: [1.0, 0.76, 0.42], range: 12, intensity: 1.5 },
          { id: 'on_air_red', pos: [6.8, 1.6, 2.5], color: [1.0, 0.24, 0.34], range: 8, intensity: 1.2 },
          { id: 'neon_cyan', pos: [10.8, 6, 3], color: [0.22, 0.85, 1.0], range: 10, intensity: 0.95 },
        ],
        objects: [
          { id: 'studio_desk', type: 'desk', pos: [6.8, 5.4, 0], scale: 1.3 },
          { id: 'chair_w', type: 'chairDesk', pos: [4.2, 5.5, 0], scale: 1.0 },
          { id: 'chair_e', type: 'chairDesk', pos: [9.4, 5.5, 0], scale: 1.0 },
          { id: 'shelf_nw', type: 'bookcaseClosed', pos: [3, 1.8, 1], scale: 1.15 },
          { id: 'shelf_ne', type: 'bookcaseOpen', pos: [10.5, 1.8, 1], scale: 1.15 },
          { id: 'lamp_w', type: 'lampRoundTable', pos: [4.8, 2.2, 1], scale: 1.2 },
          { id: 'lamp_e', type: 'lampRoundTable', pos: [8.8, 2.2, 1], scale: 1.2 },
          { id: 'lounge_chair', type: 'chairCushion', pos: [2.5, 7.5, 0], scale: 1.0 },
          { id: 'plant_w', type: 'diorama-bush', pos: [2, 3.2, 0], scale: 0.9 },
          { id: 'plant_e', type: 'diorama-bush', pos: [11.5, 3.2, 0], scale: 0.9 },
        ],
      },
    ],
    modeName: 'podcast',
    modeSetup: `-- Midnight Frequency — 2.5HD Animated Podcast Studio
Pod = Pod or { seg = 1, cam = 0 }

function pod_hud()
  pixos.ui.panel('on_air', {
    title = '● ON AIR · MIDNIGHT FREQUENCY (EP. 42)',
    lines = {
      'Segment ' .. tostring(Pod.seg) .. '/3 · [1] Intro  [2] Deep Dive  [3] Listener Q&A',
      '[C] Switch Camera Shot  |  [Space] Replay Segment'
    }
  })
end

pixos.register_mode('podcast', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(8, 22, 9.2, 0)
    pixos.camera_focus(6.8, 5.2, 0.5)
    pixos.play_bgm('audio/music/lofi_bed.ogg', { volume = 0.42 })
    pixos.play_sfx('audio/sfx/ident.ogg')
    pod_hud()
    pixos.play_cutscene('cutscenes/ep_01_intro.pxc')
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if pixos.input_pressed('1') then
    Pod.seg = 1; pixos.play_sfx('audio/sfx/cue.ogg'); pod_hud(); pixos.play_cutscene('cutscenes/ep_01_intro.pxc')
  elseif pixos.input_pressed('2') then
    Pod.seg = 2; pixos.play_sfx('audio/sfx/cue.ogg'); pod_hud(); pixos.play_cutscene('cutscenes/ep_02_deepdive.pxc')
  elseif pixos.input_pressed('3') then
    Pod.seg = 3; pixos.play_sfx('audio/sfx/cue.ogg'); pod_hud(); pixos.play_cutscene('cutscenes/ep_03_qa.pxc')
  elseif pixos.input_pressed('c') then
    Pod.cam = (Pod.cam + 1) % 3
    if Pod.cam == 0 then pixos.camera_focus(4.8, 5.5, 0.5); pixos.camera_set_angle(22, 18, 7.0, 450)
    elseif Pod.cam == 1 then pixos.camera_focus(8.8, 5.5, 0.5); pixos.camera_set_angle(-22, 18, 7.0, 450)
    else pixos.camera_focus(6.8, 5.2, 0.5); pixos.camera_set_angle(8, 24, 9.8, 450) end
  elseif pixos.input_pressed('space') then
    local f = Pod.seg == 1 and 'cutscenes/ep_01_intro.pxc' or (Pod.seg == 2 and 'cutscenes/ep_02_deepdive.pxc' or 'cutscenes/ep_03_qa.pxc')
    pixos.play_cutscene(f)
  end
end
`,
    extraFiles: {
      'vfx/soundwave_pulse.pxfx': `; PixoFX (.pxfx) — Broadcast Soundwave Ring
FX "soundwave_pulse"
CATEGORY feedback
DURATION 0.85
SEED 904
PALETTE #ffffff #38bdf8 #f43f5e

PHASE 0.00 1.00 front
  WAVE  x=0 y=-6 amp=3..0 freq=0.45 r=6..24 col=1 glow=1 ease=out
  RING  x=0 y=-6 rx=4..20 ry=2..9 col=2 glow=2 thick=1 ease=out
`,
      'cutscenes/ep_01_intro.pxc': `# Midnight Frequency — Segment 1: Cold Open
@mode live
@transition fade_in [duration=500]
@subtitle "EP. 42 · Building Tiny Worlds That Feel Huge"
@char Maya portrait=textures/portraits/host_maya.png
@char Devon portrait=textures/portraits/host_devon.png
@camera pan [x=4.8,y=5.5,duration=600]
@vfx vfx/soundwave_pulse.pxfx [target=host_maya]
Maya: "You're tuned into Midnight Frequency—broadcasting live from our 2.5HD tabletop booth!"
@camera pan [x=8.8,y=5.5,duration=600]
Devon: "Tonight we've got pixel architect Kairo in the guest chair talking lighting, sound, and camera craft."
@end
`,
      'cutscenes/ep_02_deepdive.pxc': `# Midnight Frequency — Segment 2: Guest Deep Dive
@mode live
@camera pan [x=6.8,y=4.0,duration=650]
@subtitle "DEEP DIVE · Lighting & Camera Framing in 2.5HD"
@char Kairo portrait=textures/portraits/guest_kairo.png
@vfx vfx/soundwave_pulse.pxfx [target=guest_kairo]
Kairo: "Treat every diorama like a miniature film set—one warm key light, one cool rim, and let the fog carry the depth."
@end
`,
      'cutscenes/ep_03_qa.pxc': `# Midnight Frequency — Segment 3: Listener Q&A
@mode live
@camera pan [x=6.8,y=5.2,duration=700]
@subtitle "LISTENER Q&A · Exporting 9:16 Clips Directly From Studio"
@char Maya portrait=textures/portraits/host_maya.png
Maya: "Question from Calgary: can I cut a 9:16 vertical clip straight out of SpritzCut? Yes—hit Export Video and pick 9:16!"
@end
`,
    },
  },

  // =========================================================================
  // 4. POINT-N-CLICK ADVENTURE — Clockwork Manor
  // =========================================================================
  {
    id: 'clockwork-manor-pnc',
    title: 'Clockwork Manor',
    kind: 'game',
    genre: 'Point-n-Click Adventure',
    themePreset: 'storybook-walnut',
    startLabel: 'Investigate Manor',
    tags: ['Point-n-Click', 'Adventure', 'Mystery', 'Inventory', 'Pathfinding'],
    description:
      'Flagship point-and-click detective mystery in a richly furnished Victorian manor study. Powered by tile picking, A* click-to-walk pathfinding, hotspot highlights, painted clue props, inventory combination, and a hidden bookcase vault.',
    controls: {
      click: 'Left Click (Walk / Examine / Interact)',
      move: 'WASD / Arrows (Optional)',
      use: 'E / Space (Interact Nearest Hotspot)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: 10, sat: 0.92, val: 0.86, tint: [52, 32, 18], tintStrength: 0.2 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: -5, sat: 0.85, val: 0.72 },
    },
    models: [
      { kit: 'Furniture Kit', file: 'bookcaseClosed.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseOpen.obj' },
      { kit: 'Furniture Kit', file: 'desk.obj' },
      { kit: 'Furniture Kit', file: 'chairCushion.obj' },
      { kit: 'Furniture Kit', file: 'chairDesk.obj' },
      { kit: 'Furniture Kit', file: 'lampRoundTable.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-barrel.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Retro/Retro Mystic.ogg', dst: 'audio/music/manor_mystery.ogg' },
      { src: 'Audio/RPG Audio/Audio/bookClose.ogg', dst: 'audio/sfx/clue.ogg' },
      { src: 'Audio/RPG Audio/Audio/doorOpen_1.ogg', dst: 'audio/sfx/vault_open.ogg' },
      { src: 'Audio/Impact Sounds/Audio/footstep_wood_000.ogg', dst: 'audio/sfx/step.ogg' },
    ],
    sprites: [
      { id: 'detective', fromDemo: 'emberfall-haven', fromSprite: 'scout', grade: { hue: 14, sat: 0.85, val: 0.94 } },
      { id: 'desk_clue', fromDemo: 'yuletide-nocturne', fromSprite: 'clue_ledger' },
      { id: 'clock_gear', fromDemo: 'emberfall-haven', fromSprite: 'sundial' },
      { id: 'secret_shelf', fromDemo: 'emberfall-haven', fromSprite: 'chest' },
    ],
    zones: [
      {
        id: 'manor_study',
        name: 'Clockwork Manor — Grand Study',
        width: 14,
        height: 12,
        audioSrc: 'audio/music/manor_mystery.ogg',
        atmosphere: {
          sunDirection: [-0.2, 0.35, 0.8],
          sunColor: [0.95, 0.72, 0.45],
          sunIntensity: 0.24,
          skyAmbient: [0.14, 0.12, 0.18],
          groundAmbient: [0.08, 0.06, 0.05],
          fogColor: [0.09, 0.07, 0.1],
          fogDensity: 0.011,
          shadows: { enabled: true, softness: 0.55, bias: 0.004, resolution: 1024 },
        },
        cells: grid(14, 12, (x, y) => {
          if (x === 0 || y === 0 || x === 13 || y === 11) return 'CASTLE_WALL';
          if (x >= 4 && x <= 9 && y >= 4 && y <= 8) return 'SANCTUM_FLOOR';
          if (x === 7 && y === 2) return 'RUNE_PAD';
          return 'WOOD_BRIDGE';
        }),
        heights: grid(14, 12, (x, y) => (y === 0 || x === 0 || x === 13 || y === 11 ? 2 : y <= 2 ? 1 : 0)),
        sprites: [
          { id: 'detective', type: 'detective', pos: [7, 8.5, 0], bindCamera: true, facing: 'N' },
          { id: 'desk_clue', type: 'desk_clue', pos: [3.2, 5.2, 0] },
          { id: 'clock_gear', type: 'clock_gear', pos: [10.5, 5.5, 0] },
          { id: 'secret_shelf', type: 'secret_shelf', pos: [7, 2.2, 1] },
        ],
        lights: [
          { id: 'hearth', pos: [7, 2.2, 3.2], color: [1.0, 0.68, 0.32], range: 12, intensity: 1.5 },
          { id: 'desk_lamp', pos: [3.2, 5.2, 2.5], color: [1.0, 0.86, 0.52], range: 9, intensity: 1.15 },
          { id: 'clock_glow', pos: [10.5, 5.5, 2.5], color: [0.42, 0.78, 1.0], range: 8, intensity: 0.9 },
        ],
        objects: [
          { id: 'study_desk', type: 'desk', pos: [2.3, 5.2, 0], scale: 1.1 },
          { id: 'desk_chair', type: 'chairDesk', pos: [2.2, 6.4, 0], scale: 1.0 },
          { id: 'study_shelf_c', type: 'bookcaseClosed', pos: [7, 1.3, 1], scale: 1.25 },
          { id: 'study_shelf_w', type: 'bookcaseOpen', pos: [4, 1.4, 1], scale: 1.15 },
          { id: 'study_shelf_e', type: 'bookcaseOpen', pos: [10, 1.4, 1], scale: 1.15 },
          { id: 'study_arch', type: 'diorama-stone-arch', pos: [7, 3.2, 0], scale: 1.1 },
          { id: 'study_chair_1', type: 'chairCushion', pos: [9.8, 7.6, 0], scale: 1.05 },
          { id: 'study_lamp', type: 'lampRoundTable', pos: [3.4, 4.1, 0], scale: 1.1 },
          { id: 'study_barrels', type: 'diorama-barrel', pos: [11.5, 8.8, 0], scale: 1.0 },
        ],
      },
    ],
    modeName: 'point_and_click',
    modeSetup: `-- Clockwork Manor — Point-n-Click Adventure Mode
PnC = PnC or {
  path = {}, pathIdx = 1,
  hasKey = false, hasCrank = false, vaultOpen = false,
  targetHotspot = nil,
}

function pnc_refresh_hud(hoverText)
  local inv = {}
  if PnC.hasKey then table.insert(inv, 'Brass Key') end
  if PnC.hasCrank then table.insert(inv, 'Winding Crank') end
  local invStr = #inv > 0 and table.concat(inv, ', ') or 'Empty'
  pixos.ui.panel('pnc_hud', {
    title = 'CLOCKWORK MANOR · DETECTIVE LOG',
    lines = {
      'Inventory: ' .. invStr,
      'Click any tile or hotspot (Ledger Desk, Clock Sundial, Secret Vault).',
      hoverText and ('Cursor: ' .. hoverText) or (PnC.vaultOpen and 'CASE SOLVED! Heirloom Vault unlocked.' or 'Goal: Unlock the Secret Bookcase Vault')
    }
  })
end

pixos.register_mode('point_and_click', {
  picker = true,
  setup = function()
    pixos.camera_set_angle(14, 40, 14.5, 0)
    pixos.bind_camera('detective')
    pixos.play_bgm('audio/music/manor_mystery.ogg', { volume = 0.6 })
    pnc_refresh_hud(nil)
    pixos.play_cutscene('cutscenes/manor_intro.pxc')
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  local pos = pixos.get_sprite_pos('detective')
  if not pos then return end
  local px, py = pos[1], pos[2]

  local function interact_hotspot(name)
    if name == 'desk' then
      if not PnC.hasKey then
        PnC.hasKey = true
        pixos.play_sfx('audio/sfx/clue.ogg')
        pixos.play_pixel_vfx('vfx/clue_glint.pxfx', { targetId = 'desk_clue' })
        pixos.show_dialogue('Detective', 'Found a Tarnished Brass Key tucked inside the ledger drawer!')
      else
        pixos.show_dialogue('Detective', 'The ledger mentions a Winding Crank hidden inside the eastern sundial mechanism.')
      end
    elseif name == 'gear' then
      if not PnC.hasKey then
        pixos.show_dialogue('Detective', 'The sundial casing is locked. I need a Brass Key to open it.')
      elseif not PnC.hasCrank then
        PnC.hasCrank = true
        pixos.play_sfx('audio/sfx/clue.ogg')
        pixos.play_pixel_vfx('sparkle', { targetId = 'clock_gear' })
        pixos.show_dialogue('Detective', 'Used the Brass Key! Retrieved the Clockwork Winding Crank.')
      else
        pixos.show_dialogue('Detective', 'The sundial mechanism is empty now.')
      end
    elseif name == 'shelf' then
      if PnC.vaultOpen then
        pixos.show_dialogue('Detective', 'The secret vault stands open—the heirloom pocketwatch is safe!')
      elseif PnC.hasCrank then
        PnC.vaultOpen = true
        pixos.play_sfx('audio/sfx/vault_open.ogg')
        pixos.play_pixel_vfx('portal_ring', { targetId = 'secret_shelf' })
        pixos.screen_shake(0.28, 300)
        pixos.show_banner('SECRET VAULT UNLOCKED! CASE SOLVED!', '#fbbf24', 2400)
      else
        pixos.show_dialogue('Detective', 'A hidden keyhole behind the north bookcases—looks like it needs a Winding Crank.')
      end
    end
    pnc_refresh_hud(nil)
  end

  local hovered = pixos.get_hovered_tile()
  pixos.clear_tile_highlights()
  if hovered then
    local hx, hy = hovered.x or hovered[1], hovered.y or hovered[2]
    if hx and hy then pixos.highlight_tile(hx, hy, '#fbbf24') end
  end

  local clicked = pixos.consume_clicked_tile()
  if clicked then
    local tx, ty = clicked.x or clicked[1], clicked.y or clicked[2]
    if tx and ty then
      PnC.targetHotspot = nil
      if math.abs(tx - 3.2) <= 1.2 and math.abs(ty - 5.2) <= 1.2 then PnC.targetHotspot = 'desk'
      elseif math.abs(tx - 10.5) <= 1.2 and math.abs(ty - 5.5) <= 1.2 then PnC.targetHotspot = 'gear'
      elseif math.abs(tx - 7) <= 1.4 and math.abs(ty - 2.2) <= 1.4 then PnC.targetHotspot = 'shelf' end
      local route = pixos.find_path(math.floor(px + 0.5), math.floor(py + 0.5), tx, ty)
      if route and #route > 0 then PnC.path = route; PnC.pathIdx = 1 end
    end
  end

  if PnC.path and PnC.pathIdx <= #PnC.path then
    local wp = PnC.path[PnC.pathIdx]
    local wx, wy = wp.x or wp[1], wp.y or wp[2]
    local dx, dy = wx - px, wy - py
    local dist = math.sqrt(dx * dx + dy * dy)
    if dist < 0.14 then
      PnC.pathIdx = PnC.pathIdx + 1
      if PnC.pathIdx > #PnC.path and PnC.targetHotspot then
        local hs = PnC.targetHotspot; PnC.targetHotspot = nil; interact_hotspot(hs)
      end
    else
      pixos.move_sprite('detective', (dx / dist) * 0.09, (dy / dist) * 0.09)
    end
  else
    local mx, my = 0, 0
    if pixos.input_down('right') or pixos.input_down('d') then mx = 0.085 end
    if pixos.input_down('left') or pixos.input_down('a') then mx = -0.085 end
    if pixos.input_down('down') or pixos.input_down('s') then my = 0.085 end
    if pixos.input_down('up') or pixos.input_down('w') then my = -0.085 end
    if mx ~= 0 or my ~= 0 then pixos.move_sprite('detective', mx, my) end
    if pixos.input_pressed('e') or pixos.input_pressed('space') then
      if math.abs(px - 3.2) + math.abs(py - 5.2) < 2.4 then interact_hotspot('desk')
      elseif math.abs(px - 10.5) + math.abs(py - 5.5) < 2.4 then interact_hotspot('gear')
      elseif math.abs(px - 7) + math.abs(py - 2.2) < 2.8 then interact_hotspot('shelf') end
    end
  end
end
`,
    extraFiles: {
      'vfx/clue_glint.pxfx': `; PixoFX (.pxfx) — Mystery Clue Glint
FX "clue_glint"
CATEGORY feedback
DURATION 0.70
SEED 314
PALETTE #ffffff #fef08a #f59e0b

PHASE 0.00 1.00 front
  SPARK n=10 x=0 y=-6 r=4..18 arm=3..1 col=0..1 glow=1
  RING  x=0 y=0 rx=3..18 ry=2..8 col=2 glow=1 thick=1 ease=out
`,
      'cutscenes/manor_intro.pxc': `# Clockwork Manor — Arrival
@mode live
@transition fade_in [duration=500]
@char Detective portrait=textures/portraits/detective.png
Detective: "Midnight at Clockwork Manor. Click around the study to inspect the Ledger Desk, Sundial Mechanism, and Secret Vault."
@end
`,
    },
  },

  // =========================================================================
  // 5. PUZZLE GAME — Prism Sanctuary
  // =========================================================================
  {
    id: 'prism-sanctuary-puzzle',
    title: 'Prism Sanctuary',
    kind: 'puzzle',
    genre: 'Spatial Puzzle',
    themePreset: 'classic-crystal',
    startLabel: 'Enter Sanctuary',
    tags: ['Puzzle', 'Sokoban', 'Spatial', 'Undo', 'VFX'],
    description:
      'Flagship 2.5HD spatial crystal-pushing puzzle set in a sunlit marble temple surrounded by koi channels. Push painted Eclipse Crystals onto glowing Azure/Emerald Geo Pads with full undo stack, reset, and prismatic beam VFX.',
    controls: {
      move: 'WASD / Arrow Keys (Step & Push)',
      undo: 'Z (Undo Move)',
      reset: 'R (Reset Chamber)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'verdant-sanctum',
      name: 'garden',
      grade: { hue: 165, sat: 0.92, val: 1.02 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: -40, sat: 0.95, val: 1.08 },
    },
    models: [
      { kit: 'Castle Kit', file: 'flag-banner-short.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-fountain.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Retro/Retro Mystic.ogg', dst: 'audio/music/sanctuary.ogg' },
      { src: 'Audio/Impact Sounds/Audio/impactMining_001.ogg', dst: 'audio/sfx/push.ogg' },
      { src: 'Audio/Interface Sounds/Audio/confirmation_002.ogg', dst: 'audio/sfx/lock.ogg' },
    ],
    sprites: [
      { id: 'seeker', fromDemo: 'astral-sanctum', fromSprite: 'lyra_valkyrie', grade: { hue: -10, sat: 1.05, val: 1.05 } },
      { id: 'prism_a', fromDemo: 'astral-sanctum', fromSprite: 'eclipse_crystal', grade: { hue: -60, sat: 1.15, val: 1.1 } },
      { id: 'prism_b', fromDemo: 'astral-sanctum', fromSprite: 'eclipse_crystal', grade: { hue: 40, sat: 1.15, val: 1.1 } },
    ],
    zones: [
      {
        id: 'chamber_alpha',
        name: 'Prism Sanctuary — Marble Sanctum',
        width: 13,
        height: 11,
        audioSrc: 'audio/music/sanctuary.ogg',
        atmosphere: {
          sunDirection: [0.3, 0.5, 0.8],
          sunColor: [0.95, 0.96, 1.0],
          sunIntensity: 0.48,
          skyAmbient: [0.22, 0.28, 0.42],
          groundAmbient: [0.1, 0.12, 0.18],
          fogColor: [0.14, 0.2, 0.34],
          fogDensity: 0.008,
          shadows: { enabled: true, softness: 0.5, bias: 0.004, resolution: 1024 },
        },
        cells: grid(13, 11, (x, y) => {
          if (x === 0 || y === 0 || x === 12 || y === 10) return 'KOI_WATER';
          if (x === 1 || y === 1 || x === 11 || y === 9) return 'ROSEWOOD_WALL';
          if (x === 9 && y === 4) return 'GEO_AZURE';
          if (x === 9 && y === 6) return 'GEO_EMERALD';
          if (x === 6 && y === 5) return 'PILLAR';
          return (x + y) % 2 === 0 ? 'MARBLE_PLAZA' : 'PATH_STONE';
        }),
        heights: grid(13, 11, (x, y) => (x === 0 || y === 0 || x === 12 || y === 10 ? 0 : x === 1 || y === 1 || x === 11 || y === 9 ? 2 : 1)),
        sprites: [
          { id: 'seeker', type: 'seeker', pos: [3, 5, 1], bindCamera: true, facing: 'E' },
          { id: 'prism_a', type: 'prism_a', pos: [5, 4, 1] },
          { id: 'prism_b', type: 'prism_b', pos: [5, 6, 1] },
        ],
        lights: [
          { id: 'pad_light_1', pos: [9, 4, 3], color: [0.22, 0.84, 1.0], range: 8, intensity: 1.35 },
          { id: 'pad_light_2', pos: [9, 6, 3], color: [0.42, 0.95, 0.65], range: 8, intensity: 1.35 },
        ],
        objects: [
          { id: 'pillar_nw', type: 'column-large', pos: [1.5, 1.5, 2], scale: 1.1 },
          { id: 'pillar_ne', type: 'column-large', pos: [11, 1.5, 2], scale: 1.1 },
          { id: 'pillar_sw', type: 'column-large', pos: [1.5, 9, 2], scale: 1.1 },
          { id: 'pillar_se', type: 'column-large', pos: [11, 9, 2], scale: 1.1 },
          { id: 'arch_e', type: 'diorama-stone-arch', pos: [11, 5, 2], scale: 1.1 },
          { id: 'banner_1', type: 'flag-banner-short', pos: [6, 1.2, 2], scale: 1.0 },
          { id: 'fountain_n', type: 'diorama-fountain', pos: [6, 5, 1], scale: 0.7 },
          { id: 'bush_1', type: 'diorama-bush', pos: [3, 1.4, 2], scale: 0.9 },
          { id: 'bush_2', type: 'diorama-bush', pos: [9, 1.4, 2], scale: 0.9 },
        ],
      },
    ],
    modeName: 'puzzle',
    modeSetup: `-- Prism Sanctuary — Grid Sokoban Spatial Puzzle
Puz = Puz or {
  px = 3, py = 5,
  blocks = { { id = 'prism_a', x = 5, y = 4 }, { id = 'prism_b', x = 5, y = 6 } },
  pads = { { x = 9, y = 4 }, { x = 9, y = 6 } },
  moves = 0, solved = false, history = {}, cool = 0,
}

function puz_sync_sprites()
  pixos.set_sprite_pos('seeker', Puz.px, Puz.py, 1)
  for _, b in ipairs(Puz.blocks) do pixos.set_sprite_pos(b.id, b.x, b.y, 1) end
end

function puz_count_aligned()
  local n = 0
  for _, p in ipairs(Puz.pads) do
    for _, b in ipairs(Puz.blocks) do if b.x == p.x and b.y == p.y then n = n + 1 end end
  end
  return n
end

function puz_hud()
  local aligned = puz_count_aligned()
  pixos.ui.counter('moves', { label = 'Moves', value = Puz.moves, icon = '◆' })
  pixos.ui.meter('prisms', { label = 'Prisms Aligned', value = aligned, max = #Puz.pads, color = '#38bdf8' })
  pixos.ui.panel('puz_info', {
    title = 'PRISM SANCTUARY · MARBLE SANCTUM',
    lines = {
      Puz.solved and 'SANCTUM CLEARED! Prismatic resonance restored!' or 'Push both Crystal Prisms onto the glowing East Geo Pads.',
      '[WASD/Arrows] Step & Push  |  [Z] Undo  |  [R] Reset'
    }
  })
end

pixos.register_mode('puzzle', {
  picker = false,
  setup = function()
    pixos.camera_set_angle(0, 50, 15.5, 0)
    pixos.camera_focus(6.5, 5.5, 1)
    pixos.play_bgm('audio/music/sanctuary.ogg', { volume = 0.55 })
    puz_sync_sprites(); puz_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if Puz.cool > 0 then Puz.cool = math.max(0, Puz.cool - 16.67); return end
  if pixos.input_pressed('r') then
    Puz.px, Puz.py = 3, 5
    Puz.blocks[1].x, Puz.blocks[1].y = 5, 4
    Puz.blocks[2].x, Puz.blocks[2].y = 5, 6
    Puz.moves = 0; Puz.solved = false; Puz.history = {}
    puz_sync_sprites(); puz_hud()
    pixos.show_banner('CHAMBER RESET', '#38bdf8', 900)
    return
  end
  if pixos.input_pressed('z') and #Puz.history > 0 then
    local snap = table.remove(Puz.history)
    Puz.px, Puz.py = snap.px, snap.py
    Puz.blocks[1].x, Puz.blocks[1].y = snap.b1x, snap.b1y
    Puz.blocks[2].x, Puz.blocks[2].y = snap.b2x, snap.b2y
    Puz.moves = math.max(0, Puz.moves - 1); Puz.solved = false
    puz_sync_sprites(); puz_hud()
    return
  end

  local dx, dy = 0, 0
  if pixos.input_pressed('right') or pixos.input_pressed('d') then dx = 1
  elseif pixos.input_pressed('left') or pixos.input_pressed('a') then dx = -1
  elseif pixos.input_pressed('down') or pixos.input_pressed('s') then dy = 1
  elseif pixos.input_pressed('up') or pixos.input_pressed('w') then dy = -1 end
  if dx == 0 and dy == 0 then return end

  local function is_wall(x, y) return x <= 1 or y <= 1 or x >= 11 or y >= 9 or (x == 6 and y == 5) end
  local function block_at(x, y)
    for _, b in ipairs(Puz.blocks) do if b.x == x and b.y == y then return b end end
    return nil
  end

  local nx, ny = Puz.px + dx, Puz.py + dy
  if is_wall(nx, ny) then return end
  local blk = block_at(nx, ny)
  if blk then
    local bnx, bny = nx + dx, ny + dy
    if is_wall(bnx, bny) or block_at(bnx, bny) then return end
    table.insert(Puz.history, { px = Puz.px, py = Puz.py, b1x = Puz.blocks[1].x, b1y = Puz.blocks[1].y, b2x = Puz.blocks[2].x, b2y = Puz.blocks[2].y })
    blk.x, blk.y = bnx, bny
    pixos.play_sfx('audio/sfx/push.ogg')
    pixos.play_pixel_vfx('vfx/prism_resonance.pxfx', { targetId = blk.id })
  else
    table.insert(Puz.history, { px = Puz.px, py = Puz.py, b1x = Puz.blocks[1].x, b1y = Puz.blocks[1].y, b2x = Puz.blocks[2].x, b2y = Puz.blocks[2].y })
  end

  Puz.px, Puz.py = nx, ny
  Puz.moves = Puz.moves + 1; Puz.cool = 110
  puz_sync_sprites()
  if not Puz.solved and puz_count_aligned() == #Puz.pads then
    Puz.solved = true
    pixos.play_sfx('audio/sfx/lock.ogg')
    pixos.play_pixel_vfx('holy_beam', { targetId = 'prism_a' })
    pixos.play_pixel_vfx('holy_beam', { targetId = 'prism_b' })
    pixos.show_banner('PRISM SANCTUARY CLEARED IN ' .. tostring(Puz.moves) .. ' MOVES!', '#38bdf8', 2500)
  end
  puz_hud()
end
`,
    extraFiles: {
      'vfx/prism_resonance.pxfx': `; PixoFX (.pxfx) — Prism Alignment Resonance
FX "prism_resonance"
CATEGORY magic
DURATION 0.65
SEED 512
PALETTE #ffffff #38bdf8 #c084fc

PHASE 0.00 1.00 front
  RING  x=0 y=0 rx=4..22 ry=2..10 col=1 glow=1 thick=2 ease=out
  SPARK n=8 x=0 y=-4 r=4..16 arm=2..1 col=0..2 glow=1
`,
    },
  },

  // =========================================================================
  // 6. SIMS-LIKE LIFE SIM — Maple Hearth
  // =========================================================================
  {
    id: 'maple-hearth-life',
    title: 'Maple Hearth',
    kind: 'game',
    genre: 'Life Sim',
    themePreset: 'illuminated-parchment',
    startLabel: 'Move In',
    tags: ['Life Sim', 'Sims-Like', 'Cozy', 'Day-Night Cycle', 'Needs HUD'],
    description:
      'Flagship cozy 2.5HD isometric life sim on a sunlit garden homestead with an orange tabby cat, neighbor Lin, 4 real-time Needs meters (Energy, Hunger, Fun, Social), furniture routines, and dynamic Dawn/Day/Dusk/Night atmosphere lighting.',
    controls: {
      move: 'WASD / Arrows',
      interact: 'E / Space (Bed, Kitchen, Bookshelf, Neighbor)',
      time: 'T (Advance Time of Day)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'verdant-sanctum',
      name: 'garden',
      grade: { hue: 8, sat: 1.08, val: 1.05 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: -18, sat: 0.9, val: 1.25 },
    },
    models: [
      { kit: 'Furniture Kit', file: 'bedDouble.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseOpen.obj' },
      { kit: 'Furniture Kit', file: 'chairCushion.obj' },
      { kit: 'Furniture Kit', file: 'desk.obj' },
      { kit: 'Furniture Kit', file: 'lampRoundTable.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-oak-tree.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bench.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-fence.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-fountain.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Farm Frolics.ogg', dst: 'audio/music/cozy_day.ogg' },
      { src: 'Audio/Interface Sounds/Audio/confirmation_001.ogg', dst: 'audio/sfx/happy.ogg' },
    ],
    sprites: [
      { id: 'resident', fromDemo: 'emberfall-haven', fromSprite: 'terrace_villager', grade: { hue: 15, sat: 1.05, val: 1.02 } },
      { id: 'neighbor_lin', fromDemo: 'emberfall-haven', fromSprite: 'market_vendor', grade: { hue: -12, sat: 1.06, val: 1.02 } },
      { id: 'hearth_cat', fromDemo: 'emberfall-haven', fromSprite: 'orange_tabby_cat' },
    ],
    zones: [
      {
        id: 'hearth_cottage',
        name: 'Maple Hearth — Cozy Cottage & Garden',
        width: 16,
        height: 12,
        audioSrc: 'audio/music/cozy_day.ogg',
        atmosphere: {
          sunDirection: [0.35, 0.55, 0.75],
          sunColor: [1.0, 0.94, 0.82],
          sunIntensity: 0.58,
          skyAmbient: [0.34, 0.42, 0.52],
          groundAmbient: [0.16, 0.18, 0.14],
          fogColor: [0.58, 0.72, 0.84],
          fogDensity: 0.005,
          shadows: { enabled: true, softness: 0.5, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 12, (x, y) => {
          if (x >= 1 && x <= 8 && y >= 1 && y <= 8) {
            if (x === 1 || y === 1 || x === 8 || y === 8) return x === 8 && (y === 4 || y === 5) ? 'PATH_STONE' : 'ROSEWOOD_WALL';
            if (x >= 3 && x <= 6 && y >= 3 && y <= 6) return 'MARBLE_PLAZA';
            return 'WOOD_BRIDGE';
          }
          if (x >= 9 && (y === 4 || y === 5)) return 'PATH_STONE';
          if (x >= 12 && y >= 8 && y <= 10) return 'KOI_WATER';
          return (x + y) % 3 === 0 ? 'WILDFLOWER' : 'GRASS';
        }),
        heights: grid(16, 12, () => 0),
        sprites: [
          { id: 'resident', type: 'resident', pos: [5, 5, 0], bindCamera: true, facing: 'S' },
          { id: 'neighbor_lin', type: 'neighbor_lin', pos: [12, 5, 0], facing: 'W' },
          { id: 'hearth_cat', type: 'hearth_cat', pos: [6.2, 6.2, 0], facing: 'E' },
        ],
        lights: [
          { id: 'cottage_warm', pos: [5, 4.5, 3.2], color: [1.0, 0.86, 0.62], range: 13, intensity: 1.3 },
          { id: 'garden_lantern', pos: [11.5, 4.5, 3], color: [1.0, 0.82, 0.48], range: 10, intensity: 1.0 },
        ],
        objects: [
          { id: 'cottage_bed', type: 'bedDouble', pos: [2.6, 2.6, 0], scale: 1.15 },
          { id: 'cottage_books', type: 'bookcaseOpen', pos: [6.8, 2.2, 0], scale: 1.15 },
          { id: 'cottage_kitchen', type: 'desk', pos: [2.6, 6.6, 0], scale: 1.15 },
          { id: 'cottage_chair', type: 'chairCushion', pos: [6.6, 6.4, 0], scale: 1.1 },
          { id: 'cottage_lamp', type: 'lampRoundTable', pos: [4.2, 2.2, 0], scale: 1.1 },
          { id: 'tree_ne', type: 'diorama-oak-tree', pos: [13.5, 2.2, 0], scale: 1.15 },
          { id: 'tree_sw', type: 'diorama-oak-tree', pos: [2.5, 10.2, 0], scale: 1.05 },
          { id: 'garden_fountain', type: 'diorama-fountain', pos: [11, 2.6, 0], scale: 0.9 },
          { id: 'garden_bench', type: 'diorama-bench', pos: [10.5, 7.2, 0], scale: 1.0 },
          { id: 'fence_1', type: 'diorama-fence', pos: [10, 9.5, 0], scale: 1.0 },
          { id: 'bush_1', type: 'diorama-bush', pos: [9.5, 2, 0], scale: 1.0 },
          { id: 'bush_2', type: 'diorama-bush', pos: [14, 6.5, 0], scale: 1.0 },
        ],
      },
    ],
    modeName: 'life_sim',
    modeSetup: `-- Maple Hearth — Cozy Sims-Like Life Sim
Life = Life or {
  energy = 85, hunger = 80, fun = 75, social = 70,
  hearts = 0, hour = 9, tickAccum = 0,
}

function life_apply_time()
  local h = Life.hour % 24
  if h >= 6 and h < 17 then
    pixos.set_atmosphere({ sunColor = { 1.0, 0.94, 0.82 }, sunIntensity = 0.58, fogColor = { 0.58, 0.72, 0.84 } })
  elseif h >= 17 and h < 20 then
    pixos.set_atmosphere({ sunColor = { 1.0, 0.56, 0.34 }, sunIntensity = 0.35, fogColor = { 0.35, 0.22, 0.3 } })
  else
    pixos.set_atmosphere({ sunColor = { 0.35, 0.48, 0.85 }, sunIntensity = 0.16, fogColor = { 0.08, 0.1, 0.2 } })
  end
end

function life_hud()
  pixos.ui.meter('energy', { label = 'Energy', value = math.floor(Life.energy), max = 100, color = '#38bdf8' })
  pixos.ui.meter('hunger', { label = 'Hunger', value = math.floor(Life.hunger), max = 100, color = '#f59e0b' })
  pixos.ui.meter('fun', { label = 'Fun', value = math.floor(Life.fun), max = 100, color = '#c084fc' })
  pixos.ui.meter('social', { label = 'Social', value = math.floor(Life.social), max = 100, color = '#4ade80' })
  pixos.ui.counter('hearts', { label = 'Cozy Hearts', value = Life.hearts, icon = '♥' })
  pixos.ui.panel('life_info', {
    title = string.format('MAPLE HEARTH · %02d:00', math.floor(Life.hour % 24)),
    lines = {
      'Stand near Bed (NW), Kitchen (SW), Bookshelf (NE), or Lin (Garden) + [E]',
      '[T] Advance Time of Day  |  Keep all Needs happy to earn Cozy Hearts!'
    }
  })
end

pixos.register_mode('life_sim', {
  picker = true,
  setup = function()
    pixos.camera_set_angle(35, 44, 15.0, 0)
    pixos.bind_camera('resident')
    pixos.play_bgm('audio/music/cozy_day.ogg', { volume = 0.5 })
    life_apply_time(); life_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  local pos = pixos.get_sprite_pos('resident')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = 0.085 end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -0.085 end
  if pixos.input_down('down') or pixos.input_down('s') then dy = 0.085 end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -0.085 end
  if dx ~= 0 or dy ~= 0 then pixos.move_sprite('resident', dx, dy) end

  Life.tickAccum = Life.tickAccum + 16.67
  if Life.tickAccum >= 1200 then
    Life.tickAccum = 0
    Life.energy = math.max(0, Life.energy - 1.2)
    Life.hunger = math.max(0, Life.hunger - 1.5)
    Life.fun = math.max(0, Life.fun - 1.0)
    Life.social = math.max(0, Life.social - 0.8)
    Life.hour = (Life.hour + 0.5) % 24
    life_apply_time(); life_hud()
  end

  if pixos.input_pressed('t') then Life.hour = (Life.hour + 4) % 24; life_apply_time(); life_hud() end
  if pixos.input_pressed('e') or pixos.input_pressed('space') then
    if math.abs(px - 2.6) + math.abs(py - 2.6) < 2.3 then
      Life.energy = 100; Life.hour = (Life.hour + 6) % 24; Life.hearts = Life.hearts + 1
      pixos.play_sfx('audio/sfx/happy.ogg'); pixos.play_pixel_vfx('heal_aura', { targetId = 'resident' })
      pixos.show_banner('REFRESHING NAP! ENERGY 100%', '#38bdf8', 1300)
    elseif math.abs(px - 2.6) + math.abs(py - 6.6) < 2.3 then
      Life.hunger = 100; Life.hearts = Life.hearts + 1
      pixos.play_sfx('audio/sfx/happy.ogg'); pixos.play_pixel_vfx('sparkle', { targetId = 'resident' })
      pixos.show_banner('COOKED MAPLE STEW! HUNGER 100%', '#f59e0b', 1300)
    elseif math.abs(px - 6.8) + math.abs(py - 2.2) < 2.3 then
      Life.fun = 100; Life.hearts = Life.hearts + 1
      pixos.play_sfx('audio/sfx/happy.ogg'); pixos.play_pixel_vfx('vfx/cozy_hearts.pxfx', { targetId = 'resident' })
      pixos.show_banner('COZY READING SESSION! FUN 100%', '#c084fc', 1300)
    elseif math.abs(px - 12) + math.abs(py - 5) < 2.6 then
      Life.social = 100; Life.hearts = Life.hearts + 2
      pixos.play_sfx('audio/sfx/happy.ogg'); pixos.play_pixel_vfx('vfx/cozy_hearts.pxfx', { targetId = 'neighbor_lin' })
      pixos.show_dialogue('Neighbor Lin', 'Lovely weather in Maple Hearth today! Drop by the garden anytime.')
    end
    life_apply_time(); life_hud()
  end
end
`,
    extraFiles: {
      'vfx/cozy_hearts.pxfx': `; PixoFX (.pxfx) — Cozy Mood Sparkles
FX "cozy_hearts"
CATEGORY feedback
DURATION 0.85
SEED 602
PALETTE #ffffff #f472b6 #fde047 #4ade80

PHASE 0.00 1.00 front
  BURST n=14 x=0 y=-4 speed=6..18 grav=-22 col=1..3 glow=1 size=2
  SPARK n=8 x=0 y=-8 r=4..18 arm=2..1 col=0..2 glow=1
`,
    },
  },

  // =========================================================================
  // 7. CITY BUILDER — Harborcrest
  // =========================================================================
  {
    id: 'harborcrest-builder',
    title: 'Harborcrest Builder',
    kind: 'game',
    genre: 'City Builder',
    themePreset: 'cobalt-filigree',
    startLabel: 'Found City',
    tags: ['City Builder', 'Strategy', 'Economy', 'Isometric', 'Diorama'],
    description:
      'Flagship elevated 2.5HD coastal city builder populated with Kenney City & Fantasy Town 3D cottages, windmills, market stalls, lantern towers, and harbor fountains. Click tiles to construct, orbit the diorama, and grow Gold, Timber, Population, and Happiness.',
    controls: {
      build: 'Click Tile (Construct Selected Building)',
      tool: '1 Cottage · 2 Market · 3 Windmill · 4 Park',
      camera: 'WASD Pan · Q / E Orbit',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'verdant-sanctum',
      name: 'garden',
      grade: { hue: -6, sat: 1.06, val: 1.06 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: -35, sat: 1.05, val: 1.28 },
    },
    models: [
      { kit: 'City Kit - Suburban', file: 'building-type-a.obj' },
      { kit: 'City Kit - Suburban', file: 'building-type-b.obj' },
      { kit: 'City Kit - Commercial', file: 'building-a.obj' },
      { kit: 'Fantasy Town Kit', file: 'fountain-round-detail.obj' },
      { fromDemo: 'emberfall-haven', file: 'windmill.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-cottage-thatch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-lantern-tower.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stall.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-oak-tree.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Italian Mom.ogg', dst: 'audio/music/harbor_theme.ogg' },
      { src: 'Audio/Impact Sounds/Audio/impactWood_heavy_001.ogg', dst: 'audio/sfx/build.ogg' },
      { src: 'Audio/Interface Sounds/Audio/confirmation_003.ogg', dst: 'audio/sfx/tax.ogg' },
    ],
    sprites: [
      { id: 'cursor_beacon', fromDemo: 'astral-sanctum', fromSprite: 'summon_pedestal' },
      { id: 'town_mayor', fromDemo: 'emberfall-haven', fromSprite: 'orin' },
      { id: 'harbor_vendor', fromDemo: 'emberfall-haven', fromSprite: 'market_vendor' },
    ],
    zones: [
      {
        id: 'harbor_peninsula',
        name: 'Harborcrest — Coastal Peninsula',
        width: 16,
        height: 14,
        audioSrc: 'audio/music/harbor_theme.ogg',
        atmosphere: {
          sunDirection: [0.42, 0.58, 0.7],
          sunColor: [1.0, 0.96, 0.86],
          sunIntensity: 0.62,
          skyAmbient: [0.36, 0.46, 0.6],
          groundAmbient: [0.16, 0.2, 0.16],
          fogColor: [0.62, 0.78, 0.92],
          fogDensity: 0.004,
          shadows: { enabled: true, softness: 0.5, bias: 0.004, resolution: 1024 },
        },
        cells: grid(16, 14, (x, y) => {
          if (x <= 1 || y <= 1 || x >= 14 || y >= 12) return 'KOI_WATER';
          if (x === 7 || x === 8 || y === 6 || y === 7) return 'PATH_STONE';
          if (x >= 6 && x <= 9 && y >= 5 && y <= 8) return 'MARBLE_PLAZA';
          return (x + y) % 3 === 0 ? 'WILDFLOWER' : 'GRASS';
        }),
        heights: grid(16, 14, (x, y) => (x <= 1 || y <= 1 || x >= 14 || y >= 12 ? 0 : 1)),
        sprites: [
          { id: 'cursor_beacon', type: 'cursor_beacon', pos: [7.5, 6.5, 1], bindCamera: true },
          { id: 'town_mayor', type: 'town_mayor', pos: [6.5, 6.5, 1], facing: 'S' },
          { id: 'harbor_vendor', type: 'harbor_vendor', pos: [9, 6.5, 1], facing: 'W' },
        ],
        lights: [
          { id: 'harbor_sun', pos: [8, 7, 10], color: [1.0, 0.95, 0.82], range: 28, intensity: 1.15 },
        ],
        objects: [
          { id: 'town_plaza', type: 'fountain-round-detail', pos: [7.5, 6.5, 1], scale: 1.0 },
          { id: 'cottage_1', type: 'diorama-cottage-thatch', pos: [4, 4, 1], scale: 1.0 },
          { id: 'cottage_2', type: 'building-type-a', pos: [4, 9.5, 1], scale: 0.9 },
          { id: 'cottage_3', type: 'building-type-b', pos: [11, 9.5, 1], scale: 0.9 },
          { id: 'shop_1', type: 'building-a', pos: [11, 4, 1], scale: 0.8 },
          { id: 'windmill_nw', type: 'windmill', pos: [3.2, 3, 1], scale: 0.9 },
          { id: 'lighthouse_ne', type: 'diorama-lantern-tower', pos: [12.5, 3, 1], scale: 1.05 },
          { id: 'stall_1', type: 'diorama-stall', pos: [9.5, 5.5, 1], scale: 0.95 },
          { id: 'tree_1', type: 'diorama-oak-tree', pos: [3, 6.5, 1], scale: 1.0 },
          { id: 'tree_2', type: 'diorama-oak-tree', pos: [12.5, 6.5, 1], scale: 1.0 },
          { id: 'bush_1', type: 'diorama-bush', pos: [5.5, 10.5, 1], scale: 1.0 },
          { id: 'bush_2', type: 'diorama-bush', pos: [9.5, 10.5, 1], scale: 1.0 },
        ],
      },
    ],
    modeName: 'city_builder',
    modeSetup: `-- Harborcrest — Diorama City Builder
City = City or {
  gold = 250, wood = 120, pop = 24, happy = 88,
  tool = 1, built = {}, incomeAccum = 0,
  tools = {
    { name = 'Cottage', costG = 40, costW = 20, pop = 6, inc = 8, happy = 0, col = '#ef4444' },
    { name = 'Market Stall', costG = 70, costW = 30, pop = 2, inc = 22, happy = 4, col = '#3b82f6' },
    { name = 'Windmill', costG = 60, costW = 25, pop = 0, inc = 10, happy = 2, woodInc = 12, col = '#22c55e' },
    { name = 'Lantern Park', costG = 45, costW = 10, pop = 0, inc = 0, happy = 12, col = '#fbbf24' },
  }
}

function city_hud()
  local t = City.tools[City.tool]
  pixos.ui.counter('gold', { label = 'Gold', value = City.gold, icon = '◈' })
  pixos.ui.counter('wood', { label = 'Timber', value = City.wood, icon = '▲' })
  pixos.ui.counter('pop', { label = 'Population', value = City.pop, icon = '☺' })
  pixos.ui.meter('happy', { label = 'Happiness', value = City.happy, max = 100, color = '#4ade80' })
  pixos.ui.panel('builder_bar', {
    title = 'HARBORCREST · TOOL: ' .. t.name .. ' (' .. t.costG .. 'g / ' .. t.costW .. 'w)',
    lines = {
      '[1] Cottage  [2] Market  [3] Windmill  [4] Park  |  Click tile to build',
      '[Q/E] Orbit Diorama  |  [WASD] Pan Camera'
    }
  })
end

pixos.register_mode('city_builder', {
  picker = true,
  setup = function()
    pixos.camera_set_angle(42, 50, 19.5, 0)
    pixos.camera_focus(8, 7, 1)
    pixos.play_bgm('audio/music/harbor_theme.ogg', { volume = 0.5 })
    city_hud()
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if pixos.input_pressed('1') then City.tool = 1; city_hud()
  elseif pixos.input_pressed('2') then City.tool = 2; city_hud()
  elseif pixos.input_pressed('3') then City.tool = 3; city_hud()
  elseif pixos.input_pressed('4') then City.tool = 4; city_hud() end

  if pixos.input_down('q') then pixos.camera_orbit(-1.6, 0) end
  if pixos.input_down('e') then pixos.camera_orbit(1.6, 0) end
  local panX, panY = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then panX = 0.14 end
  if pixos.input_down('left') or pixos.input_down('a') then panX = -0.14 end
  if pixos.input_down('down') or pixos.input_down('s') then panY = 0.14 end
  if pixos.input_down('up') or pixos.input_down('w') then panY = -0.14 end
  if panX ~= 0 or panY ~= 0 then pixos.camera_pan(panX, panY) end

  local hov = pixos.get_hovered_tile()
  pixos.clear_tile_highlights()
  if hov then
    local hx, hy = hov.x or hov[1], hov.y or hov[2]
    if hx and hy and hx > 1 and hy > 1 and hx < 14 and hy < 12 then
      pixos.highlight_tile(hx, hy, City.tools[City.tool].col)
      pixos.set_sprite_pos('cursor_beacon', hx, hy, 1)
    end
  end

  local clk = pixos.consume_clicked_tile()
  if clk then
    local cx, cy = clk.x or clk[1], clk.y or clk[2]
    local key = tostring(cx) .. ':' .. tostring(cy)
    local t = City.tools[City.tool]
    if cx > 1 and cy > 1 and cx < 14 and cy < 12 and not City.built[key] then
      if City.gold >= t.costG and City.wood >= t.costW then
        City.gold = City.gold - t.costG; City.wood = City.wood - t.costW
        City.pop = City.pop + t.pop; City.happy = math.min(100, City.happy + t.happy)
        City.built[key] = t
        pixos.play_sfx('audio/sfx/build.ogg')
        pixos.play_pixel_vfx('vfx/build_burst.pxfx', { targetId = 'cursor_beacon' })
        pixos.show_banner('BUILT ' .. string.upper(t.name) .. '!', t.col, 1100)
        city_hud()
      else
        pixos.ui.toast('Not enough Gold or Timber!', { kind = 'warn', durationMs = 1200 })
      end
    end
  end

  City.incomeAccum = City.incomeAccum + 16.67
  if City.incomeAccum >= 3000 then
    City.incomeAccum = 0
    local gInc, wInc = 14, 8
    for _, b in pairs(City.built) do gInc = gInc + (b.inc or 0); wInc = wInc + (b.woodInc or 0) end
    City.gold = City.gold + gInc; City.wood = City.wood + wInc
    pixos.play_sfx('audio/sfx/tax.ogg'); city_hud()
  end
end
`,
    extraFiles: {
      'vfx/build_burst.pxfx': `; PixoFX (.pxfx) — Construction Dust & Sparkle
FX "build_burst"
CATEGORY feedback
DURATION 0.65
SEED 777
PALETTE #ffffff #fef08a #cbd5e1 #78716c

PHASE 0.00 0.80 back
  SMOKE n=10 x=0 y=2 rise=14 spread=18 r=4..2 col=2..3

PHASE 0.10 1.00 front
  SPARK n=10 x=0 y=-4 r=4..20 arm=2..1 col=0..1 glow=1
`,
    },
  },
];
