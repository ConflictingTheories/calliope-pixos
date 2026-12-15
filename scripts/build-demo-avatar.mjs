#!/usr/bin/env node
/**
 * Generates a spec-valid, deterministic demo `.pxa` Universal Avatar archive
 * (`packages/demos/avatars/lyra-dawnstrider.pxa`) with real pixel-art PNG assets,
 * canonical overlay layers, accumulated wardrobe/items/skills, and isolated
 * per-world save states for testing the `.pxa` Viewer & BYOC Simulator.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  validateAvatarBundle,
  checkByocCompatibility,
  projectAvatarForWorld,
  isSafeAvatarAssetPath,
} from '../packages/specs/src/byoc.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'packages', 'demos', 'avatars');
const OUT_FILE = path.join(OUT_DIR, 'lyra-dawnstrider.pxa');
const DETERMINISTIC_DATE = new Date('2020-01-01T00:00:00.000Z');

// --- Minimal deterministic RGBA PNG encoder (no native deps) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, typeBytes, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return new Uint8Array(
    Buffer.concat([
      signature,
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', compressed),
      pngChunk('IEND', Buffer.alloc(0)),
    ])
  );
}

function createCanvas(w, h) {
  const rgba = Buffer.alloc(w * h * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
    const idx = (iy * w + ix) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };
  const fillRect = (x, y, rw, rh, color) => {
    const [r, g, b, a = 255] = color;
    for (let yy = y; yy < y + rh; yy++) {
      for (let xx = x; xx < x + rw; xx++) {
        setPx(xx, yy, r, g, b, a);
      }
    }
  };
  const fillCircle = (cx, cy, rad, color) => {
    const [r, g, b, a = 255] = color;
    const r2 = rad * rad;
    for (let yy = Math.floor(cy - rad); yy <= Math.ceil(cy + rad); yy++) {
      for (let xx = Math.floor(cx - rad); xx <= Math.ceil(cx + rad); xx++) {
        const dx = xx - cx;
        const dy = yy - cy;
        if (dx * dx + dy * dy <= r2) setPx(xx, yy, r, g, b, a);
      }
    }
  };
  return {
    rgba,
    setPx,
    fillRect,
    fillCircle,
    toPng: () => encodePng(w, h, rgba),
  };
}

// --- Pixel-art asset builders ---
function buildPortrait() {
  const c = createCanvas(96, 96);
  // Warm evening backdrop with subtle border
  c.fillRect(0, 0, 96, 96, [24, 28, 46, 255]);
  c.fillRect(3, 3, 90, 90, [36, 44, 72, 255]);
  c.fillRect(6, 6, 84, 84, [48, 58, 92, 255]);
  // Cloak & shoulders
  c.fillRect(18, 66, 60, 26, [156, 44, 38, 255]);
  c.fillRect(26, 64, 44, 28, [34, 52, 92, 255]);
  // Golden clasp
  c.fillRect(44, 70, 8, 8, [238, 192, 72, 255]);
  // Back hair
  c.fillCircle(48, 40, 24, [138, 42, 30, 255]);
  c.fillRect(24, 40, 48, 26, [138, 42, 30, 255]);
  // Neck & head
  c.fillRect(42, 56, 12, 12, [224, 174, 138, 255]);
  c.fillCircle(48, 42, 18, [241, 194, 155, 255]);
  // Eyes (emerald)
  c.fillRect(38, 40, 6, 6, [255, 255, 255, 255]);
  c.fillRect(52, 40, 6, 6, [255, 255, 255, 255]);
  c.fillRect(40, 41, 4, 5, [46, 184, 114, 255]);
  c.fillRect(54, 41, 4, 5, [46, 184, 114, 255]);
  c.fillRect(41, 42, 2, 2, [22, 44, 34, 255]);
  c.fillRect(55, 42, 2, 2, [22, 44, 34, 255]);
  // Smile
  c.fillRect(44, 51, 8, 2, [176, 108, 92, 255]);
  // Front bangs
  c.fillRect(28, 22, 40, 14, [166, 58, 43, 255]);
  c.fillRect(26, 28, 8, 20, [166, 58, 43, 255]);
  c.fillRect(62, 28, 8, 20, [166, 58, 43, 255]);
  // Gold hair highlight
  c.fillRect(34, 24, 24, 3, [212, 102, 72, 255]);
  return c.toPng();
}

function buildBodyLayer() {
  const c = createCanvas(96, 128);
  // Head
  c.fillCircle(48, 30, 14, [241, 194, 155, 255]);
  // Neck & torso
  c.fillRect(44, 42, 8, 8, [226, 178, 140, 255]);
  c.fillRect(34, 50, 28, 36, [241, 194, 155, 255]);
  // Arms
  c.fillRect(24, 52, 10, 30, [232, 184, 145, 255]);
  c.fillRect(62, 52, 10, 30, [232, 184, 145, 255]);
  // Legs & boots
  c.fillRect(36, 86, 10, 26, [72, 64, 82, 255]);
  c.fillRect(50, 86, 10, 26, [72, 64, 82, 255]);
  c.fillRect(34, 108, 12, 12, [68, 46, 36, 255]);
  c.fillRect(50, 108, 12, 12, [68, 46, 36, 255]);
  return c.toPng();
}

function buildEyesLayer() {
  const c = createCanvas(96, 128);
  c.fillRect(40, 28, 5, 5, [255, 255, 255, 255]);
  c.fillRect(51, 28, 5, 5, [255, 255, 255, 255]);
  c.fillRect(41, 29, 3, 4, [46, 184, 114, 255]);
  c.fillRect(52, 29, 3, 4, [46, 184, 114, 255]);
  return c.toPng();
}

function buildOutfitLayer() {
  const c = createCanvas(96, 128);
  // Navy & gold spellblade tunic
  c.fillRect(32, 48, 32, 40, [34, 56, 104, 255]);
  c.fillRect(24, 50, 10, 22, [44, 70, 126, 255]);
  c.fillRect(62, 50, 10, 22, [44, 70, 126, 255]);
  // Gold trim & belt
  c.fillRect(32, 74, 32, 5, [232, 184, 64, 255]);
  c.fillRect(45, 48, 6, 40, [232, 184, 64, 255]);
  return c.toPng();
}

function buildHairLayer() {
  const c = createCanvas(96, 128);
  c.fillCircle(48, 24, 16, [166, 58, 43, 255]);
  c.fillRect(32, 18, 32, 10, [166, 58, 43, 255]);
  c.fillRect(31, 24, 6, 20, [148, 48, 36, 255]);
  c.fillRect(59, 24, 6, 20, [148, 48, 36, 255]);
  c.fillRect(38, 16, 20, 3, [212, 102, 72, 255]);
  return c.toPng();
}

function buildCloakLayer(primary, trim) {
  const c = createCanvas(96, 128);
  c.fillRect(22, 48, 52, 62, primary);
  c.fillRect(22, 104, 52, 6, trim);
  c.fillRect(44, 48, 8, 8, trim);
  return c.toPng();
}

function buildGogglesLayer() {
  const c = createCanvas(96, 128);
  c.fillRect(32, 18, 32, 6, [146, 98, 48, 255]);
  c.fillCircle(40, 21, 6, [218, 174, 76, 255]);
  c.fillCircle(56, 21, 6, [218, 174, 76, 255]);
  c.fillCircle(40, 21, 4, [118, 212, 242, 255]);
  c.fillCircle(56, 21, 4, [118, 212, 242, 255]);
  return c.toPng();
}

function buildCrownLayer() {
  const c = createCanvas(96, 128);
  c.fillRect(34, 12, 28, 6, [242, 202, 82, 255]);
  c.fillRect(36, 6, 4, 6, [242, 202, 82, 255]);
  c.fillRect(46, 4, 4, 8, [242, 202, 82, 255]);
  c.fillRect(56, 6, 4, 6, [242, 202, 82, 255]);
  c.fillRect(46, 12, 4, 4, [96, 210, 255, 255]);
  return c.toPng();
}

function buildSwordAsset() {
  const c = createCanvas(64, 64);
  for (let i = 0; i < 36; i++) {
    c.fillRect(48 - i, 10 + i, 5, 5, [245, 214, 108, 255]);
    c.fillRect(49 - i, 10 + i, 2, 2, [255, 246, 200, 255]);
  }
  c.fillRect(10, 42, 16, 4, [186, 122, 44, 255]);
  c.fillRect(8, 46, 6, 10, [112, 62, 38, 255]);
  return c.toPng();
}

function buildGrappleAsset() {
  const c = createCanvas(64, 64);
  c.fillRect(28, 18, 8, 30, [196, 152, 68, 255]);
  c.fillRect(16, 14, 32, 6, [224, 182, 92, 255]);
  c.fillRect(14, 14, 6, 12, [224, 182, 92, 255]);
  c.fillRect(44, 14, 6, 12, [224, 182, 92, 255]);
  c.fillCircle(32, 50, 6, [132, 96, 48, 255]);
  return c.toPng();
}

async function main() {
  const avatarDoc = {
    specVersion: '1.0.0',
    id: 'lyra-dawnstrider',
    name: 'Lyra Dawnstrider',
    persona: 'Wandering Spellblade',
    pronouns: 'she/her',
    bio: 'A realm-hopping spellblade collecting relics, cloaks, and forgotten arts across PixoSpritz worlds.',
    creator: {
      id: 'pixospritz-demo',
      handle: 'PixoSpritz Team',
      license: 'CC-BY-NC-SA-4.0',
    },
    rigProfile: {
      id: 'hd2d_96x128_8dir',
      cellSize: [96, 128],
    },
    portrait: 'assets/portrait.png',
    progression: {
      level: 12,
      exp: 6840,
      titles: ['Emberfall Pathfinder', 'Skyward Glider', 'Keeper of the Grove'],
      worldsVisited: [
        'uni-emberfall/emberfall-haven',
        'sky-realms/skyward-citadel',
        'pixospritz-festival/verdant-sanctum',
      ],
    },
    appearance: {
      bodyType: 'standard',
      skinTint: '#f1c29b',
      hairTint: '#a63a2b',
      eyeTint: '#2eb872',
      layers: [
        { slot: 'back', src: 'assets/layers/back.png', visible: true, opacity: 1 },
        { slot: 'body', src: 'assets/layers/body.png', visible: true, opacity: 1 },
        { slot: 'eyes', src: 'assets/layers/eyes.png', visible: true, opacity: 1 },
        { slot: 'outfit', src: 'assets/layers/outfit.png', visible: true, opacity: 1 },
        { slot: 'hair', src: 'assets/layers/hair.png', tint: '#a63a2b', visible: true, opacity: 1 },
      ],
    },
    wardrobe: [
      {
        id: 'ember-cloak',
        name: 'Ember-Woven Cloak',
        slot: 'back',
        src: 'assets/wardrobe/ember-cloak.png',
        originUniverse: 'chronicles',
        originWorld: 'emberfall-haven',
        shareable: true,
        earnedAt: '2026-11-18T14:22:00.000Z',
        tags: ['fantasy', 'cosmetic'],
      },
      {
        id: 'skyward-goggles',
        name: 'Aviator Brass Goggles',
        slot: 'hat',
        src: 'assets/wardrobe/skyward-goggles.png',
        originUniverse: 'sky-realms',
        originWorld: 'skyward-citadel',
        shareable: true,
        earnedAt: '2026-11-24T19:05:00.000Z',
        tags: ['steampunk', 'cosmetic'],
      },
      {
        id: 'sanctum-robe',
        name: 'Verdant Grove Vestments',
        slot: 'outfit',
        src: 'assets/wardrobe/sanctum-robe.png',
        originUniverse: 'wilds',
        originWorld: 'verdant-sanctum',
        shareable: true,
        earnedAt: '2026-12-01T09:40:00.000Z',
        tags: ['nature', 'fantasy'],
      },
      {
        id: 'aether-crown',
        name: 'Citadel Ceremonial Circlet',
        slot: 'hat',
        src: 'assets/wardrobe/aether-crown.png',
        originUniverse: 'chronicles',
        originWorld: 'aether-chronicles',
        shareable: false,
        earnedAt: '2026-12-05T21:15:00.000Z',
        tags: ['story-bound', 'fantasy'],
      },
    ],
    items: [
      {
        id: 'sunforged-blade',
        name: 'Sunforged Blade',
        category: 'weapon',
        quantity: 1,
        originUniverse: 'chronicles',
        originWorld: 'emberfall-haven',
        shareable: true,
        earnedAt: '2026-11-19T16:10:00.000Z',
        stats: { atk: 18, int: 6 },
        visualLayer: { slot: 'weapon', src: 'assets/items/sunforged-blade.png' },
        tags: ['fantasy', 'weapon'],
      },
      {
        id: 'aether-grapple',
        name: 'Aether Grapple Hook',
        category: 'tool',
        quantity: 1,
        originUniverse: 'sky-realms',
        originWorld: 'skyward-citadel',
        shareable: true,
        earnedAt: '2026-11-25T11:30:00.000Z',
        stats: { spd: 4 },
        visualLayer: { slot: 'offhand', src: 'assets/items/aether-grapple.png' },
        tags: ['steampunk', 'mobility'],
      },
      {
        id: 'verdant-tonic',
        name: 'Verdant Dew Tonic',
        category: 'consumable',
        quantity: 3,
        originUniverse: 'wilds',
        originWorld: 'verdant-sanctum',
        shareable: true,
        earnedAt: '2026-12-02T08:12:00.000Z',
        stats: { hp: 50 },
        tags: ['nature', 'healing'],
      },
      {
        id: 'citadel-sigil-key',
        name: 'Citadel Vault Sigil Key',
        category: 'key',
        quantity: 1,
        originUniverse: 'chronicles',
        originWorld: 'emberfall-haven',
        shareable: false,
        earnedAt: '2026-11-20T18:00:00.000Z',
        tags: ['quest-key'],
      },
      {
        id: 'rubber-chicken-wand',
        name: 'Squeaky Wand of Chaos',
        category: 'weapon',
        quantity: 1,
        originUniverse: 'arcade',
        originWorld: 'goblin-carnival',
        shareable: true,
        earnedAt: '2026-12-06T22:00:00.000Z',
        stats: { atk: 1, lck: 99 },
        tags: ['joke', 'silly'],
      },
    ],
    skills: [
      {
        id: 'ember-slash',
        name: 'Ember Slash',
        level: 3,
        cost: 8,
        originUniverse: 'chronicles',
        originWorld: 'emberfall-haven',
        shareable: true,
        earnedAt: '2026-11-19T16:15:00.000Z',
        tags: ['fantasy', 'fire'],
      },
      {
        id: 'wind-step',
        name: 'Skyward Wind Step',
        level: 2,
        cost: 6,
        originUniverse: 'sky-realms',
        originWorld: 'skyward-citadel',
        shareable: true,
        earnedAt: '2026-11-25T14:00:00.000Z',
        tags: ['mobility', 'air'],
      },
      {
        id: 'grove-mend',
        name: 'Grove Mend',
        level: 2,
        cost: 10,
        originUniverse: 'wilds',
        originWorld: 'verdant-sanctum',
        shareable: true,
        earnedAt: '2026-12-02T10:05:00.000Z',
        tags: ['nature', 'healing'],
      },
      {
        id: 'chaos-confetti',
        name: 'Confetti Nova',
        level: 1,
        cost: 2,
        originUniverse: 'arcade',
        originWorld: 'goblin-carnival',
        shareable: true,
        earnedAt: '2026-12-06T22:05:00.000Z',
        tags: ['joke', 'party'],
      },
    ],
    traits: {
      alignment: 'chaotic-good',
      homeland: 'Emberfall Haven',
      favoriteTea: 'Spiced Ginger',
      battlesWon: 47,
    },
    saves: {
      'uni-emberfall/emberfall-haven': {
        updatedAt: '2026-11-20T18:30:00.000Z',
        level: 12,
        exp: 6840,
        stats: { hp: 220, sp: 68, atk: 36, def: 28, int: 24, spd: 19 },
        equipment: { weapon: 'sunforged-blade', back: 'ember-cloak' },
        inventory: ['sunforged-blade', 'citadel-sigil-key', 'verdant-tonic'],
        skills: ['ember-slash'],
        flags: { ember_beacon_lit: true, met_blacksmith: true, defeated_ash_warden: true },
        checkpoint: { map: 'lantern_square', x: 8, y: 6 },
      },
      'sky-realms/skyward-citadel': {
        updatedAt: '2026-11-26T15:10:00.000Z',
        level: 8,
        exp: 3120,
        stats: { hp: 165, sp: 44, atk: 24, def: 20, spd: 26 },
        equipment: { hat: 'skyward-goggles', offhand: 'aether-grapple' },
        inventory: ['aether-grapple'],
        skills: ['wind-step'],
        flags: { wind_spire_unlocked: true, feathers_collected: 18 },
        checkpoint: { map: 'sunlit_keep', x: 14, y: 4 },
      },
      'pixospritz-festival/verdant-sanctum': {
        updatedAt: '2026-12-03T11:45:00.000Z',
        level: 6,
        exp: 1850,
        stats: { hp: 140, sp: 52, atk: 18, def: 19, int: 28 },
        equipment: { outfit: 'sanctum-robe' },
        inventory: ['verdant-tonic'],
        skills: ['grove-mend'],
        flags: { ancient_oak_awakened: true },
        checkpoint: { map: 'sunlit_terrace', x: 5, y: 9 },
      },
    },
  };

  const assets = {
    'assets/portrait.png': buildPortrait(),
    'assets/layers/body.png': buildBodyLayer(),
    'assets/layers/eyes.png': buildEyesLayer(),
    'assets/layers/outfit.png': buildOutfitLayer(),
    'assets/layers/hair.png': buildHairLayer(),
    'assets/layers/back.png': buildCloakLayer([168, 46, 40, 255], [238, 192, 72, 255]),
    'assets/wardrobe/ember-cloak.png': buildCloakLayer([168, 46, 40, 255], [238, 192, 72, 255]),
    'assets/wardrobe/skyward-goggles.png': buildGogglesLayer(),
    'assets/wardrobe/sanctum-robe.png': buildCloakLayer([42, 118, 72, 255], [164, 224, 132, 255]),
    'assets/wardrobe/aether-crown.png': buildCrownLayer(),
    'assets/items/sunforged-blade.png': buildSwordAsset(),
    'assets/items/aether-grapple.png': buildGrappleAsset(),
  };

  const archiveFiles = ['avatar.json', ...Object.keys(assets)];
  for (const relPath of archiveFiles) {
    if (!isSafeAvatarAssetPath(relPath)) {
      throw new Error(`Unsafe archive path: ${relPath}`);
    }
  }

  const validation = validateAvatarBundle(avatarDoc, { archiveFiles });
  if (!validation.valid || validation.issues.length > 0) {
    console.error('Avatar validation failed:', validation.issues);
    process.exit(1);
  }

  const zip = new JSZip();
  zip.file('avatar.json', JSON.stringify(avatarDoc, null, 2) + '\n', {
    date: DETERMINISTIC_DATE,
  });
  for (const [relPath, bytes] of Object.entries(assets).sort(([a], [b]) => a.localeCompare(b))) {
    zip.file(relPath, bytes, { date: DETERMINISTIC_DATE });
  }
  for (const entry of Object.values(zip.files)) {
    entry.date = DETERMINISTIC_DATE;
  }

  const outBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, outBytes);

  // Sanity-check projection across all 3 presets
  const baseProj = projectAvatarForWorld(
    avatarDoc,
    { id: 'new-game', byoc: { enabled: true, policy: 'base-only' } },
    { universeId: 'other', worldId: 'new-game' }
  );
  const uniProj = projectAvatarForWorld(
    avatarDoc,
    {
      id: 'emberfall-sequel',
      universe: { id: 'chronicles' },
      byoc: { enabled: true, policy: 'universe' },
    },
    { universeId: 'chronicles', worldId: 'emberfall-sequel' }
  );
  const freeProj = projectAvatarForWorld(
    avatarDoc,
    { id: 'chaos-arena', byoc: { enabled: true, policy: 'unrestricted', blockedTags: ['joke'] } },
    { universeId: 'other', worldId: 'chaos-arena' }
  );
  const compat = checkByocCompatibility(avatarDoc, {
    byoc: { enabled: true, policy: 'universe', allowedRigProfiles: ['hd2d_96x128_8dir'] },
  });

  console.log(`Built ${path.relative(ROOT, OUT_FILE)} (${outBytes.length} bytes, ${archiveFiles.length} files)`);
  console.log(`Validation: valid=${validation.valid}, issues=${validation.issues.length}`);
  console.log(`Rig compatibility: ${compat.compatible} (${compat.mode})`);
  console.log(
    `Simulations: base-only(lv=${baseProj.level}, items=${baseProj.inventory.length}/${baseProj.deniedItems.length} denied), ` +
      `universe(lv=${uniProj.level}, items=${uniProj.inventory.length}, skills=${uniProj.skills.length}), ` +
      `unrestricted-no-joke(lv=${freeProj.level}, items=${freeProj.inventory.length}, denied=${freeProj.deniedItems.length})`
  );
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
