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
  // 1. VISUAL NOVEL — Moonlit Conservatory (Overhauled Multi-Scene Flagship)
  // =========================================================================
  {
    id: 'moonlit-conservatory-vn',
    title: 'Moonlit Conservatory',
    kind: 'visual-novel',
    genre: 'Visual Novel',
    themePreset: 'illuminated-parchment',
    startLabel: 'Begin Story',
    tags: ['Visual Novel', 'Branching Narrative', 'SpritzCut', 'Portraits', '2.5HD', 'Multi-Scene'],
    description:
      'Flagship two-scene branching 2.5HD visual novel across a moonlit botanical glasshouse atrium and starlight observatory balcony. Features 8-dir painterly characters, 160x160 illustrated portraits, multi-act SpritzCut 2.0 branching choices, persistent trust/mystery flags, full stage camera controls, and custom starlight_petals.pxfx.',
    controls: {
      advance: 'Space / Enter (Replay / Advance)',
      chapters: '1 / 2 / 3 (Jump Act)',
      scene: 'B (Toggle Atrium / Balcony)',
      camera: 'C (Shot) · Q/E (Orbit) · Z/X (Zoom)',
      walk: 'WASD / Arrows (Explore Stage)',
      menu: 'Esc',
    },
    tilesetSource: {
      demo: 'verdant-sanctum',
      name: 'garden',
      grade: { hue: 215, sat: 0.88, val: 0.8, tint: [36, 44, 92], tintStrength: 0.24 },
    },
    skyboxSource: {
      demo: 'astral-sanctum',
      file: 'astral_eclipse_backdrop.png',
      grade: { hue: 15, sat: 1.08, val: 0.94 },
    },
    backdrops: [
      {
        name: 'bg_glasshouse_night.png',
        demo: 'astral-sanctum',
        file: 'astral_eclipse_backdrop.png',
        grade: { hue: 205, sat: 1.02, val: 0.72, tint: [18, 28, 68], tintStrength: 0.34 },
      },
      {
        name: 'bg_archive_candle.png',
        demo: 'emberfall-haven',
        file: 'skybox_twilight.png',
        grade: { hue: 18, sat: 1.12, val: 0.68, tint: [78, 42, 18], tintStrength: 0.38 },
      },
      {
        name: 'bg_eclipse_dawn.png',
        demo: 'astral-sanctum',
        file: 'astral_eclipse_backdrop.png',
        grade: { hue: 28, sat: 1.18, val: 0.96, tint: [92, 54, 118], tintStrength: 0.24 },
      },
    ],
    models: [
      { kit: 'Fantasy Town Kit', file: 'fountain-round-detail.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseOpen.obj' },
      { kit: 'Furniture Kit', file: 'bookcaseClosed.obj' },
      { kit: 'Furniture Kit', file: 'chairCushion.obj' },
      { kit: 'Furniture Kit', file: 'desk.obj' },
      { kit: 'Furniture Kit', file: 'lampRoundTable.obj' },
      { kit: 'Fantasy Town Kit', file: 'lantern.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bench.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-parapet.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bush.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-oak-tree.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-streetlamp.obj' },
    ],
    audio: [
      { src: 'Audio/Music Loops/Loops/Night at the Beach.ogg', dst: 'audio/music/conservatory.ogg' },
      { src: 'Audio/Interface Sounds/Audio/select_002.ogg', dst: 'audio/sfx/choice.ogg' },
      { src: 'Audio/RPG Audio/Audio/bookFlip1.ogg', dst: 'audio/sfx/page.ogg' },
      { src: 'Audio/Interface Sounds/Audio/confirmation_002.ogg', dst: 'audio/sfx/chime.ogg' },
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
          fogNear: 30,
          fogFar: 92,
          fogHeightFalloff: 0.2,
          rimLightColor: [0.76, 0.56, 1.0],
          rimLightStrength: 0.5,
          bounceStrength: 0.16,
          wetness: 0.34,
          windStrength: 0.2,
          windDirection: [1, 0.3],
          shadows: { enabled: true, softness: 0.55, bias: 0.004, resolution: 1024 },
        },
        postProcessing: {
          bloom: { enabled: true, threshold: 0.48, intensity: 0.72, radius: 2.8 },
          ssao: { enabled: true, intensity: 0.46, radius: 2.2, bias: 0.08, maxDistance: 4.6 },
          toneMap: { enabled: true, mode: 'aces', exposure: 1.08, contrast: 1.22, saturation: 1.24 },
          vignette: { enabled: true, intensity: 0.4, softness: 0.54 },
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
          if (y === 0 || x === 0 || x === 15) return 2;
          if (y <= 3) return 1;
          return 0;
        }),
        sprites: [
          { id: 'celeste', type: 'celeste', pos: [6, 7.5, 0], bindCamera: true, facing: 'E' },
          { id: 'rowan', type: 'rowan', pos: [9.5, 7.5, 0], facing: 'W', scripts: { onInteract: 'sprite/talk_rowan' } },
          { id: 'archivist', type: 'archivist', pos: [7.5, 2.2, 1], facing: 'S', scripts: { onInteract: 'sprite/talk_archivist' } },
          { id: 'familiar_cat', type: 'familiar_cat', pos: [5.2, 8.8, 0], facing: 'E', scripts: { onInteract: 'sprite/pet_cat' } },
        ],
        portals: [
          { id: 'to_balcony', pos: [7.5, 1.2, 1], targetMap: 'starlight_balcony', targetPortal: 'from_atrium', transition: 'fade' },
        ],
        lights: [
          { id: 'moon_key', pos: [7.5, 7, 6.2], color: [0.72, 0.82, 1.0], range: 17, intensity: 1.35 },
          { id: 'lantern_west', pos: [4.5, 6, 2.6], color: [1.0, 0.78, 0.46], range: 10, intensity: 1.25, flicker: { speed: 0.11, amount: 0.06 } },
          { id: 'lantern_east', pos: [10.5, 6, 2.6], color: [0.78, 0.52, 1.0], range: 10, intensity: 1.2, flicker: { speed: 0.1, amount: 0.05 } },
          { id: 'altar_glow', pos: [7.5, 2, 3.2], color: [0.95, 0.85, 1.0], range: 10, intensity: 1.35 },
          { id: 'lamp_sw', pos: [4.8, 10.5, 2.8], color: [1.0, 0.74, 0.42], range: 9, intensity: 1.05, flicker: { speed: 0.12, amount: 0.06 } },
          { id: 'lamp_se', pos: [10.2, 10.5, 2.8], color: [1.0, 0.74, 0.42], range: 9, intensity: 1.05, flicker: { speed: 0.12, amount: 0.06 } },
        ],
        emitters: [
          { id: 'moon_motes', pos: [7.5, 7, 2], preset: 'fireflies', rate: 14 },
          { id: 'koi_mist_w', pos: [2.2, 7.5, 0.3], preset: 'mist', rate: 10, size: 1.6 },
          { id: 'koi_mist_e', pos: [13.2, 7.5, 0.3], preset: 'mist', rate: 10, size: 1.6 },
          { id: 'fountain_spray', pos: [7.5, 7.5, 1.4], preset: 'fountain', rate: 12 },
        ],
        decals: [
          { id: 'atrium_puddle_w', pos: [5.4, 7.6, 0.02], shape: 'puddle', size: [2.0, 1.3], color: [0.68, 0.78, 1.0], opacity: 0.25, wetness: 0.96 },
          { id: 'atrium_puddle_e', pos: [9.8, 7.6, 0.02], shape: 'puddle', size: [1.9, 1.3], color: [0.78, 0.56, 1.0], opacity: 0.24, wetness: 0.95 },
        ],
        objects: [
          { id: 'atrium_fountain', type: 'fountain-round-detail', pos: [7.5, 7.5, 0], scale: 1.05 },
          { id: 'north_arch', type: 'diorama-stone-arch', pos: [7.5, 4.2, 0.5], scale: 1.25 },
          { id: 'col_nw', type: 'column-large', pos: [4.2, 4.2, 0.5], scale: 1.05 },
          { id: 'col_ne', type: 'column-large', pos: [10.8, 4.2, 0.5], scale: 1.05 },
          { id: 'shelf_w1', type: 'bookcaseOpen', pos: [4.5, 1.8, 1], scale: 1.15 },
          { id: 'shelf_w2', type: 'bookcaseClosed', pos: [2.8, 1.8, 1], scale: 1.1 },
          { id: 'shelf_e1', type: 'bookcaseOpen', pos: [10.5, 1.8, 1], scale: 1.15 },
          { id: 'shelf_e2', type: 'bookcaseClosed', pos: [12.2, 1.8, 1], scale: 1.1 },
          { id: 'desk_n', type: 'desk', pos: [7.5, 1.4, 1], scale: 1.05 },
          { id: 'desk_lamp_n', type: 'lampRoundTable', pos: [6.7, 1.4, 1], scale: 1.1 },
          { id: 'chair_n', type: 'chairCushion', pos: [8.6, 1.8, 1], scale: 1.0 },
          { id: 'bench_w', type: 'diorama-bench', pos: [5, 10.5, 0], scale: 1.05 },
          { id: 'bench_e', type: 'diorama-bench', pos: [10, 10.5, 0], scale: 1.05 },
          { id: 'streetlamp_sw', type: 'diorama-streetlamp', pos: [3.2, 5.5, 0], scale: 1.05, emissiveStrength: 1.1 },
          { id: 'streetlamp_se', type: 'diorama-streetlamp', pos: [12.4, 5.5, 0], scale: 1.05, emissiveStrength: 1.1 },
          { id: 'lantern_1', type: 'lantern', pos: [4.5, 5.5, 0], scale: 1.15 },
          { id: 'lantern_2', type: 'lantern', pos: [10.5, 5.5, 0], scale: 1.15 },
          { id: 'parapet_w', type: 'diorama-parapet', pos: [4.8, 4.0, 1], scale: 1.1 },
          { id: 'parapet_e', type: 'diorama-parapet', pos: [10.2, 4.0, 1], scale: 1.1 },
          { id: 'tree_nw', type: 'diorama-oak-tree', pos: [1.6, 2.2, 1], scale: 1.2 },
          { id: 'tree_ne', type: 'diorama-oak-tree', pos: [13.8, 2.2, 1], scale: 1.2 },
          { id: 'bush_sw', type: 'diorama-bush', pos: [4.5, 11.8, 0], scale: 1.05 },
          { id: 'bush_se', type: 'diorama-bush', pos: [10.5, 11.8, 0], scale: 1.05 },
        ],
      },
      {
        id: 'starlight_balcony',
        name: 'Moonlit Conservatory — Starlight Balcony',
        width: 14,
        height: 12,
        audioSrc: 'audio/music/conservatory.ogg',
        atmosphere: {
          sunDirection: [-0.28, 0.36, 0.88],
          sunColor: [0.68, 0.62, 1.0],
          sunIntensity: 0.24,
          skyAmbient: [0.18, 0.16, 0.38],
          groundAmbient: [0.06, 0.08, 0.14],
          fogColor: [0.08, 0.08, 0.24],
          fogDensity: 0.012,
          fogNear: 26,
          fogFar: 88,
          fogHeightFalloff: 0.18,
          rimLightColor: [0.85, 0.62, 1.0],
          rimLightStrength: 0.6,
          bounceStrength: 0.14,
          wetness: 0.42,
          windStrength: 0.32,
          windDirection: [1, 0.2],
          shadows: { enabled: true, softness: 0.6, bias: 0.004, resolution: 1024 },
        },
        postProcessing: {
          bloom: { enabled: true, threshold: 0.44, intensity: 0.82, radius: 3.1 },
          ssao: { enabled: true, intensity: 0.48, radius: 2.2, bias: 0.08, maxDistance: 4.8 },
          toneMap: { enabled: true, mode: 'aces', exposure: 1.1, contrast: 1.24, saturation: 1.28 },
          vignette: { enabled: true, intensity: 0.44, softness: 0.52 },
        },
        cells: grid(14, 12, (x, y) => {
          if (y <= 1 || y >= 10 || x <= 1 || x >= 12) return 'KOI_WATER';
          if (x >= 4 && x <= 9 && y >= 3 && y <= 8) return 'MARBLE_PLAZA';
          return 'PATH_STONE';
        }),
        heights: grid(14, 12, (x, y) => (y <= 1 || y >= 10 || x <= 1 || x >= 12 ? 0 : 1)),
        sprites: [
          { id: 'celeste', type: 'celeste', pos: [5.5, 6.0, 1], bindCamera: true, facing: 'E' },
          { id: 'rowan', type: 'rowan', pos: [8.2, 6.0, 1], facing: 'W', scripts: { onInteract: 'sprite/talk_rowan' } },
          { id: 'familiar_cat', type: 'familiar_cat', pos: [6.8, 7.6, 1], facing: 'N', scripts: { onInteract: 'sprite/pet_cat' } },
        ],
        portals: [
          { id: 'from_atrium', pos: [6.8, 9.2, 1], targetMap: 'conservatory_hall', targetPortal: 'to_balcony', transition: 'fade' },
        ],
        lights: [
          { id: 'eclipse_crown', pos: [6.8, 2.6, 5.2], color: [0.82, 0.62, 1.0], range: 16, intensity: 1.6 },
          { id: 'balcony_lamp_w', pos: [3.2, 5.5, 3.0], color: [1.0, 0.78, 0.48], range: 10, intensity: 1.3, flicker: { speed: 0.1, amount: 0.06 } },
          { id: 'balcony_lamp_e', pos: [10.4, 5.5, 3.0], color: [1.0, 0.78, 0.48], range: 10, intensity: 1.3, flicker: { speed: 0.1, amount: 0.06 } },
        ],
        emitters: [
          { id: 'star_fireflies', pos: [6.8, 5.5, 2.2], preset: 'fireflies', rate: 16 },
          { id: 'balcony_mist', pos: [6.8, 1.8, 0.6], preset: 'mist', rate: 12, size: 1.8 },
        ],
        objects: [
          { id: 'balc_arch', type: 'diorama-stone-arch', pos: [6.8, 2.6, 1], scale: 1.35 },
          { id: 'balc_col_w', type: 'column-large', pos: [3.2, 3.0, 1], scale: 1.15 },
          { id: 'balc_col_e', type: 'column-large', pos: [10.4, 3.0, 1], scale: 1.15 },
          { id: 'balc_lamp_w', type: 'diorama-streetlamp', pos: [2.6, 4.6, 1], scale: 1.05, emissiveStrength: 1.1 },
          { id: 'balc_lamp_e', type: 'diorama-streetlamp', pos: [11.0, 4.6, 1], scale: 1.05, emissiveStrength: 1.1 },
          { id: 'balc_parapet_w', type: 'diorama-parapet', pos: [4.6, 2.4, 1], scale: 1.15 },
          { id: 'balc_parapet_e', type: 'diorama-parapet', pos: [9.0, 2.4, 1], scale: 1.15 },
          { id: 'balc_bench_w', type: 'diorama-bench', pos: [3.8, 7.8, 1], scale: 1.0 },
          { id: 'balc_bench_e', type: 'diorama-bench', pos: [9.6, 7.8, 1], scale: 1.0 },
          { id: 'balc_desk', type: 'desk', pos: [6.8, 3.6, 1], scale: 1.0 },
          { id: 'balc_bush_w', type: 'diorama-bush', pos: [2.6, 8.6, 1], scale: 1.0 },
          { id: 'balc_bush_e', type: 'diorama-bush', pos: [10.8, 8.6, 1], scale: 1.0 },
        ],
      },
      {
        id: 'archive_chamber',
        name: 'Moonlit Conservatory — Eclipse Archive Chamber',
        width: 14,
        height: 12,
        audioSrc: 'audio/music/conservatory.ogg',
        atmosphere: {
          sunDirection: [0.15, 0.38, 0.9],
          sunColor: [1.0, 0.72, 0.42],
          sunIntensity: 0.24,
          skyAmbient: [0.18, 0.13, 0.16],
          groundAmbient: [0.09, 0.06, 0.05],
          fogColor: [0.11, 0.07, 0.1],
          fogDensity: 0.013,
          fogNear: 20,
          fogFar: 74,
          fogHeightFalloff: 0.22,
          rimLightColor: [1.0, 0.68, 0.32],
          rimLightStrength: 0.56,
          bounceStrength: 0.18,
          wetness: 0.18,
          windStrength: 0.08,
          windDirection: [1, 0],
          shadows: { enabled: true, softness: 0.58, bias: 0.004, resolution: 1024 },
        },
        postProcessing: {
          bloom: { enabled: true, threshold: 0.46, intensity: 0.78, radius: 3.0 },
          ssao: { enabled: true, intensity: 0.52, radius: 2.3, bias: 0.08, maxDistance: 4.8 },
          toneMap: { enabled: true, mode: 'aces', exposure: 1.08, contrast: 1.24, saturation: 1.2 },
          vignette: { enabled: true, intensity: 0.48, softness: 0.5 },
        },
        cells: grid(14, 12, (x, y) => {
          if (x === 0 || y === 0 || x === 13 || y === 11) return 'ROSE_HEDGE';
          if (x >= 5 && x <= 8 && y >= 3 && y <= 5) return 'MARBLE_PLAZA';
          if (x === 6 || x === 7) return 'PATH_STONE';
          return 'GROTTO_FLOOR';
        }),
        heights: grid(14, 12, (x, y) => (y === 0 || x === 0 || x === 13 ? 2 : y <= 2 ? 1 : 0)),
        sprites: [
          { id: 'celeste', type: 'celeste', pos: [6.5, 8.8, 0], bindCamera: true, facing: 'N' },
          { id: 'rowan', type: 'rowan', pos: [8.4, 8.8, 0], facing: 'N', scripts: { onInteract: 'sprite/talk_rowan' } },
          { id: 'archivist', type: 'archivist', pos: [6.8, 3.0, 0], facing: 'S', scripts: { onInteract: 'sprite/talk_archivist' } },
        ],
        portals: [
          { id: 'to_atrium', pos: [6.8, 10.6, 0], targetMap: 'conservatory_hall', targetPortal: 'to_balcony', transition: 'fade' },
          { id: 'to_balcony_upper', pos: [6.8, 1.8, 1], targetMap: 'starlight_balcony', targetPortal: 'from_atrium', transition: 'fade' },
        ],
        lights: [
          { id: 'candle_key', pos: [6.8, 4.4, 3.2], color: [1.0, 0.72, 0.36], range: 13, intensity: 1.55, flicker: { speed: 0.12, amount: 0.07 } },
          { id: 'archive_lamp_w', pos: [3.2, 5.8, 2.8], color: [1.0, 0.66, 0.3], range: 10, intensity: 1.25, flicker: { speed: 0.11, amount: 0.06 } },
          { id: 'archive_lamp_e', pos: [10.4, 5.8, 2.8], color: [0.82, 0.56, 1.0], range: 10, intensity: 1.1 },
        ],
        emitters: [
          { id: 'archive_embers', pos: [6.8, 5.2, 1.8], preset: 'embers', rate: 10 },
          { id: 'archive_motes', pos: [6.8, 6.2, 2.2], preset: 'fireflies', rate: 12 },
        ],
        objects: [
          { id: 'arch_shelf_w1', type: 'bookcaseOpen', pos: [2.8, 2.4, 1], scale: 1.2 },
          { id: 'arch_shelf_w2', type: 'bookcaseClosed', pos: [4.6, 2.4, 1], scale: 1.2 },
          { id: 'arch_shelf_e1', type: 'bookcaseOpen', pos: [9.0, 2.4, 1], scale: 1.2 },
          { id: 'arch_shelf_e2', type: 'bookcaseClosed', pos: [10.8, 2.4, 1], scale: 1.2 },
          { id: 'arch_desk_c', type: 'desk', pos: [6.8, 4.2, 0], scale: 1.18 },
          { id: 'arch_lamp_c', type: 'lampRoundTable', pos: [6.0, 4.1, 0], scale: 1.2 },
          { id: 'arch_chair_c', type: 'chairCushion', pos: [8.0, 4.4, 0], scale: 1.05 },
          { id: 'arch_col_w', type: 'column-large', pos: [2.4, 4.4, 0], scale: 1.1 },
          { id: 'arch_col_e', type: 'column-large', pos: [11.2, 4.4, 0], scale: 1.1 },
          { id: 'arch_lantern_w', type: 'lantern', pos: [3.2, 5.8, 0], scale: 1.2 },
          { id: 'arch_lantern_e', type: 'lantern', pos: [10.4, 5.8, 0], scale: 1.2 },
        ],
      },
    ],
    ambientNpcs: [
      { id: 'familiar_cat', radius: 1.5, speed: 0.02, pauseMin: 1100, pauseMax: 2400, lookAtId: 'celeste', moodVfx: 'sparkle', initialWait: 300 },
    ],
    modeName: 'visual_novel',
    modeSetup: `-- Moonlit Conservatory — Flagship Two-Scene Visual Novel Mode
VN = VN or {
  act = 1,
  trust = 50,
  mystery = 20,
  angleIdx = 0,
  sceneIdx = 0,
  pendingIntro = false,
  hudShown = false,
}

function vn_sync_flags()
  pixos.set_flag('vn_act', VN.act)
  pixos.set_flag('vn_trust', VN.trust)
  pixos.set_flag('vn_mystery', VN.mystery)
  pixos.set_flag('vn_angle', VN.angleIdx)
end

function vn_load_flags()
  local a = pixos.get_flag('vn_act'); if a then VN.act = a end
  local t = pixos.get_flag('vn_trust'); if t then VN.trust = t end
  local m = pixos.get_flag('vn_mystery'); if m then VN.mystery = m end
  local g = pixos.get_flag('vn_angle'); if g then VN.angleIdx = g end
end

function vn_apply_shot(dur)
  local d = dur or 550
  if VN.angleIdx == 0 then
    pixos.camera_set_angle(18, 34, 10.8, d); pixos.camera_focus(7.5, 7.2, 0.7)
  elseif VN.angleIdx == 1 then
    pixos.camera_set_angle(-22, 30, 9.0, d); pixos.camera_focus(6.2, 7.4, 0.65)
  elseif VN.angleIdx == 2 then
    pixos.camera_set_angle(22, 30, 9.0, d); pixos.camera_focus(9.4, 7.4, 0.65)
  else
    pixos.camera_set_angle(0, 38, 13.8, d); pixos.camera_focus(7.5, 5.8, 0.8)
  end
end

function vn_hide_hud()
  if pixos.ui and pixos.ui.remove then
    pcall(function() pixos.ui.remove('vn_controls') end)
    pcall(function() pixos.ui.remove('trust') end)
    pcall(function() pixos.ui.remove('mystery') end)
  elseif pixos.ui and pixos.ui.panel then
    pixos.ui.panel('vn_controls', { title = '', lines = {} })
  end
  VN.hudShown = false
end

function vn_refresh_hud()
  local shotNames = { 'Two-Shot', 'Celeste CU', 'Rowan CU', 'Establishing' }
  local sceneName = VN.sceneIdx == 0 and 'Glasshouse Atrium' or 'Starlight Balcony'
  pixos.ui.meter('trust', { label = 'Rowan Trust', value = VN.trust, max = 100, color = '#38bdf8' })
  pixos.ui.meter('mystery', { label = 'Starlight Clue', value = VN.mystery, max = 100, color = '#c084fc' })
  pixos.ui.panel('vn_controls', {
    title = sceneName .. ' · Act ' .. tostring(VN.act) .. ' · ' .. shotNames[(VN.angleIdx % 4) + 1],
    lines = {
      '[1] Act I   [2] Act II   [3] Finale   [B] Atrium / Balcony',
      '[C] Shot   [Q/E] Orbit   [Z/X] Zoom   [WASD] Walk   [Space] Read'
    }
  })
  VN.hudShown = true
end

function vn_play_act(actNum)
  VN.act = actNum
  vn_sync_flags()
  vn_hide_hud()
  local path = actNum == 1 and 'cutscenes/act1_arrival.pxc'
    or (actNum == 2 and 'cutscenes/act2_confession.pxc' or 'cutscenes/act3_starlight_ending.pxc')
  pixos.play_cutscene(path)
end

pixos.register_mode('visual_novel', {
  picker = false,
  setup = function()
    vn_load_flags()
    vn_apply_shot(0)
    pixos.set_bloom({ intensity = 0.56, threshold = 0.62 })
    pixos.set_focal_shift({ focusY = 0.52, focusRange = 0.34, blurAmount = 1.2, bokehBoost = 0.8 })
    pixos.play_bgm('audio/music/conservatory.ogg', { volume = 0.62 })
    pixos.on('save:loaded', function()
      vn_load_flags(); vn_apply_shot(300); vn_refresh_hud()
    end)
    if not pixos.get_flag('vn_intro_seen') then
      VN.pendingIntro = true
    else
      vn_refresh_hud()
    end
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end

  -- Start Act I only after the Start Menu is dismissed (prevents key capture glitch)
  if VN.pendingIntro then
    VN.pendingIntro = false
    pixos.set_flag('vn_intro_seen', true)
    vn_play_act(1)
    return
  end

  -- Keep reading mode clean & conflict-free while a SpritzCut act is playing
  local playing = pixos.is_cutscene_playing and pixos.is_cutscene_playing()
  if playing then
    if VN.hudShown then vn_hide_hud() end
    return
  end

  -- Restore minimal exploration HUD once dialogue finishes
  if not VN.hudShown then
    vn_refresh_hud()
  end

  -- Smooth stage orbit & zoom during exploration
  if pixos.input_down('q') then pixos.camera_orbit(-1.5, 0) end
  if pixos.input_down('e') then pixos.camera_orbit(1.5, 0) end
  if pixos.input_down('z') then pixos.camera_zoom(-0.18) end
  if pixos.input_down('x') then pixos.camera_zoom(0.18) end

  -- Optional free walk around the conservatory stage
  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = 0.08 end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -0.08 end
  if pixos.input_down('down') or pixos.input_down('s') then dy = 0.08 end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -0.08 end
  if dx ~= 0 or dy ~= 0 then pixos.move_sprite('celeste', dx, dy) end

  if pixos.input_pressed('1') then
    pixos.play_sfx('audio/sfx/page.ogg')
    vn_play_act(1)
  elseif pixos.input_pressed('2') then
    VN.trust = math.min(100, VN.trust + 20)
    VN.mystery = math.min(100, VN.mystery + 30)
    pixos.play_sfx('audio/sfx/choice.ogg')
    vn_play_act(2)
  elseif pixos.input_pressed('3') then
    VN.mystery = 100
    pixos.play_sfx('audio/sfx/chime.ogg')
    vn_play_act(3)
  elseif pixos.input_pressed('b') then
    VN.sceneIdx = (VN.sceneIdx + 1) % 3
    local target = VN.sceneIdx == 0 and 'conservatory_hall' or (VN.sceneIdx == 1 and 'archive_chamber' or 'starlight_balcony')
    local label = VN.sceneIdx == 0 and 'GLASSHOUSE ATRIUM' or (VN.sceneIdx == 1 and 'ECLIPSE ARCHIVE' or 'STARLIGHT BALCONY')
    pixos.transition_zone(target)
    pixos.play_sfx('audio/sfx/page.ogg')
    pixos.show_banner(label, '#c084fc', 1200)
    vn_refresh_hud()
  elseif pixos.input_pressed('c') then
    VN.angleIdx = (VN.angleIdx + 1) % 4
    vn_sync_flags(); vn_apply_shot(550); vn_refresh_hud()
  elseif pixos.input_pressed('space') then
    vn_play_act(VN.act)
  end
end
`,
    trophies: [
      { id: 'vn_starlight', title: 'Starlight Vow', description: 'Open the dome in the Starlight Vow ending.' },
      { id: 'vn_eclipse', title: 'Sealed Eclipse', description: 'Preserve the secret in the Sealed Eclipse ending.' },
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
      'vfx/eclipse_chime.pxfx': `; PixoFX (.pxfx) — Eclipse Bell Resonance
FX "eclipse_chime"
CATEGORY magic
DURATION 0.95
SEED 823
PALETTE #ffffff #bae6fd #a855f7 #fde047

PHASE 0.00 1.00 front
  RING   x=0 y=0 rx=4..38 ry=2..16 col=1 glow=1 thick=2 ease=out
  SIGIL  x=0 y=0 pts=6 step=2 rx=6..28 ry=3..12 rot=0..2.2 col=2 col2=3 glow=1
`,
      'cutscenes/act1_arrival.pxc': `# Moonlit Conservatory — Act I: The Unlatched Dome
# Paced with clean pauses so HUD overlays, backdrops & cut-ins clear before camera rails move.
@char Celeste portrait=textures/portraits/celeste.png
@char Rowan portrait=textures/portraits/rowan.png
@char Archivist portrait=textures/portraits/archivist.png
@backdrop textures/backdrops/bg_glasshouse_night.png [fadeIn=600]
@transition fade_in [duration=800]
@wait 450
@subtitle "ACT I · The Unlatched Dome" [duration=2400]
@subtitle clear
@wait 500
*Celeste: [position=left,expression=surprised] "Two chimes past midnight. The glasshouse bell hasn't rung twice since the night my mother vanished."
@wait 450
@transition fade_out [duration=600]
@mode live
@zone conservatory_hall [effect=fade,duration=900]
@sprite celeste teleport 7.0 10.2 0
@sprite rowan teleport 9.4 8.0 0
@sprite celeste animate idle
@sprite rowan animate idle
@wait 700
@parallel
@camera rail (7.5,9.6,0.6) (7.5,7.6,0.7) [duration=2200,distance=10.8,yaw=14,pitch=40]
@sprite celeste walk 6.2 7.5 [duration=2000,anim=walk]
@sprite rowan walk 8.6 7.5 [duration=1600,lookAt=celeste]
@endparallel
@wait 550
@vfx vfx/starlight_petals.pxfx [target=celeste]
@wait 400
@emotion Rowan concerned
Rowan: "Don't look at the rafters—look at the brass latch on the north stair. Someone opened the dome from inside."
@wait 350
@emotion Celeste serious
Celeste: "The Starlight Orchid only blooms during an eclipse. If the roof is open early, the memory frost will spill across the city."
@wait 400
*Rowan: [position=right,expression=gentle] "I saw lantern light moving along the upper arch a minute before you arrived. Don't climb up there alone."
@wait 500
? Confide in Rowan and walk to the Starlight Orchid together -> orchid_path
? Stride up the north stair alone to confront the Archivist -> terrace_path

@label orchid_path
@wait 550
@vfx vfx/eclipse_chime.pxfx [target=rowan]
@sfx audio/sfx/choice.ogg
@wait 450
*Rowan: [position=right,expression=relieved] "Thank you for trusting me, Celeste. Look—a silver thread is tangled in the petals, leading straight to the Archive."
@wait 600
@parallel
@sprite celeste walk 7.0 5.4 [duration=1700,anim=walk]
@sprite rowan walk 8.1 5.4 [duration=1700,anim=walk]
@camera focus 7.5,5.2,0.8 [duration=1500,distance=9.4,yaw=-12,pitch=38]
@endparallel
@wait 500
@emotion Celeste determined
Celeste: "Then we go together. Nobody rewrites tonight without both of us watching."
@set vn_route orchid
@goto act1_end

@label terrace_path
@wait 550
@sfx audio/sfx/page.ogg
@wait 400
@parallel
@sprite celeste walk 7.5 3.6 [duration=1800,anim=walk]
@camera focus 7.5,2.8,1.0 [duration=1600,distance=9.0,yaw=16,pitch=38]
@endparallel
@wait 500
*Archivist: [position=right,expression=calm] "Sharp footsteps for a midnight intruder, Celeste. You needn't hide behind the columns."
@wait 350
@emotion Celeste sharp
Celeste: "The dome wasn't forced. Who gave you the key to the eclipse lock?"
@wait 350
@emotion Archivist knowing
Archivist: "No one forced it. The latch recognized the person it was built to wait for."
@set vn_route terrace
@goto act1_end

@label act1_end
@wait 600
@transition fade_out [duration=800]
@end
`,
      'cutscenes/act2_confession.pxc': `# Moonlit Conservatory — Act II: The Eclipse Ledger
# Transitions to Set II (archive_chamber), warm candlelight backdrop plate -> clean live pacing & cut-ins.
@char Archivist portrait=textures/portraits/archivist.png
@char Celeste portrait=textures/portraits/celeste.png
@char Rowan portrait=textures/portraits/rowan.png
@backdrop textures/backdrops/bg_archive_candle.png [fadeIn=600]
@transition fade_in [duration=800]
@wait 450
@subtitle "ACT II · The Eclipse Ledger" [duration=2400]
@subtitle clear
@wait 550
@transition fade_out [duration=600]
@mode live
@zone archive_chamber [effect=fade,duration=950]
@sprite celeste teleport 6.5 8.4 0
@sprite rowan teleport 8.2 8.4 0
@sprite archivist teleport 6.8 2.6 0
@sprite celeste animate idle
@sprite rowan animate idle
@sprite archivist animate idle
@wait 700
@parallel
@camera rail (6.8,8.2,0.6) (6.8,4.8,0.8) [duration=2100,distance=10.4,yaw=-10,pitch=40]
@sprite celeste walk 6.6 5.8 [duration=1700,anim=walk]
@sprite archivist walk 6.8 3.6 [duration=1400,lookAt=celeste]
@endparallel
@wait 550
*Archivist: [position=right,expression=somber] "Every glasshouse keeps specimens. This one keeps nights the city couldn't bear to lose."
@wait 350
@emotion Celeste quiet
Celeste: "My mother's entries stop three winters ago—right beside a pressed orchid petal. What happened to the pages after?"
@wait 350
@emotion Archivist calm
Archivist: "They haven't dried yet. Turn the brass clasp if you want to know what the conservatory remembers next."
@wait 500
? Read tonight's entry beside Rowan -> tonight_entry
? Break the wax seal on the final page -> sealed_entry

@label tonight_entry
@wait 550
@sprite rowan walk 7.6 5.6 [duration=1200,lookAt=celeste]
@wait 400
@vfx vfx/starlight_petals.pxfx [target=celeste]
@sfx audio/sfx/choice.ogg
@wait 400
*Celeste: [position=left,expression=moved] "Our names are written in twin silver ink—standing beneath the balcony lantern before the bell ever rang."
@wait 350
@emotion Rowan warm
Rowan: "Maybe the ledger isn't trapping us, Celeste. Maybe it's reminding us we chose to stay."
@set vn_clue tonight
@goto act2_end

@label sealed_entry
@wait 500
@effect flash [color=0.95,0.82,1,duration=360]
@camera shake 0.25 500
@vfx portal_ring [target=archivist]
@sfx audio/sfx/chime.ogg
@wait 550
*Celeste: [position=left,expression=stunned] "This handwriting... the slant on every capital letter is mine. It's dated a year from tonight."
@wait 350
@emotion Archivist solemn
Archivist: "Now you understand why the latch opened for you. You decide whether this night ends in light or silence."
@set vn_clue sealed
@goto act2_end

@label act2_end
@wait 600
@transition fade_out [duration=800]
@end
`,
      'cutscenes/act3_starlight_ending.pxc': `# Moonlit Conservatory — Act III: The Last Bell
# Transitions to Set III (starlight_balcony) with deliberate pacing, cut-ins, eclipse backdrop climax & 2 endings.
@char Celeste portrait=textures/portraits/celeste.png
@char Rowan portrait=textures/portraits/rowan.png
@char Archivist portrait=textures/portraits/archivist.png
@backdrop textures/backdrops/bg_eclipse_dawn.png [fadeIn=650]
@transition fade_in [duration=800]
@wait 450
@subtitle "ACT III · The Last Bell" [duration=2400]
@subtitle clear
@wait 550
@transition fade_out [duration=600]
@mode live
@zone starlight_balcony [effect=fade,duration=1000]
@sprite celeste teleport 5.4 8.2 1
@sprite rowan teleport 8.4 8.2 1
@sprite celeste animate idle
@sprite rowan animate idle
@wait 700
@parallel
@camera rail (6.8,8.6,1.0) (6.8,4.8,1.2) [duration=2400,distance=11.4,yaw=0,pitch=40]
@sprite celeste walk 5.8 5.2 [duration=1900,anim=walk]
@sprite rowan walk 7.8 5.2 [duration=1900,anim=walk]
@endparallel
@wait 600
*Archivist: [position=right,expression=solemn] "The eclipse reaches totality in seconds. Open the dome, and every forgotten memory pours into the sky above the city."
@wait 400
*Rowan: [position=left,expression=hopeful] "Or close the ledger, keep the glasshouse intact, and let the world wake up without knowing what it lost."
@wait 500
? Open the dome and share the starlight with the city -> ending_starlight
? Close the ledger and seal the eclipse forever -> ending_sealed

@label ending_starlight
@wait 500
@effect flash [color=0.92,0.86,1,duration=420]
@camera shake 0.3 600
@vfx vfx/starlight_petals.pxfx [target=celeste]
@vfx holy_beam [target=rowan]
@sfx audio/sfx/chime.ogg
@wait 650
*Celeste: [position=left,expression=radiant] "Open the dome. Some memories aren't meant to be locked under glass—they're meant to be lived forward."
@wait 600
@backdrop textures/backdrops/bg_eclipse_dawn.png [fadeIn=700]
@wait 500
@subtitle "ENDING I · Starlight Vow" [duration=3800]
@subtitle clear
@wait 500
@set vn_starlight true
@end

@label ending_sealed
@wait 500
@vfx vfx/eclipse_chime.pxfx [target=celeste]
@sfx audio/sfx/page.ogg
@wait 600
*Celeste: [position=left,expression=resolved] "Close the clasp. If the city forgets this pain, it can begin tomorrow light enough to hope again."
@wait 600
@backdrop textures/backdrops/bg_glasshouse_night.png [fadeIn=700]
@wait 500
@subtitle "ENDING II · Sealed Eclipse" [duration=3800]
@subtitle clear
@wait 500
@set vn_eclipse true
@end
`,
      'triggers/sprite/talk_rowan.pxs': `VN.trust = math.min(100, (VN.trust or 50) + 15)\npixos.set_flag('vn_trust', VN.trust)\npixos.play_cutscene('cutscenes/act2_confession.pxc')\n`,
      'triggers/sprite/talk_archivist.pxs': `VN.mystery = math.min(100, (VN.mystery or 20) + 25)\npixos.set_flag('vn_mystery', VN.mystery)\npixos.play_cutscene('cutscenes/act3_starlight_ending.pxc')\n`,
      'triggers/sprite/pet_cat.pxs': `VN.trust = math.min(100, (VN.trust or 50) + 5)\npixos.set_flag('vn_trust', VN.trust)\npixos.play_pixel_vfx('sparkle', { count = 16 })\npixos.show_dialogue('Conservatory Cat', 'Purrs softly beneath the falling starlight petals. (+5 Trust)')\n`,
    },
  },

  // =========================================================================
  // 2. MOVIE / ANIMATED CINEMA — Clockwork Elegy (Full Director Camera & 2 Sets)
  // =========================================================================
  {
    id: 'clockwork-elegy-cinema',
    title: 'Clockwork Elegy',
    kind: 'movie',
    genre: 'Animated Film',
    themePreset: 'obsidian-forge',
    startLabel: 'Roll Film',
    tags: ['Cinema', 'Movie', 'Machinima', 'Camera Rails', '2.5HD', 'VFX', 'Director Mode'],
    description:
      'Flagship two-set 2.5HD animated short film directed in SpritzCut 2.0 across a rain-slicked clocktower viaduct and the Brass Pendulum Sanctum. Features full real-time director camera controls (pan, 360° orbit, pitch, dolly zoom, 5 lens presets, DOF/bokeh, slow-mo, weather mood switching), rich textured diorama architecture, wet reflections, and custom clockwork_pulse.pxfx.',
    controls: {
      pan: 'WASD / Arrows (Pan Camera)',
      orbit: 'Q / E (Orbit Yaw) · R / F (Tilt Pitch)',
      zoom: 'Z / X (Dolly Zoom In / Out)',
      lens: 'C (5 Cinema Lens Presets) · H (Reset)',
      fx: 'V (DOF Bokeh) · T (Slow-Mo) · G (Lighting Mood)',
      acts: '1 / 2 / 3 (Jump Act) · B (Switch Set) · Space (Replay)',
    },
    tilesetSource: {
      demo: 'emberfall-haven',
      name: 'emberfall',
      grade: { hue: -8, sat: 0.9, val: 0.85, tint: [24, 30, 56], tintStrength: 0.22 },
    },
    skyboxSource: {
      demo: 'emberfall-haven',
      file: 'skybox_twilight.png',
      grade: { hue: -12, sat: 0.95, val: 0.84 },
    },
    models: [
      { fromDemo: 'emberfall-haven', file: 'diorama-lantern-tower.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-arch.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stone-bridge.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-streetlamp.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-parapet.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-cottage-slate.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-cottage-mid.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-fountain.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-stall.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-oak-tree.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-rock-crag.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-barrel.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-crate.obj' },
      { fromDemo: 'emberfall-haven', file: 'diorama-bench.obj' },
      { kit: 'Graveyard Kit', file: 'column-large.obj' },
      { kit: 'Graveyard Kit', file: 'altar-stone.obj' },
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
          fogDensity: 0.015,
          fogNear: 28,
          fogFar: 90,
          fogHeightFalloff: 0.2,
          rimLightColor: [1.0, 0.68, 0.32],
          rimLightStrength: 0.58,
          bounceStrength: 0.12,
          wetness: 0.76,
          windStrength: 0.28,
          windDirection: [1, 0.35],
          shadows: { enabled: true, softness: 0.6, bias: 0.004, resolution: 1024 },
        },
        postProcessing: {
          bloom: { enabled: true, threshold: 0.45, intensity: 0.82, radius: 3.1 },
          ssao: { enabled: true, intensity: 0.52, radius: 2.3, bias: 0.08, maxDistance: 4.8 },
          toneMap: { enabled: true, mode: 'aces', exposure: 1.06, contrast: 1.28, saturation: 1.22 },
          vignette: { enabled: true, intensity: 0.52, softness: 0.48 },
        },
        cells: grid(16, 12, (x, y) => {
          if (y <= 1 || y >= 10) return 'WATER';
          if (y === 2) return 'CASTLE_WALL';
          if (x === 8 && y === 5) return 'RUNE_PAD';
          if (y >= 5 && y <= 6) return 'COBBLESTONE_WET';
          return 'MARBLE_PLAZA';
        }),
        heights: grid(16, 12, (x, y) => (y <= 1 || y >= 10 ? 0 : y === 2 ? 2 : 1)),
        sprites: [
          { id: 'automaton', type: 'automaton', pos: [4.5, 5.5, 1], bindCamera: true, facing: 'E', scripts: { onInteract: 'sprite/automaton_cue' } },
          { id: 'watchmaker', type: 'watchmaker', pos: [11.5, 5.5, 1], facing: 'W', scripts: { onInteract: 'sprite/watchmaker_cue' } },
        ],
        portals: [
          { id: 'to_sanctum', pos: [8, 3.0, 1], targetMap: 'clockwork_sanctum', targetPortal: 'from_viaduct', transition: 'fade' },
        ],
        lights: [
          { id: 'amber_key', pos: [8, 5.5, 4.6], color: [1.0, 0.66, 0.28], range: 15, intensity: 1.75, flicker: { speed: 0.1, amount: 0.05 } },
          { id: 'cyan_rim', pos: [13.5, 2.5, 5.2], color: [0.38, 0.78, 1.0], range: 15, intensity: 1.05 },
          { id: 'lamp_w', pos: [4.5, 3.8, 3.2], color: [1.0, 0.72, 0.35], range: 10, intensity: 1.35, flicker: { speed: 0.12, amount: 0.06 } },
          { id: 'lamp_e', pos: [11.5, 3.8, 3.2], color: [1.0, 0.72, 0.35], range: 10, intensity: 1.35, flicker: { speed: 0.12, amount: 0.06 } },
          { id: 'lamp_sw', pos: [4.5, 7.6, 3.0], color: [1.0, 0.66, 0.26], range: 9, intensity: 1.15, flicker: { speed: 0.11, amount: 0.06 } },
          { id: 'lamp_se', pos: [11.5, 7.6, 3.0], color: [1.0, 0.66, 0.26], range: 9, intensity: 1.15, flicker: { speed: 0.11, amount: 0.06 } },
        ],
        emitters: [
          { id: 'viaduct_rain', pos: [8, 6, 5.5], preset: 'rain', rate: 36 },
          { id: 'lantern_embers_w', pos: [2.2, 2.6, 3.5], preset: 'embers', rate: 6 },
          { id: 'lantern_embers_e', pos: [13.8, 2.6, 3.5], preset: 'embers', rate: 6 },
          { id: 'canal_mist_n', pos: [8, 1.2, 0.4], preset: 'mist', rate: 12, size: 1.8 },
          { id: 'canal_mist_s', pos: [8, 10.6, 0.4], preset: 'mist', rate: 12, size: 1.8 },
        ],
        decals: [
          { id: 'viaduct_puddle_w', pos: [5.5, 5.7, 1.02], shape: 'puddle', size: [2.4, 1.5], color: [1.0, 0.68, 0.26], opacity: 0.34, wetness: 0.98 },
          { id: 'viaduct_puddle_c', pos: [8.0, 5.6, 1.02], shape: 'puddle', size: [2.6, 1.6], color: [0.42, 0.72, 1.0], opacity: 0.3, wetness: 0.98 },
          { id: 'viaduct_puddle_e', pos: [10.6, 5.8, 1.02], shape: 'puddle', size: [2.2, 1.4], color: [1.0, 0.68, 0.26], opacity: 0.34, wetness: 0.98 },
        ],
        objects: [
          { id: 'tower_nw', type: 'diorama-lantern-tower', pos: [2.2, 2.5, 2], scale: 1.28, emissiveStrength: 1.1 },
          { id: 'tower_ne', type: 'diorama-lantern-tower', pos: [13.8, 2.5, 2], scale: 1.28, emissiveStrength: 1.1 },
          { id: 'arch_mid', type: 'diorama-stone-arch', pos: [8, 3.2, 1], scale: 1.35 },
          { id: 'bridge_w', type: 'diorama-stone-bridge', pos: [1.4, 5.5, 1], scale: 1.1 },
          { id: 'lamp_1', type: 'diorama-streetlamp', pos: [4.5, 3.5, 1], scale: 1.2, emissiveStrength: 1.15 },
          { id: 'lamp_2', type: 'diorama-streetlamp', pos: [11.5, 3.5, 1], scale: 1.2, emissiveStrength: 1.15 },
          { id: 'lamp_3', type: 'diorama-streetlamp', pos: [4.5, 7.8, 1], scale: 1.2, emissiveStrength: 1.15 },
          { id: 'lamp_4', type: 'diorama-streetlamp', pos: [11.5, 7.8, 1], scale: 1.2, emissiveStrength: 1.15 },
          { id: 'parapet_1', type: 'diorama-parapet', pos: [6, 2.4, 2], scale: 1.05 },
          { id: 'parapet_2', type: 'diorama-parapet', pos: [10, 2.4, 2], scale: 1.05 },
          { id: 'cottage_bg_w', type: 'diorama-cottage-slate', pos: [4.2, 1.8, 2], scale: 1.05, emissiveStrength: 1.2 },
          { id: 'cottage_bg_e', type: 'diorama-cottage-mid', pos: [11.8, 1.8, 2], scale: 1.0, emissiveStrength: 1.2 },
          { id: 'stall_n', type: 'diorama-stall', pos: [6.0, 3.6, 1], scale: 0.95 },
          { id: 'bench_s', type: 'diorama-bench', pos: [8.0, 8.1, 1], scale: 1.05 },
          { id: 'col_w', type: 'column-large', pos: [5.4, 2.2, 2], scale: 1.1 },
          { id: 'col_e', type: 'column-large', pos: [10.6, 2.2, 2], scale: 1.1 },
          { id: 'crate_w', type: 'diorama-crate', pos: [3.6, 4.3, 1], scale: 0.85 },
          { id: 'barrel_w', type: 'diorama-barrel', pos: [3.0, 4.5, 1], scale: 0.8 },
          { id: 'crate_e', type: 'diorama-crate', pos: [12.4, 4.3, 1], scale: 0.85 },
          { id: 'crag_nw', type: 'diorama-rock-crag', pos: [0.8, 1.4, 0], scale: 1.3 },
          { id: 'crag_ne', type: 'diorama-rock-crag', pos: [15.2, 1.4, 0], scale: 1.3 },
          { id: 'oak_bg', type: 'diorama-oak-tree', pos: [14.8, 6.2, 1], scale: 1.05, swayWeight: 0.3 },
        ],
      },
      {
        id: 'clockwork_sanctum',
        name: 'Clockwork Elegy — Brass Pendulum Sanctum',
        width: 14,
        height: 12,
        audioSrc: 'audio/music/elegy_score.ogg',
        atmosphere: {
          sunDirection: [0.22, 0.42, 0.88],
          sunColor: [1.0, 0.72, 0.42],
          sunIntensity: 0.32,
          skyAmbient: [0.16, 0.14, 0.22],
          groundAmbient: [0.08, 0.06, 0.08],
          fogColor: [0.1, 0.08, 0.12],
          fogDensity: 0.012,
          fogNear: 24,
          fogFar: 84,
          fogHeightFalloff: 0.18,
          rimLightColor: [1.0, 0.76, 0.36],
          rimLightStrength: 0.65,
          bounceStrength: 0.16,
          wetness: 0.44,
          shadows: { enabled: true, softness: 0.55, bias: 0.004, resolution: 1024 },
        },
        postProcessing: {
          bloom: { enabled: true, threshold: 0.42, intensity: 0.9, radius: 3.3 },
          ssao: { enabled: true, intensity: 0.5, radius: 2.2, bias: 0.08, maxDistance: 4.8 },
          toneMap: { enabled: true, mode: 'aces', exposure: 1.12, contrast: 1.24, saturation: 1.26 },
          vignette: { enabled: true, intensity: 0.46, softness: 0.52 },
        },
        cells: grid(14, 12, (x, y) => {
          if (x === 0 || y === 0 || x === 13) return 'CASTLE_WALL';
          if (x >= 5 && x <= 8 && y >= 4 && y <= 7) return 'RUNE_PAD';
          return 'MARBLE_PLAZA';
        }),
        heights: grid(14, 12, (x, y) => (y <= 1 ? 2 : x >= 5 && x <= 8 && y >= 4 && y <= 7 ? 1 : 0)),
        sprites: [
          { id: 'automaton', type: 'automaton', pos: [6.8, 5.5, 1], bindCamera: true, facing: 'S', scripts: { onInteract: 'sprite/automaton_cue' } },
          { id: 'watchmaker', type: 'watchmaker', pos: [6.8, 7.6, 0], facing: 'N', scripts: { onInteract: 'sprite/watchmaker_cue' } },
        ],
        portals: [
          { id: 'from_viaduct', pos: [6.8, 10.2, 0], targetMap: 'clocktower_viaduct', targetPortal: 'to_sanctum', transition: 'fade' },
        ],
        lights: [
          { id: 'pendulum_gold', pos: [6.8, 5.5, 5.0], color: [1.0, 0.76, 0.32], range: 16, intensity: 2.1, flicker: { speed: 0.09, amount: 0.05 } },
          { id: 'sanctum_cyan', pos: [2.5, 3.0, 4.0], color: [0.42, 0.78, 1.0], range: 12, intensity: 1.0 },
          { id: 'sanctum_amber', pos: [11.0, 3.0, 4.0], color: [1.0, 0.62, 0.28], range: 12, intensity: 1.1 },
        ],
        emitters: [
          { id: 'sanctum_embers', pos: [6.8, 5.5, 2.2], preset: 'embers', rate: 14 },
          { id: 'sanctum_fireflies', pos: [6.8, 5.5, 1.8], preset: 'fireflies', rate: 10 },
        ],
        objects: [
          { id: 'sanctum_altar', type: 'altar-stone', pos: [6.8, 2.2, 1], scale: 1.35 },
          { id: 'sanctum_fountain', type: 'diorama-fountain', pos: [6.8, 5.5, 1], scale: 0.95 },
          { id: 'sanctum_arch', type: 'diorama-stone-arch', pos: [6.8, 3.6, 1], scale: 1.3 },
          { id: 'scol_1', type: 'column-large', pos: [3.2, 3.2, 0], scale: 1.25 },
          { id: 'scol_2', type: 'column-large', pos: [10.4, 3.2, 0], scale: 1.25 },
          { id: 'scol_3', type: 'column-large', pos: [2.2, 5.2, 0], scale: 1.15 },
          { id: 'scol_4', type: 'column-large', pos: [11.4, 5.2, 0], scale: 1.15 },
          { id: 'stower_nw', type: 'diorama-lantern-tower', pos: [1.8, 2.2, 1], scale: 1.1 },
          { id: 'stower_ne', type: 'diorama-lantern-tower', pos: [11.8, 2.2, 1], scale: 1.1 },
          { id: 'slamp_w', type: 'diorama-streetlamp', pos: [4.8, 7.6, 0], scale: 1.15, emissiveStrength: 1.2 },
          { id: 'slamp_e', type: 'diorama-streetlamp', pos: [8.8, 7.6, 0], scale: 1.15, emissiveStrength: 1.2 },
        ],
      },
    ],
    ambientNpcs: [
      { id: 'watchmaker', radius: 1.2, speed: 0.018, pauseMin: 1800, pauseMax: 3400, lookAtId: 'automaton', initialWait: 600 },
    ],
    modeName: 'cinema',
    modeSetup: `-- Clockwork Elegy — 90-Second FF VI Homage Opening Cinematic + Director Mode
Cinema = Cinema or {
  act = 0,
  lens = 0,
  mood = 0,
  setIdx = 0,
  dof = true,
  slowMo = false,
  pendingIntro = false,
  hudShown = false,
}

local LENS_NAMES = { 'Wide 35mm', 'Automaton OTS', 'Watchmaker CU', 'High Crane', 'Low Heroic' }
local MOOD_NAMES = { 'Rainy Noir', 'Golden Hour', 'Eclipse Dusk' }

function cinema_apply_lens(dur)
  local d = dur or 650
  if Cinema.lens == 0 then
    pixos.camera_set_angle(18, 22, 10.6, d); pixos.camera_focus(8.0, 5.5, 1.0)
  elseif Cinema.lens == 1 then
    pixos.camera_set_angle(-24, 30, 8.8, d); pixos.camera_focus(4.5, 5.5, 1.1)
  elseif Cinema.lens == 2 then
    pixos.camera_set_angle(24, 30, 8.8, d); pixos.camera_focus(11.5, 5.5, 1.1)
  elseif Cinema.lens == 3 then
    pixos.camera_set_angle(0, 48, 16.5, d); pixos.camera_focus(8.0, 5.5, 1.0)
  else
    pixos.camera_set_angle(12, 28, 9.4, d); pixos.camera_focus(8.0, 4.8, 1.4)
  end
end

function cinema_apply_mood()
  if Cinema.mood == 0 then
    pixos.set_atmosphere({ sunColor = { 0.92, 0.56, 0.34 }, sunIntensity = 0.22, fogColor = { 0.08, 0.09, 0.16 }, fogDensity = 0.015 })
    pixos.set_bloom({ intensity = 0.62, threshold = 0.62 })
  elseif Cinema.mood == 1 then
    pixos.set_atmosphere({ sunColor = { 1.0, 0.78, 0.42 }, sunIntensity = 0.58, fogColor = { 0.42, 0.28, 0.22 }, fogDensity = 0.008 })
    pixos.set_bloom({ intensity = 0.72, threshold = 0.56 })
  else
    pixos.set_atmosphere({ sunColor = { 0.68, 0.52, 1.0 }, sunIntensity = 0.26, fogColor = { 0.08, 0.06, 0.18 }, fogDensity = 0.018 })
    pixos.set_bloom({ intensity = 0.85, threshold = 0.48 })
  end
end

function cinema_apply_dof()
  if Cinema.dof then
    pixos.set_focal_shift({ focusY = 0.5, focusRange = 0.28, blurAmount = 1.6, bokehBoost = 1.1 })
  else
    pixos.set_focal_shift(false)
  end
end

function cinema_hide_hud()
  if pixos.ui and pixos.ui.remove then
    pcall(function() pixos.ui.remove('cinema_bar') end)
  elseif pixos.ui and pixos.ui.panel then
    pixos.ui.panel('cinema_bar', { title = '', lines = {} })
  end
  Cinema.hudShown = false
end

function cinema_hud()
  local lensLabel = LENS_NAMES[(Cinema.lens % 5) + 1]
  local moodLabel = MOOD_NAMES[(Cinema.mood % 3) + 1]
  local setLabel = Cinema.setIdx == 0 and 'Rain Viaduct' or 'Pendulum Sanctum'
  local actLabel = Cinema.act == 0 and 'OPENING' or ('ACT ' .. tostring(Cinema.act))
  pixos.ui.panel('cinema_bar', {
    title = 'CLOCKWORK ELEGY · ' .. actLabel .. ' · ' .. setLabel .. ' · ' .. lensLabel,
    lines = {
      '[WASD] Pan  [Q/E] Orbit  [R/F] Tilt  [Z/X] Zoom  [C] Lens  [H] Reset',
      '[0] 90s Film  [1/2/3] Act  [B] Set  [G] ' .. moodLabel .. '  [V] DOF:' .. (Cinema.dof and 'ON' or 'OFF') .. '  [T] ' .. (Cinema.slowMo and '0.35x' or '1.0x')
    }
  })
  Cinema.hudShown = true
end

pixos.register_mode('cinema', {
  picker = false,
  setup = function()
    cinema_apply_lens(0)
    cinema_apply_mood()
    cinema_apply_dof()
    pixos.play_bgm('audio/music/elegy_score.ogg', { volume = 0.72 })
    if not pixos.get_flag('cinema_intro_seen') then
      Cinema.pendingIntro = true
    else
      cinema_hud()
    end
    return {}
  end,
  teardown = function() end,
})
`,
    modeUpdate: `return function(time, params)
  if _pixos_locked() then return end

  -- Roll the 90-second opening cinematic once Start Menu is dismissed
  if Cinema.pendingIntro then
    Cinema.pendingIntro = false
    pixos.set_flag('cinema_intro_seen', true)
    Cinema.act = 0
    cinema_hide_hud()
    pixos.play_cutscene('cutscenes/opening_cinematic.pxc')
    return
  end

  -- Keep full viewport uncluttered while film reel is playing
  local playing = pixos.is_cutscene_playing and pixos.is_cutscene_playing()
  if playing then
    if Cinema.hudShown then cinema_hide_hud() end
    return
  end

  -- Show director bar once the prologue opens for interactive camera control
  if not Cinema.hudShown then
    cinema_hud()
  end

  -- Full real-time Director Camera Controls
  local panSpeed = 0.14
  if pixos.input_down('right') or pixos.input_down('d') then pixos.camera_pan(panSpeed, 0) end
  if pixos.input_down('left') or pixos.input_down('a') then pixos.camera_pan(-panSpeed, 0) end
  if pixos.input_down('down') or pixos.input_down('s') then pixos.camera_pan(0, panSpeed) end
  if pixos.input_down('up') or pixos.input_down('w') then pixos.camera_pan(0, -panSpeed) end
  if pixos.input_down('q') then pixos.camera_orbit(-1.8, 0) end
  if pixos.input_down('e') then pixos.camera_orbit(1.8, 0) end
  if pixos.input_down('r') then pixos.camera_orbit(0, 1.1) end
  if pixos.input_down('f') then pixos.camera_orbit(0, -1.1) end
  if pixos.input_down('z') then pixos.camera_zoom(-0.24) end
  if pixos.input_down('x') then pixos.camera_zoom(0.24) end

  if pixos.input_pressed('0') then
    Cinema.act = 0; cinema_hide_hud(); pixos.play_cutscene('cutscenes/opening_cinematic.pxc')
  elseif pixos.input_pressed('1') then
    Cinema.act = 1; cinema_hide_hud(); pixos.play_cutscene('cutscenes/act1_overture.pxc')
  elseif pixos.input_pressed('2') then
    Cinema.act = 2; cinema_hide_hud(); pixos.play_cutscene('cutscenes/act2_ascension.pxc')
  elseif pixos.input_pressed('3') then
    Cinema.act = 3; cinema_hide_hud(); pixos.play_cutscene('cutscenes/act3_finale.pxc')
  elseif pixos.input_pressed('b') then
    Cinema.setIdx = (Cinema.setIdx + 1) % 2
    local z = Cinema.setIdx == 0 and 'clocktower_viaduct' or 'clockwork_sanctum'
    pixos.transition_zone(z)
    pixos.play_sfx('audio/sfx/chime_bell.ogg')
    pixos.show_banner(Cinema.setIdx == 0 and 'SET I: RAIN VIADUCT' or 'SET II: PENDULUM SANCTUM', '#f59e0b', 1300)
    cinema_hud()
  elseif pixos.input_pressed('c') then
    Cinema.lens = (Cinema.lens + 1) % 5; cinema_apply_lens(650); cinema_hud()
  elseif pixos.input_pressed('h') then
    Cinema.lens = 0; pixos.camera_reset(450); cinema_apply_lens(450); cinema_hud()
  elseif pixos.input_pressed('v') then
    Cinema.dof = not Cinema.dof; cinema_apply_dof(); cinema_hud()
  elseif pixos.input_pressed('g') then
    Cinema.mood = (Cinema.mood + 1) % 3; cinema_apply_mood(); cinema_hud()
  elseif pixos.input_pressed('t') then
    Cinema.slowMo = not Cinema.slowMo
    pixos.set_time_scale(Cinema.slowMo and 0.35 or 1.0, 0)
    cinema_hud()
  elseif pixos.input_pressed('space') then
    local f = Cinema.act == 0 and 'cutscenes/opening_cinematic.pxc'
      or (Cinema.act == 1 and 'cutscenes/act1_overture.pxc'
      or (Cinema.act == 2 and 'cutscenes/act2_ascension.pxc' or 'cutscenes/act3_finale.pxc'))
    cinema_hide_hud(); pixos.play_cutscene(f)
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
      'vfx/dawn_flare.pxfx': `; PixoFX (.pxfx) — Dawn Horizon Flare
