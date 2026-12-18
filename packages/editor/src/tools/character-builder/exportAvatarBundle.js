/**
 * Deterministic `.pxa` Memory Card & Universal Avatar Exporter for PixoSpritz Studio.
 *
 * Converts an editor CharacterSheet + local overlay asset blobs into a
 * spec-compliant, deterministic `.pxa` v2 Memory Card archive (`card.json` +
 * `avatars/<id>/avatar.json` + `avatars/<id>/assets/...`).
 */
import JSZip from 'jszip';
import {
  createMemoryCardDoc,
  validateAvatarBundle,
  isSafeAvatarAssetPath,
} from 'pixospritz-specs/byoc';

const DETERMINISTIC_DATE = new Date('2020-01-01T00:00:00.000Z');

/**
 * Builds avatar document from sheet.
 * @param {*} sheet - Sheet.
 * @param {{ id?: string, persona?: any, wardrobe?: any, items?: any, [key: string]: any }} [options] - Options.
 * @returns {Record<string, any>}
 */
export function buildAvatarDocumentFromSheet(sheet, options = {}) {
  const id = String(sheet?.id || options.id || 'hero')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-');
  const rigProfile = sheet?.rigProfile || {
    id: 'hd2d_96x128_8dir',
    cellSize: [96, 128],
  };

  const layers = (sheet?.appearance?.layers || [])
    .filter(l => l && l.slot && l.src)
    .map(l => ({
      slot: l.slot,
      src: l.src,
      ...(l.tint ? { tint: l.tint } : {}),
      ...(l.visible === false ? { visible: false } : {}),
      ...(typeof l.opacity === 'number' ? { opacity: l.opacity } : {}),
    }));

  return {
    specVersion: '1.0.0',
    id,
    name: sheet?.name || 'Adventurer',
    ...(options.persona ? { persona: options.persona } : {}),
    ...(sheet?.description ? { bio: sheet.description } : {}),
    rigProfile,
    ...(sheet?.portraitSrc ? { portrait: sheet.portraitSrc } : {}),
    progression: {
      level: Number(sheet?.level) || 1,
      exp: Number(sheet?.exp) || 0,
      titles: sheet?.title ? [sheet.title] : [],
      worldsVisited: [],
    },
    appearance: {
      ...(sheet?.appearance?.bodyType ? { bodyType: sheet.appearance.bodyType } : {}),
      ...(sheet?.appearance?.skinTint ? { skinTint: sheet.appearance.skinTint } : {}),
      ...(sheet?.appearance?.hairTint ? { hairTint: sheet.appearance.hairTint } : {}),
      ...(sheet?.appearance?.eyeTint ? { eyeTint: sheet.appearance.eyeTint } : {}),
      layers,
    },
    wardrobe: Array.isArray(options.wardrobe) ? options.wardrobe : [],
    items: Array.isArray(options.items) ? options.items : [],
    skills: Array.isArray(options.skills) ? options.skills : [],
    traits: { ...(options.traits || {}) },
    saves: {},
  };
}

/**
 * Packs an avatar document and its local asset bytes into a deterministic `.pxa` v2
 * Memory Card Uint8Array (`card.json` + `avatars/<id>/avatar.json` + assets).
 * @param {object} avatarDoc
 * @param {Record<string, Uint8Array>|Map<string, Uint8Array>} assetMap
 * @param {{ cardId?: string, cardName?: string }} [cardOpts]
 * @returns {Promise<Uint8Array>}
 */
export async function exportAvatarArchive(avatarDoc, assetMap = {}, cardOpts = {}) {
  const entries =
    assetMap instanceof Map ? Array.from(assetMap.entries()) : Object.entries(assetMap);
  const archiveFiles = ['avatar.json'];
  for (const [relPath] of entries) {
    if (!isSafeAvatarAssetPath(relPath)) {
      throw new Error(`Unsafe avatar asset path: "${relPath}"`);
    }
    archiveFiles.push(relPath);
  }

  const validation = validateAvatarBundle(avatarDoc, { archiveFiles });
  if (!validation.valid) {
    const first = validation.issues.find(i => i.severity === 'error');
    throw new Error(first?.message || 'Cannot export invalid .pxa avatar');
  }

  const avatarId = String(avatarDoc.id || 'avatar');
  const cardDoc = createMemoryCardDoc({
    cardId: cardOpts.cardId || `${avatarId}-card`,
    name: cardOpts.cardName || `${avatarDoc.name || avatarId} Memory Card`,
    activeAvatarId: avatarId,
    avatars: [
      {
        id: avatarId,
        name: avatarDoc.name || avatarId,
        persona: avatarDoc.persona || null,
        rigProfileId: avatarDoc.rigProfile?.id || null,
        level: Number(avatarDoc.progression?.level) || 1,
        updatedAt: DETERMINISTIC_DATE.toISOString(),
      },
    ],
    createdAt: DETERMINISTIC_DATE.toISOString(),
    updatedAt: DETERMINISTIC_DATE.toISOString(),
  });

  const zip = new JSZip();
  zip.file('card.json', JSON.stringify(cardDoc, null, 2) + '\n', {
    date: DETERMINISTIC_DATE,
  });

  const prefix = `avatars/${avatarId}/`;
  zip.file(`${prefix}avatar.json`, JSON.stringify(avatarDoc, null, 2) + '\n', {
    date: DETERMINISTIC_DATE,
  });
  entries.sort(([a], [b]) => a.localeCompare(b));
  for (const [relPath, bytes] of entries) {
    zip.file(
      `${prefix}${relPath}`,
      bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0),
      { date: DETERMINISTIC_DATE }
    );
  }
  for (const entry of Object.values(zip.files)) {
    entry.date = DETERMINISTIC_DATE;
  }

  return zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
