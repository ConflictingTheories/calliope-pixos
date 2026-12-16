#!/usr/bin/env node
/**
 * Formalizes all 9 engine demos under `packages/demos/` to enforce the
 * PixoSpritz 2.5D HD Visual Style & Universal Asset Spec Contract without
 * overwriting existing high-resolution hand-authored/painterly art.
 *
 * Usage: node scripts/formalize-demos.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PIXOSPRITZ_BRAND_STYLE,
  createAssetSpec,
  validateAssetSpecCollection,
} from '../packages/specs/src/asset-spec.js';
import {
  PIXOSPRITZ_INK,
  PixelSheet,
  buildStandardGeometry,
  createTileAtlas,
  drawAnimatedWaterOrEnergy,
  drawAshlarStone,
  drawBridge,
  drawGeoPanelTile,
  drawMeadowGrass,
  drawRunePad,
  drawSciFiPlate,
  drawWallFace,
  makeHueShiftedRamp,
  renderNineSliceBorder48,
  renderPortrait96,
  renderPropSpriteSheet,
} from './lib/pixospritz-art-kit.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEMOS_DIR = path.join(REPO_ROOT, 'packages', 'demos');

const DEMO_STYLE_CONFIG = {
  'aether-chronicles': {
    genreTag: 'sci_fi',
    paletteGroup: 'scifi_spaceport_01',
    panelTheme: 'aether-glass',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.58,
      ambientOcclusion: 0.28,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.72, intensity: 0.4, radius: 2.2 },
      vignette: { enabled: true, intensity: 0.24, softness: 0.55, radius: 0.84 },
      colorGrade: { enabled: true, tint: [0.96, 1.0, 1.05], exposure: 1.04, contrast: 1.05, saturation: 1.08 },
    },
  },
  'astral-sanctum': {
    genreTag: 'fantasy',
    paletteGroup: 'fantasy_celestial_01',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.62,
      ambientOcclusion: 0.3,
      softness: 1.1,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.68, intensity: 0.46, radius: 2.5 },
      vignette: { enabled: true, intensity: 0.28, softness: 0.5, radius: 0.82 },
      colorGrade: { enabled: true, tint: [0.98, 0.96, 1.06], exposure: 1.05, contrast: 1.07, saturation: 1.1 },
    },
  },
  'balamb-garden': {
    genreTag: 'sci_fi',
    paletteGroup: 'urban_daylight_neutral',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.54,
      ambientOcclusion: 0.26,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.8, intensity: 0.26, radius: 2.0 },
      vignette: { enabled: true, intensity: 0.2, softness: 0.6, radius: 0.86 },
      colorGrade: { enabled: true, tint: [1.02, 1.02, 1.0], exposure: 1.03, contrast: 1.04, saturation: 1.06 },
    },
  },
  'emberfall-haven': {
    genreTag: 'fantasy',
    paletteGroup: 'fantasy_citadel_01',
    panelTheme: 'emberfall-parchment',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.6,
      ambientOcclusion: 0.3,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.74, intensity: 0.36, radius: 2.2 },
      vignette: { enabled: true, intensity: 0.24, softness: 0.55, radius: 0.84 },
      colorGrade: { enabled: true, tint: [1.05, 1.0, 0.94], exposure: 1.04, contrast: 1.06, saturation: 1.08 },
    },
  },
  'example-spritz': {
    genreTag: 'fantasy',
    paletteGroup: 'fantasy_verdant_01',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.55,
      ambientOcclusion: 0.26,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.78, intensity: 0.28, radius: 2.0 },
      vignette: { enabled: true, intensity: 0.22, softness: 0.58, radius: 0.85 },
      colorGrade: { enabled: true, tint: [1.02, 1.01, 0.98], exposure: 1.03, contrast: 1.04, saturation: 1.06 },
    },
  },
  'lantern-plaza-mp': {
    genreTag: 'shared',
    paletteGroup: 'shared_interactive_01',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.58,
      ambientOcclusion: 0.28,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.74, intensity: 0.38, radius: 2.2 },
      vignette: { enabled: true, intensity: 0.22, softness: 0.55, radius: 0.84 },
      colorGrade: { enabled: true, tint: [1.03, 1.0, 0.97], exposure: 1.04, contrast: 1.05, saturation: 1.07 },
    },
  },
  'skyward-citadel': {
    genreTag: 'fantasy',
    paletteGroup: 'fantasy_citadel_01',
    panelTheme: 'skyward-cobalt',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.56,
      ambientOcclusion: 0.26,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.76, intensity: 0.32, radius: 2.2 },
      vignette: { enabled: true, intensity: 0.2, softness: 0.58, radius: 0.85 },
      colorGrade: { enabled: true, tint: [0.98, 1.0, 1.04], exposure: 1.05, contrast: 1.05, saturation: 1.07 },
    },
  },
  'verdant-sanctum': {
    genreTag: 'fantasy',
    paletteGroup: 'fantasy_verdant_01',
    panelTheme: 'verdant-sanctum',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.56,
      ambientOcclusion: 0.28,
      softness: 1.0,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.76, intensity: 0.34, radius: 2.2 },
      vignette: { enabled: true, intensity: 0.22, softness: 0.58, radius: 0.85 },
      colorGrade: { enabled: true, tint: [1.0, 1.03, 0.98], exposure: 1.04, contrast: 1.05, saturation: 1.08 },
    },
  },
  'yuletide-nocturne': {
    genreTag: 'fantasy',
    paletteGroup: 'fantasy_celestial_01',
    panelTheme: 'yuletide-holly',
    shadows: {
      enabled: true,
      spriteShadowMode: 'directional',
      strength: 0.62,
      ambientOcclusion: 0.3,
      softness: 1.1,
      resolution: 1024,
      castFromTerrain: true,
      castFromObjects: true,
      castFromSprites: true,
    },
    postProcessing: {
      bloom: { enabled: true, threshold: 0.7, intensity: 0.42, radius: 2.4 },
      vignette: { enabled: true, intensity: 0.26, softness: 0.52, radius: 0.82 },
      colorGrade: { enabled: true, tint: [0.97, 0.99, 1.06], exposure: 1.03, contrast: 1.06, saturation: 1.08 },
    },
  },
};

function inferFootstepSurface(tileName) {
  const k = String(tileName || '').toUpperCase();
  if (/WET_ASPHALT|PUDDLE/.test(k)) return 'wet_asphalt';
  if (/ASPHALT|ROAD|CROSSWALK/.test(k)) return 'asphalt';
  if (/CONCRETE|SIDEWALK|CURB/.test(k)) return 'concrete';
  if (/GRATE/.test(k)) return 'metal_grate';
  if (/SNOW|FROST|ICE/.test(k)) return 'snow';
  if (/WATER|RIVER|MOAT|POOL/.test(k)) return 'water';
  if (/WOOD|PLANK|BRIDGE|DECK|DOCK/.test(k)) return 'wood';
  if (/GRASS|MEADOW|LAWN|FLOWER|LEAF|MOSS|GARDEN|TURF/.test(k)) return 'grass';
  if (/DIRT|PATH|SAND|SOIL|EARTH/.test(k)) return 'dirt';
  if (/CARPET|RUG|VELVET/.test(k)) return 'carpet';
  if (/CRYSTAL|RUNE|ASTRAL|PORTAL|SANCTUM/.test(k)) return 'crystal';
  if (/METAL|STEEL|IRON|PIPE|PLATE|CONDUIT|GEAR|TERMINAL|PRECURSOR/.test(k)) return 'metal';
  return 'stone';
}

function render4FrameProp128x48(kind, accentHex, baseHex) {
  const sheet = new PixelSheet(128, 48);
  const baseR = makeHueShiftedRamp(baseHex);
  const accR = makeHueShiftedRamp(accentHex);
  for (let f = 0; f < 4; f += 1) {
    const ctx = sheet.region(f * 32, 0, 32, 48);
    ctx.ellipse(16, 44, 9, 2.5, [14, 10, 22, 130]);
    if (kind === 'fountain') {
      ctx.bevelRect(4, 28, 24, 14, baseR);
      ctx.rect(6, 30, 20, 5, accR.base);
      const sprayH = 12 + (f % 2) * 3;
      ctx.rect(13, 28 - sprayH, 6, sprayH, accR.light);
      ctx.rect(14, 28 - sprayH, 3, sprayH, accR.hi);
      ctx.circle(16 + (f % 2 === 0 ? -3 : 3), 26 - sprayH, 2, '#ffffff');
    } else if (kind === 'portal') {
      ctx.bevelRect(5, 8, 5, 34, baseR);
      ctx.bevelRect(22, 8, 5, 34, baseR);
      ctx.bevelRect(4, 4, 24, 6, baseR);
      ctx.ellipse(16, 25, 7, 13, accR.base);
      ctx.ellipse(16, 25, 4 + (f % 2), 9, accR.hi);
      ctx.px(16, 20 + f * 2, '#ffffff');
    } else {
      // Torch / beacon
      ctx.bevelRect(13, 22, 6, 20, baseR);
      ctx.bevelRect(10, 19, 12, 4, baseR);
      const sway = f === 1 ? -1 : f === 3 ? 1 : 0;
      ctx.circle(16 + sway, 13, 6, accR.base);
      ctx.circle(16, 14, 3.5, accR.hi);
      ctx.px(16 - sway, 7, '#ffffff');
    }
    ctx.applyOutline(PIXOSPRITZ_INK, { minY: 2, maxY: 42 });
  }
  return sheet.toPngBuffer(1);
}

function upgradeAetherChronicles(demoDir) {
  const pal = {
    shadow: '#141b29',
    dark: '#222d40',
    base: '#4b5b73',
    light: '#7487a1',
    hi: '#a8bbd4',
    accent: '#4ecdc4',
    accentHi: '#a6fff8',
    altAccent: '#6d4aff',
  };
  const meadowPal = {
    shadow: '#1b301c',
    dark: '#2c542b',
    base: '#458038',
    light: '#6dad47',
    hi: '#a6db69',
    accent: '#4ecdc4',
    accentHi: '#a6fff4',
    altAccent: '#8c6239',
  };
  const lavaPal = {
    ...pal,
    base: '#7f1d1d',
    dark: '#450a0a',
    accent: '#f97316',
    accentHi: '#fde047',
  };

  // 16x8 atlas (512x256 logical -> 1024x512 2x crisp, tileSize: 64)
  const atlas = createTileAtlas(16, 8, 32, pal.shadow);
  drawMeadowGrass(atlas.tileContext(0, 0), meadowPal, 101); // GRASS
  drawMeadowGrass(atlas.tileContext(1, 0), meadowPal, 102, { flowers: true }); // FLOWER
  drawAshlarStone(atlas.tileContext(2, 0), pal, 103); // COBBLE
  drawSciFiPlate(atlas.tileContext(3, 0), pal, 104, { conduit: true }); // PRECURSOR
  drawAshlarStone(atlas.tileContext(4, 0), meadowPal, 105, { mossy: true }); // MOSS_WALL
  drawWallFace(atlas.tileContext(5, 0), meadowPal, 106, 'cliff'); // CLIFF
  drawBridge(atlas.tileContext(6, 0), { ...pal, base: '#8c6239', light: '#b88a58', hi: '#e6c293' }, true); // BRIDGE
  drawAnimatedWaterOrEnergy(atlas.tileContext(7, 0), pal, 0, 'water'); // WATER
  drawSciFiPlate(atlas.tileContext(8, 0), pal, 108, { glow: true }); // ECO_BLUE
  drawSciFiPlate(atlas.tileContext(9, 0), { ...pal, accent: '#fbbf24', accentHi: '#fff0a6' }, 109, { glow: true }); // ECO_GOLD
  drawGeoPanelTile(atlas.tileContext(10, 0), pal, '#ef4444'); // GEO_RED
  drawGeoPanelTile(atlas.tileContext(11, 0), pal, '#3b82f6'); // GEO_BLUE
  drawAshlarStone(atlas.tileContext(12, 0), pal, 112, { checker: true }); // MARBLE
  drawAnimatedWaterOrEnergy(atlas.tileContext(13, 0), lavaPal, 0, 'energy'); // LAVA
  drawRunePad(atlas.tileContext(14, 0), pal); // RUNE_PAD
  drawGeoPanelTile(atlas.tileContext(15, 0), pal, '#fbbf24'); // GOLD_TRIM

  for (let f = 0; f < 4; f += 1) {
    drawAnimatedWaterOrEnergy(atlas.tileContext(f, 1), pal, f, 'water');
    drawAnimatedWaterOrEnergy(atlas.tileContext(4 + f, 1), lavaPal, f, 'energy');
  }

  fs.writeFileSync(path.join(demoDir, 'textures', 'precursor_tiles.png'), atlas.toPngBuffer2x());

  const tsPath = path.join(demoDir, 'tilesets', 'precursor', 'tileset.json');
  const tsJson = JSON.parse(fs.readFileSync(tsPath, 'utf8'));
  tsJson.sheetSize = [1024, 512];
  tsJson.tileSize = 64;
  tsJson.sideTextures = {
    GRASS: 'CLIFF',
    FLOWER: 'CLIFF',
    COBBLE: 'MOSS_WALL',
    PRECURSOR: 'MOSS_WALL',
    MARBLE: 'MOSS_WALL',
    RUNE_PAD: 'MOSS_WALL',
  };
  tsJson.emissive = {
    ECO_BLUE: 0.55,
    ECO_GOLD: 0.55,
    GEO_RED: 0.35,
    GEO_BLUE: 0.35,
    RUNE_PAD: 0.65,
    LAVA: 0.6,
  };
  tsJson.tileLights = {
    RUNE_PAD: { color: [0.31, 0.8, 0.77], radius: 3.8, intensity: 0.68 },
    ECO_GOLD: { color: [0.98, 0.75, 0.14], radius: 3.2, intensity: 0.55 },
  };
  fs.writeFileSync(tsPath, JSON.stringify(tsJson, null, 2) + '\n', 'utf8');

  // Upgrade portraits to crisp 96x96
  const portraits = {
    kael: { skin: '#f2c19d', hair: '#3b82f6', tunic: '#1e3a8a', trim: '#4ecdc4', accent: '#4ecdc4' },
    lyra: { skin: '#f5ccb0', hair: '#ff6b9d', tunic: '#6d4aff', trim: '#fbbf24', accent: '#ff6b9d' },
    pip: { skin: '#efc3a4', hair: '#fbbf24', tunic: '#10b981', trim: '#a6fff8', accent: '#4ecdc4' },
    sentinel: { skin: '#94a3b8', hair: '#4ecdc4', tunic: '#334155', trim: '#fbbf24', accent: '#4ecdc4' },
  };
  for (const [id, pCfg] of Object.entries(portraits)) {
    fs.writeFileSync(path.join(demoDir, 'textures', 'portraits', `${id}.png`), renderPortrait96(pCfg));
  }

  // Upgrade low-fi prop sheets matching exact declared JSON dimensions
  fs.writeFileSync(
    path.join(demoDir, 'textures', 'sprites', 'chest.png'),
    renderPropSpriteSheet({ kind: 'chest', accentHex: '#fbbf24', baseHex: '#6e5038', cellLogical: [32, 32], scale: 1 })
  );
  fs.writeFileSync(
    path.join(demoDir, 'textures', 'sprites', 'fountain.png'),
    render4FrameProp128x48('fountain', '#4ecdc4', '#5b6c87')
  );
  fs.writeFileSync(
    path.join(demoDir, 'textures', 'sprites', 'portal.png'),
    render4FrameProp128x48('portal', '#6d4aff', '#4b5b73')
  );
  fs.writeFileSync(
    path.join(demoDir, 'textures', 'sprites', 'torch.png'),
    render4FrameProp128x48('torch', '#f97316', '#4b5b73')
  );
}

function formalizeDemo(demoId) {
  const demoDir = path.join(DEMOS_DIR, demoId);
  const cfg = DEMO_STYLE_CONFIG[demoId];
  const manifestPath = path.join(demoDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  // 1. Replace 148-byte panel_border.png stubs
  if (cfg.panelTheme) {
    const borderPath = path.join(demoDir, 'textures', 'ui', 'panel_border.png');
    fs.mkdirSync(path.dirname(borderPath), { recursive: true });
    fs.writeFileSync(borderPath, renderNineSliceBorder48(cfg.panelTheme));
  }

  // 2. Upgrade genuinely low-fi demo assets (aether-chronicles)
  if (demoId === 'aether-chronicles') {
    upgradeAetherChronicles(demoDir);
  }

  // 3. Formalize shadows & postProcessing on manifest.json
  manifest.format = 'spritz';
  manifest.formatVersion = '1.2.0';
  if (!manifest.shadows) {
    manifest.shadows = cfg.shadows;
  }
  if (!manifest.postProcessing) {
    manifest.postProcessing = cfg.postProcessing;
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 4. Formalize tileset metadata (footstepSurface, flags, lights) + geometry
  const assetSpecs = [];
  const tilesetsDir = path.join(demoDir, 'tilesets');
  if (fs.existsSync(tilesetsDir)) {
    for (const tsName of fs.readdirSync(tilesetsDir).sort()) {
      const tsPath = path.join(tilesetsDir, tsName, 'tileset.json');
      if (!fs.existsSync(tsPath)) continue;
      const tsJson = JSON.parse(fs.readFileSync(tsPath, 'utf8'));
      const texNames = Object.keys(tsJson.textures || {});
      tsJson.tileMetadata = tsJson.tileMetadata || {};
      for (const texName of texNames) {
        const prev = tsJson.tileMetadata[texName] || {};
        const prevFlags = prev.flags || {};
        const isWater = /WATER|LAVA|RIVER|MOAT/.test(texName);
        const isWall = /WALL|CLIFF|PILLAR|WINDOW/.test(texName);
        const isStair = /STAIR/.test(texName);
        tsJson.tileMetadata[texName] = {
          ...prev,
          flags: {
            ...(isWater ? { water: true, solid: true } : isWall ? { solid: true } : isStair ? { stairs: true } : { solid: false }),
            ...prevFlags,
          },
          footstepSurface: prev.footstepSurface || inferFootstepSurface(texName),
        };
      }
      if (demoId === 'example-spritz' && !tsJson.emissive) {
        tsJson.emissive = { FLOOR_C: 0.25 };
      }
      if (demoId === 'lantern-plaza-mp' && tsName === 'plaza') {
        const geomPath = path.join(tilesetsDir, tsName, 'geometry.json');
        const prevGeom = fs.existsSync(geomPath) ? JSON.parse(fs.readFileSync(geomPath, 'utf8')) : {};
        fs.writeFileSync(
          geomPath,
          JSON.stringify({ ...buildStandardGeometry(), ...prevGeom }, null, 2) + '\n',
          'utf8'
        );
      }
      fs.writeFileSync(tsPath, JSON.stringify(tsJson, null, 2) + '\n', 'utf8');

      const [sw, sh] = tsJson.sheetSize || [512, 512];
      assetSpecs.push(
        createAssetSpec({
          asset_id: `tile_${demoId.replace(/-/g, '_')}_${tsName}_01`,
          asset_type: 'tile_set',
          genre_tag: cfg.genreTag,
          layer_role: 'playable_plane',
          status: 'engine_integrated',
          canonical_tile_px: Number(tsJson.tileSize) >= 64 ? 32 : Number(tsJson.tileSize) || 32,
          dimensions_world_units: '1.0 x 1.0 x 1.0',
          dimensions_px: `${sw}x${sh}`,
          pivot_anchor: 'top_left',
          collision_shape: 'polygon_walkable',
          palette_group: cfg.paletteGroup,
          tiling_mode: 'atlas_cell_padded_2px',
          readability_tier: 'mid_ground_soft',
          frame_grid_px: `${tsJson.tileSize || 64}x${tsJson.tileSize || 64} per cell`,
          audio_hooks: ['footstep_surface_query'],
          vram_target_kb: Math.round((sw * sh * 4) / 1024),
          source_files: [`tilesets/${tsName}/tileset.json`, `textures/${tsJson.src}`],
        })
      );
    }
  }

  // 5. Formalize sprites (hotspotOffset, anchor, boundingBox, collisionType)
  const spritesDir = path.join(demoDir, 'sprites');
  if (fs.existsSync(spritesDir)) {
    const spriteFiles = fs.readdirSync(spritesDir).filter(f => f.endsWith('.json')).sort();
    for (const sf of spriteFiles) {
      const spPath = path.join(spritesDir, sf);
      const spJson = JSON.parse(fs.readFileSync(spPath, 'utf8'));
      const spId = sf.replace(/\.json$/, '');
      const isProp =
        ['object', 'prop', 'effect', 'portal'].includes(spJson.type) ||
        /chest|lantern|portal|sundial|brazier|crystal|cage|clue|gift|fountain|torch|kiosk|mirror|sleigh/.test(spId);

      if (!Array.isArray(spJson.hotspotOffset)) {
        spJson.hotspotOffset = [0.5, 0.5, 0];
      }
      if (!Array.isArray(spJson.anchor)) {
        spJson.anchor = [0.5, 0.92];
      }
      if (!Array.isArray(spJson.worldSize)) {
        spJson.worldSize = isProp ? [0.9, 1.1] : [1.2, 1.6];
      }
      if (!spJson.boundingBox) {
        spJson.boundingBox = isProp
          ? { width: 0.6, height: 0.6, depth: 1.0, offset: [0, 0, 0] }
          : { width: 0.48, height: 0.48, depth: 1.5, offset: [0, 0, 0] };
      }
      if (!spJson.collisionType) {
        spJson.collisionType = isProp ? 'box' : 'circle';
      }
      if (!spJson.paletteGroup) {
        spJson.paletteGroup = cfg.paletteGroup;
      }
      if (!spJson.readabilityTier) {
        spJson.readabilityTier = isProp ? 'interactive_clear' : 'hero_high_contrast';
      }
      fs.writeFileSync(spPath, JSON.stringify(spJson, null, 2) + '\n', 'utf8');

      const [tw, th] = spJson.tileSize || [96, 128];
      assetSpecs.push(
        createAssetSpec({
          asset_id: `${isProp ? 'prop' : 'char'}_${demoId.replace(/-/g, '_')}_${spId}_01`,
          asset_type: isProp ? 'sprite_prop' : 'sprite_char',
          genre_tag: cfg.genreTag,
          layer_role: isProp ? 'interactive_entity' : 'playable_plane',
          status: 'engine_integrated',
          dimensions_world_units: isProp ? '0.9 x 0.9 x 1.1' : '0.8 x 0.8 x 1.75',
          dimensions_px: `${tw}x${th}`,
          pivot_anchor: PIXOSPRITZ_BRAND_STYLE.defaultPivotAnchor,
          socket_anchors: isProp ? ['ground_shadow', 'interact_glow'] : ['hand_r', 'hat_crown', 'ground_shadow'],
          collision_shape: isProp ? 'box_3d' : 'capsule_2d',
          palette_group: cfg.paletteGroup,
          readability_tier: isProp ? 'interactive_clear' : 'hero_high_contrast',
          anim_fps: 8,
          frame_grid_px: `${tw}x${th} per cell`,
          vfx_hooks: isProp ? [] : ['spawn_dust_on_step'],
          audio_hooks: isProp ? ['interact_chime'] : ['footstep_surface_query'],
          vram_target_kb: Math.round(((spJson.sheetSize?.[0] || tw) * (spJson.sheetSize?.[1] || th) * 4) / 1024),
          source_files: [`sprites/${sf}`],
        })
      );
    }
  }

  // Fallback spec if demo had no sprite JSONs (e.g. example-spritz)
  if (assetSpecs.length === 0) {
    assetSpecs.push(
      createAssetSpec({
        asset_id: `demo_${demoId.replace(/-/g, '_')}_core_01`,
        asset_type: 'tile_set',
        genre_tag: cfg.genreTag,
        layer_role: 'playable_plane',
        status: 'engine_integrated',
        palette_group: cfg.paletteGroup,
      })
    );
  }

  const check = validateAssetSpecCollection(assetSpecs);
  if (!check.valid) {
    throw new Error(`Demo "${demoId}" asset-specs invalid: ${JSON.stringify(check.issues)}`);
  }

  const dataDir = path.join(demoDir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'asset-specs.json'), JSON.stringify(assetSpecs, null, 2) + '\n', 'utf8');
  return { demoId, specCount: assetSpecs.length };
}

const demoIds = Object.keys(DEMO_STYLE_CONFIG).sort();
for (const demoId of demoIds) {
  const res = formalizeDemo(demoId);
  console.info(`[formalize:demos] ${res.demoId}: ${res.specCount} validated asset specs`);
}