FX "dawn_flare"
CATEGORY magic
DURATION 1.30
SEED 908
PALETTE #ffffff #fef08a #fb923c #f43f5e

PHASE 0.00 1.00 front
  RING  x=0 y=-4 rx=8..54 ry=4..22 col=1 glow=2 thick=2 ease=out
  SPARK n=18 x=0 y=-8 r=10..34 arm=3..1 col=0..2 glow=1
`,
      'cutscenes/opening_cinematic.pxc': `# Clockwork Elegy — 90-Second Opening Cinematic (Homage to FF VI)
# Uses real PxcPlayer choreography: @camera rail (Catmull-Rom), @camera pan <yaw>, @camera zoom,
# @live3d orbit, @camera shake, @effect flash, @atmosphere, and @parallel @sprite walking/behaviors.
@mode live
@music play audio/music/elegy_score.ogg
@sprite automaton teleport 1.8 5.5 1
@sprite watchmaker teleport 2.4 6.4 1
@sprite automaton face E
@sprite watchmaker face E
@sprite automaton animate idle
@sprite watchmaker animate idle
@transition fade_in [duration=2400]

# 0:00 - 0:10 · Opening Horizon — Original Low Dramatic Angle with Immediate Walking
@parallel
@camera rail (1.2,5.5,1.2) (3.4,5.5,1.1) [duration=7600,distance=12.8,yaw=24,pitch=22]
@sprite automaton walk 3.6 5.5 [duration=7400,anim=walk]
@sprite watchmaker walk 4.2 6.3 [duration=7400,anim=walk]
@subtitle "Long ago, the great clocks of the Iron Valley fell silent..." [duration=4800]
@endparallel
@wait 1800

