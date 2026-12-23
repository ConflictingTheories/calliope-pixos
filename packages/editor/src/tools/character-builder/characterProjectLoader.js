import { resolveCharacterSchema } from 'pixospritz-core/engine/core/character/index.js';
import { readZipEntryData } from '../../shell/zipEntryData.js';
import { buildAvatarDocumentFromSheet, exportAvatarArchive } from './exportAvatarBundle.js';
import { resolveBaseSpriteEntry } from './characterPreviewRenderer.js';
import {
  collectZipPaths,
  createDefaultCharacter,
  findEntryInZip,
  readZipJson,
} from './characterZipUtils.js';

/**
 * Loads project manifest, schema, catalogs, sprites, roster, map links, and initial
 * character data from the open package zip.
 */
export async function loadCharacterProjectData({
  zip,
  packageFiles,
  initialContent,
  filePath,
  documentPath,
}) {
  const loadedManifest = await readZipJson(zip, 'manifest.json');

  let loadedSchema = resolveCharacterSchema('classic-rpg');
  const schemaFromZip = await readZipJson(zip, 'data/character-schema.json');
  if (schemaFromZip) loadedSchema = resolveCharacterSchema(schemaFromZip);

  const itemsJson = await readZipJson(zip, 'data/items.json');
  const normalizedItems = Array.isArray(itemsJson) ? itemsJson : [];

  const statusesJson = await readZipJson(zip, 'data/statuses.json');
  const hasDbStatuses = Array.isArray(statusesJson);
  if (hasDbStatuses && statusesJson.length > 0) {
    loadedSchema = resolveCharacterSchema({ ...loadedSchema, statuses: statusesJson });
  }

  const skillsJson = await readZipJson(zip, 'data/skills.json');
  const normalizedSkills = Array.isArray(skillsJson) ? skillsJson : [];

  const classesJson = await readZipJson(zip, 'data/classes.json');
  const normalizedClasses = Array.isArray(classesJson) ? classesJson : [];

  const allPackagePaths =
    Array.isArray(packageFiles) && packageFiles.length > 0 ? packageFiles : collectZipPaths(zip);
  const spritePaths = allPackagePaths.filter(p => p.startsWith('sprites/') && p.endsWith('.json'));
  const defs = {};
  for (const sp of spritePaths) {
    const parsed = await readZipJson(zip, sp);
    if (parsed) defs[sp] = parsed;
  }

  const charList = allPackagePaths.filter(p => /^characters\/[^/]+\.json$/i.test(p)).sort();
  const roster = [];
  for (const cf of charList) {
    const cJson = await readZipJson(zip, cf);
    roster.push({
      path: cf,
      id: cJson?.id || cf.replace(/^characters\//, '').replace(/\.json$/i, ''),
      name: cJson?.name || cf.replace(/^characters\//, '').replace(/\.json$/i, ''),
      classId: cJson?.classId || '',
      level: cJson?.level ?? 1,
      role: cJson?.role || null,
      playability: cJson?.playability || null,
      tags: Array.isArray(cJson?.tags) ? cJson.tags : [],
      skillCount: Array.isArray(cJson?.skills) ? cJson.skills.length : 0,
    });
  }

  const effectivePath = filePath || documentPath || '';
  let parsedChar = null;
  if (initialContent && typeof initialContent === 'string' && initialContent.trim()) {
    try {
      parsedChar = JSON.parse(initialContent);
    } catch {
      parsedChar = null;
    }
  } else if (zip && effectivePath.endsWith('.json')) {
    parsedChar = await readZipJson(zip, effectivePath);
  }

  const targetId =
    parsedChar?.id ||
    effectivePath
      .split('/')
      .pop()
      ?.replace(/\.json$/i, '') ||
    '';
  const targetSprite = parsedChar?.sprite || '';
  const targetSpriteStem = targetSprite.replace(/^sprites\//, '').replace(/\.json$/i, '');
  const mapPaths = allPackagePaths.filter(p => /^maps\/[^/]+\/map\.json$/i.test(p));
  const foundMaps = [];
  let detectedMapSprite = '';
  for (const mp of mapPaths) {
    const mJson = await readZipJson(zip, mp);
    const spritesArr = Array.isArray(mJson?.sprites) ? mJson.sprites : [];
    const matchedSprite = spritesArr.find(s => {
      const st = String(s?.type || '');
      const sid = String(s?.id || '');
      const cid = String(s?.characterId || '');
      return (
        (targetId &&
          (cid === targetId ||
            sid === targetId ||
            st === targetId ||
            st.endsWith(`/${targetId}`))) ||
        (targetSpriteStem && (st === targetSpriteStem || st === targetSprite))
      );
    });
    if (matchedSprite) {
      foundMaps.push({ id: mp.split('/')[1] || mp, path: mp });
      if (!detectedMapSprite && matchedSprite.type) {
        const resolvedMapEntry = resolveBaseSpriteEntry(matchedSprite.type, defs);
        if (resolvedMapEntry) detectedMapSprite = resolvedMapEntry.path;
      }
    }
  }

  const packageImagePaths = allPackagePaths.filter(p => /\.(png|webp|jpg|jpeg)$/i.test(p)).sort();
  const packageAudioPaths = allPackagePaths.filter(p => /\.(wav|mp3|ogg|m4a)$/i.test(p)).sort();

  let viewMode = 'character';
  let finalSchema = loadedSchema;
  let initialCharData = null;

  if (effectivePath.endsWith('character-schema.json')) {
    viewMode = 'schema';
    if (parsedChar && typeof parsedChar === 'object') {
      finalSchema = resolveCharacterSchema(parsedChar);
    }
  } else if (parsedChar && typeof parsedChar === 'object') {
    initialCharData = {
      ...createDefaultCharacter(loadedSchema),
      ...parsedChar,
      appearance: {
        ...createDefaultCharacter(loadedSchema).appearance,
        ...(parsedChar.appearance || {}),
      },
    };
  } else {
    const firstBaseSprite =
      spritePaths.find(p => !p.includes('/overlays/')) || spritePaths[0] || '';
    const fresh = createDefaultCharacter(
      loadedSchema,
      'hero_custom',
      'New Character',
      'protagonist'
    );
    if (firstBaseSprite) fresh.sprite = firstBaseSprite;
    initialCharData = fresh;
  }

  return {
    loadedManifest,
    loadedSchema: finalSchema,
    hasDbStatuses,
    normalizedItems,
    normalizedSkills,
    normalizedClasses,
    packageImagePaths,
    packageAudioPaths,
    roster,
    foundMaps,
    detectedMapSprite,
    defs,
    viewMode,
    initialCharData,
  };
}

/**
 * Packages the active character and its sprite/layer assets into a `.pxa` archive.
 */
export async function exportCharacterPxaArchive({
  zip,
  customizationMode,
  resolvedVisual,
  baseSpriteDef,
  charData,
  skillsCatalog,
  previewCanvas,
}) {
  const assetMap = new Map();
  const readBytes = async relPath => {
    if (!zip || !relPath) return null;
    const clean = String(relPath).replace(/^\/+/, '');
    const candidates = [
      clean,
      clean.startsWith('textures/') ? clean.replace(/^textures\//, '') : `textures/${clean}`,
    ];
    for (const cand of candidates) {
      const entry = findEntryInZip(zip, cand);
      if (!entry) continue;
      if (typeof entry.async === 'function') return entry.async('uint8array');
      const data = await readZipEntryData(entry, false);
      if (data instanceof Uint8Array) return data;
      if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
    }
    return null;
  };

  const exportLayers = [];
  const activeLayers = customizationMode === 'fixed' ? [] : resolvedVisual.layers || [];
  const hasBody = activeLayers.some(l => l.slot === 'body');
  if (!hasBody && baseSpriteDef?.src) {
    const bytes = await readBytes(baseSpriteDef.src);
    if (bytes) {
      const rel = 'layers/body.png';
      assetMap.set(rel, bytes);
      exportLayers.push({
        slot: 'body',
        src: rel,
        tint: charData.appearance?.skinTint || '#ffffff',
        visible: true,
      });
    }
  }
  for (const layer of activeLayers) {
    if (!layer?.src || layer.visible === false) continue;
    const bytes = await readBytes(layer.src);
    if (!bytes) continue;
    const rel = `layers/${layer.slot}.png`;
    assetMap.set(rel, bytes);
    exportLayers.push({
      slot: layer.slot,
      src: rel,
      tint: layer.tint || '#ffffff',
      visible: true,
    });
  }
  if (exportLayers.length === 0 && previewCanvas) {
    const blob = await new Promise(res => previewCanvas.toBlob(res, 'image/png'));
    if (blob) {
      assetMap.set('layers/body.png', new Uint8Array(await blob.arrayBuffer()));
      exportLayers.push({ slot: 'body', src: 'layers/body.png', visible: true });
    }
  }

  const rigProfile = baseSpriteDef?.rigProfile || {
    id: 'hd2d_96x128_8dir',
    cellSize: baseSpriteDef?.tileSize || [96, 128],
  };
  const avatarDoc = buildAvatarDocumentFromSheet(
    {
      ...charData,
      rigProfile,
      appearance: {
        ...(charData.appearance || {}),
        layers: exportLayers,
      },
    },
    {
      skills: (charData.skills || []).map(id => {
        const sk = skillsCatalog.find(s => s.id === id);
        return { id, name: sk?.name || id, shareable: true };
      }),
    }
  );

  const pxaBytes = await exportAvatarArchive(avatarDoc, assetMap);
  return {
    pxaBytes,
    fileName: `${avatarDoc.id}.pxa`,
  };
}