# 0:10 - 0:28 · THE MARCH — Automaton & Watchmaker continue side-by-side along the lantern viaduct
@parallel
@camera rail (3.4,5.5,1.0) (5.8,5.5,1.0) [duration=9000,distance=10.6,yaw=14,pitch=20]
@sprite automaton walk 5.4 5.5 [duration=8600,anim=walk]
@sprite watchmaker walk 5.9 6.3 [duration=8600,anim=walk]
@subtitle "CLOCKWORK ELEGY" [duration=4400]
@endparallel
@parallel
@camera rail (5.8,5.5,1.0) (8.2,5.5,1.0) [duration=9000,distance=9.8,yaw=-12,pitch=18]
@sprite automaton walk 7.4 5.5 [duration=8200,anim=walk]
@sprite watchmaker walk 8.6 6.2 [duration=8200,anim=walk]
@subtitle "A PixoSpritz 2.5HD Original — Directed in SpritzCut 2.0" [duration=4600]
@endparallel

# 0:28 - 0:46 · Pause Beneath the Stone Archway · Credits & Subtle Character Behaviors
@sprite automaton face E
@sprite watchmaker face W
@parallel
@camera pan -24 [duration=4400]
@subtitle "Featuring — The Gilded Automaton" [duration=4400]
@endparallel
@parallel
@sprite watchmaker walk 8.1 5.6 [duration=3400,lookAt=automaton]
@subtitle "And — Orin, Last Watchmaker of the Viaduct" [duration=4600]
@endparallel
@parallel
@camera pan 18 [duration=4400]
@subtitle "Music — Sad Descent (Elegy in D Minor)" [duration=4400]
@endparallel
@parallel
@camera rail (8.0,5.5,1.0) (8.0,4.8,1.2) [duration=4600,distance=10.4,yaw=8,pitch=24]
@subtitle "Art & 3D Sets — Kenney CC0 & PixoSpritz Diorama" [duration=4600]
@endparallel

# 0:46 - 1:04 · Tension Builds — Tower Spire Awakens + Brief Live3D Orbit Sweep
@sprite watchmaker face N
@sprite automaton face N
@sfx audio/sfx/chime_bell.ogg
@vfx vfx/clockwork_pulse.pxfx [target=automaton]
@parallel
@camera zoom 11.2 [yaw=10,pitch=16,duration=4600]
@subtitle "Every pendulum in the valley kept one final promise." [duration=4800]
@endparallel
@live3d on
@subtitle "Tonight, the mainspring answers a forgotten name." [duration=4800]
@vfx lightning [target=automaton]
@sfx audio/sfx/clock_pulse.ogg
@effect flash [color=0.85,0.92,1,duration=320]
@camera shake 0.35 650
@subtitle "Wait—do you hear it? The spire is waking!" [duration=4600]
@live3d off
@wait 2600

# 1:04 - 1:20 · Dramatic Climax — The Hour of Resonance & Walk Into the Archway
@atmosphere sunset [duration=1600]
@effect flash [color=1,0.92,0.72,duration=460]
@camera shake 0.45 900
@vfx vfx/dawn_flare.pxfx [target=automaton]
@vfx holy_beam [target=automaton]
@vfx vfx/clockwork_pulse.pxfx [target=watchmaker]
@sfx audio/sfx/chime_bell.ogg
@subtitle "THE HOUR OF RESONANCE" [duration=4400]
@parallel
@sprite automaton walk 8.0 3.7 [duration=5200,anim=walk]
@sprite watchmaker walk 8.7 4.2 [duration=5200,anim=walk]
@camera rail (8.0,5.2,1.1) (8.0,3.8,1.3) [duration=5400,distance=9.6,yaw=0,pitch=18]
@subtitle "Across the rain-slick stone, the lantern towers ignite one by one." [duration=5000]
@endparallel
@subtitle "Dawn breaks over the Clocktower Viaduct." [duration=4400]
@wait 2000

# 1:20 - 1:30 · Transition Into the Playable Prologue Scene
@transition fade_out [duration=1600]
@wait 1200
@zone clockwork_sanctum [effect=fade,duration=1600]
@sprite automaton teleport 6.8 6.8 1
@sprite watchmaker teleport 6.8 8.6 0
@parallel
@sprite automaton walk 6.8 5.2 [duration=2800,anim=walk]
@sprite watchmaker walk 6.8 7.2 [duration=2800,anim=walk]
@camera rail (6.8,7.2,0.8) (6.8,5.6,1.0) [duration=3200,distance=10.6,yaw=18,pitch=24]
@subtitle "PROLOGUE · The Brass Pendulum Sanctum" [duration=3600]
@endparallel
@subtitle "Director Mode Unlocked — WASD Pan · Q/E Orbit · Z/X Zoom · C Lens" [duration=2800]
@subtitle clear
@end
`,
      'cutscenes/act1_overture.pxc': `# Clockwork Elegy — Act I: The Final Winding
@mode live
@transition fade_in [duration=900]
@camera pan [x=4.5,y=5.5,duration=1300]
@subtitle "ACT I · The Final Winding" [duration=2000]
@subtitle clear
@camera pan [x=8,y=5.5,duration=1500]
@vfx vfx/clockwork_pulse.pxfx [target=automaton]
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
@subtitle "ACT II · The Brass Resonance" [duration=2000]
@subtitle clear
@vfx lightning [target=automaton]
@vfx vfx/clockwork_pulse.pxfx [target=watchmaker]
Watchmaker: "Hear that chime? Every pendulum in the valley is answering yours."
@end
`,
      'cutscenes/act3_finale.pxc': `# Clockwork Elegy — Act III: Dawn Over the Viaduct
@mode live
@camera pan [x=8,y=5.5,duration=1400]
@subtitle "ACT III · Dawn Over the Viaduct" [duration=2000]
@subtitle clear
@vfx vfx/dawn_flare.pxfx [target=automaton]
@vfx holy_beam [target=automaton]
@vfx sparkle [target=watchmaker]
Automaton: "The clocktower turns again. Goodbye, old friend."
@transition fade_out [duration=1000]
@end
`,
      'triggers/sprite/automaton_cue.pxs': `pixos.play_pixel_vfx('vfx/clockwork_pulse.pxfx', { targetId = 'automaton' })\npixos.play_sfx('audio/sfx/clock_pulse.ogg')\npixos.show_dialogue('Automaton', 'Use [WASD] to pan, [Q/E] to orbit, [R/F] to tilt, [Z/X] to zoom, [C] for lens presets, [G] for lighting moods, and [V] for DOF bokeh.')\n`,
      'triggers/sprite/watchmaker_cue.pxs': `pixos.play_sfx('audio/sfx/chime_bell.ogg')\npixos.show_dialogue('Watchmaker', 'Press [1/2/3] to roll any Act, or [B] to step through the archway into the Brass Pendulum Sanctum.')\n`,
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
          if (x === 0 || y === 0 || x === 13) return 'CASTLE_WALL';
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
    ambientNpcs: [
      { id: 'studio_cat', radius: 1.6, speed: 0.022, pauseMin: 1200, pauseMax: 2600, lookAtId: 'host_maya', moodVfx: 'sparkle', initialWait: 350 },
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
  if _pixos_locked() then return end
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
          if (x === 0 || y === 0 || x === 13) return 'CASTLE_WALL';
          if (x >= 4 && x <= 9 && y >= 4 && y <= 8) return 'SANCTUM_FLOOR';
          if (x === 7 && y === 2) return 'RUNE_PAD';
          return 'WOOD_BRIDGE';
        }),
        heights: grid(14, 12, (x, y) => (y === 0 || x === 0 || x === 13 ? 2 : y <= 2 ? 1 : 0)),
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
  if _pixos_locked() then return end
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
        heights: grid(13, 11, (x, y) => (x === 0 || y === 0 || x === 12 || y === 10 ? 0 : x === 1 || y === 1 || x === 11 ? 2 : 1)),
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
  if _pixos_locked() then return end
  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  if Puz.cool > 0 then Puz.cool = math.max(0, Puz.cool - dt); return end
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
    ambientNpcs: [
      { id: 'hearth_cat', radius: 1.7, speed: 0.022, pauseMin: 1000, pauseMax: 2400, lookAtId: 'resident', moodVfx: 'sparkle', initialWait: 300 },
      { id: 'neighbor_lin', radius: 1.8, speed: 0.02, pauseMin: 1400, pauseMax: 3000, lookAtId: 'resident', moodVfx: 'sparkle', initialWait: 700 },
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
  if _pixos_locked() then return end
  local pos = pixos.get_sprite_pos('resident')
  if not pos then return end
  local px, py = pos[1], pos[2]
  local dx, dy = 0, 0
  if pixos.input_down('right') or pixos.input_down('d') then dx = 0.085 end
  if pixos.input_down('left') or pixos.input_down('a') then dx = -0.085 end
  if pixos.input_down('down') or pixos.input_down('s') then dy = 0.085 end
  if pixos.input_down('up') or pixos.input_down('w') then dy = -0.085 end
  if dx ~= 0 or dy ~= 0 then pixos.move_sprite('resident', dx, dy) end

  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  Life.tickAccum = Life.tickAccum + dt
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
    ambientNpcs: [
      { id: 'town_mayor', radius: 1.8, speed: 0.022, pauseMin: 1300, pauseMax: 2800, lookAtId: 'harbor_vendor', initialWait: 400 },
      { id: 'harbor_vendor', radius: 1.4, speed: 0.02, pauseMin: 1500, pauseMax: 3000, lookAtId: 'town_mayor', moodVfx: 'sparkle', initialWait: 800 },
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
  if _pixos_locked() then return end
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

  local dt = (pixos.get_dt_ms and pixos.get_dt_ms()) or 16.67
  City.incomeAccum = City.incomeAccum + dt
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
