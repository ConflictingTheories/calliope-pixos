/**
 * Pure transactional planners for Studio world-building intent verbs:
 * - New Room (map.json + cells.json + manifest.maps + optional two-way portal)
 * - New Portal (one-way, two-way, or federated pxz:// link)
 * - New Quest (idempotent .pxs quest script + data/quests.json + manifest.scripts)
 */

import { slugify } from '../shared/utils/slugify.js';
import {
  appendPlacedSpriteToMap,
  applyManifestPatch,
  escapePxsString,
  slugifyNpcId,
} from './newNpcIntent.js';

export const ROOM_MODE_OPTIONS = [
  { value: 'explore', label: 'Explore (top-down / isometric)' },
  { value: 'platformer', label: 'Platformer (side-scroll / jump)' },
  { value: 'battle', label: 'Battle Arena' },
];

/**
 * Converts text into a URL-safe slug intent ID.
 * @param {string} raw - Raw.
 * @param {string} [fallback] - Fallback.
 * @returns {string}
 */
export function slugifyIntentId(raw, fallback = 'item') {
  return slugify(raw, { separator: '-', fallback });
}

/**
 * Generate a bordered room grid matching PixoSpritz's cells.json convention.
 * @param {number} width - Width.
 * @param {number} height - Height.
 * @returns {Array<any>}
 */
export function buildRoomCells(width, height, tileKeys = null) {
  const w = Math.max(4, Math.min(64, Math.round(Number(width) || 12)));
  const h = Math.max(4, Math.min(64, Math.round(Number(height) || 12)));
  const k = tileKeys && typeof tileKeys === 'object' ? tileKeys : {};
  const floorKey = k.floor || 'FLOOR';
  const nlw = k.nlw || 'NLW_CORNER';
  const nrw = k.nrw || 'NRW_CORNER';
  const slw = k.slw || 'SLW_CORNER';
  const srw = k.srw || 'SRW_CORNER';
  const nWall = k.nWall || k.wall || 'N_WALL';
  const sWall = k.sWall || k.wall || 'S_WALL';
  const lWall = k.lWall || k.wall || 'L_WALL';
  const rWall = k.rWall || k.wall || 'R_WALL';
  const rows = [];
  for (let y = 0; y < h; y += 1) {
    const row = [];
    for (let x = 0; x < w; x += 1) {
      if (y === 0 && x === 0) row.push(nlw);
      else if (y === 0 && x === w - 1) row.push(nrw);
      else if (y === h - 1 && x === 0) row.push(slw);
      else if (y === h - 1 && x === w - 1) row.push(srw);
      else if (y === 0) row.push(nWall);
      else if (y === h - 1) row.push(sWall);
      else if (x === 0) row.push(lWall);
      else if (x === w - 1) row.push(rWall);
      else row.push(floorKey);
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Compile a New Room transactional plan.
 * @param {Record<string, any>} [input] - Input.
 * @returns {Record<string, any>}
 */
export function buildNewRoomPlan(input = {}) {
  const errors = [];
  const displayName = String(input.name || '').trim();
  if (!displayName) {
    errors.push('Room name is required.');
  }

  const slug = slugifyIntentId(input.slug ? input.slug : displayName, 'new-room');
  const existingMaps = Array.isArray(input.existingMaps) ? input.existingMaps : [];
  if (existingMaps.includes(slug)) {
    errors.push(`A map with ID "${slug}" already exists.`);
  }

  const width = Math.max(4, Math.min(64, Math.round(Number(input.width) || 12)));
  const height = Math.max(4, Math.min(64, Math.round(Number(input.height) || 12)));
  const tileset = String(input.tileset || '').trim() || 'village';
  const mode = ROOM_MODE_OPTIONS.some(opt => opt.value === input.mode) ? input.mode : 'explore';

  const connectFromMap = Boolean(input.connectFromMap);
  const sourceMapId = String(input.sourceMapId || '').trim();
  if (connectFromMap && !sourceMapId) {
    errors.push('Select a source map to connect a portal from, or uncheck portal linking.');
  }

  const sourceX = Number.isFinite(Number(input.sourceX))
    ? Math.max(0, Math.round(Number(input.sourceX)))
    : 2;
  const sourceY = Number.isFinite(Number(input.sourceY))
    ? Math.max(0, Math.round(Number(input.sourceY)))
    : 2;
  const sourceZ = Number.isFinite(Number(input.sourceZ)) ? Math.round(Number(input.sourceZ)) : 0;

  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  const entryX = centerX;
  const entryY = Math.max(1, height - 2);

  const returnPortalId = connectFromMap && sourceMapId ? `to_${slugifyNpcId(sourceMapId)}` : null;
  const outgoingPortalId = connectFromMap && sourceMapId ? `to_${slugifyNpcId(slug)}` : null;

  const portalSpriteType = input.portalSpriteType || 'furniture/portal';
  const roomSprites = [];
  let sourcePortalSprite = null;
  if (connectFromMap && sourceMapId) {
    roomSprites.push({
      id: returnPortalId,
      type: portalSpriteType,
      pos: [entryX, entryY, 0],
      zones: [sourceMapId],
      targetPortal: outgoingPortalId,
      facing: 'Down',
    });
    sourcePortalSprite = {
      id: outgoingPortalId,
      type: portalSpriteType,
      pos: [sourceX, sourceY, sourceZ],
      zones: [slug],
      targetPortal: returnPortalId,
      facing: 'Down',
    };
  }

  const mapObject = {
    id: slug,
    name: displayName || slug,
    bounds: [0, 0, width, height],
    tileset,
    mode,
    sprites: roomSprites,
    lights: [
      {
        id: 'ambient',
        pos: [centerX, centerY, 10],
        color: [1, 0.95, 0.9],
        density: 0.3,
        enabled: true,
      },
    ],
  };

  const cellsGrid = buildRoomCells(width, height, input.tileKeys || null);

  return {
    valid: errors.length === 0,
    errors,
    slug,
    displayName: displayName || slug,
    width,
    height,
    tileset,
    mode,
    connectFromMap,
    sourceMapId,
    mapFile: {
      path: `maps/${slug}/map.json`,
      content: JSON.stringify(mapObject, null, 2),
      data: mapObject,
    },
    cellsFile: {
      path: `maps/${slug}/cells.json`,
      content: JSON.stringify(cellsGrid, null, 2),
    },
    manifestPatch: {
      maps: [slug],
    },
    sourcePortalSprite,
  };
}

/**
 * Merge new map IDs into manifest.json without duplicating entries.
 * @param {Record<string, any>} manifest - Manifest.
 * @param {*} patch - Patch.
 * @returns {{ maps: Array<any> }}
 */
export function applyRoomManifestPatch(manifest, patch) {
  const base = manifest && typeof manifest === 'object' ? { ...manifest } : {};
  const nextMaps = Array.isArray(base.maps) ? [...base.maps] : [];
  for (const mapId of patch?.maps || []) {
    if (mapId && !nextMaps.includes(mapId)) {
      nextMaps.push(mapId);
    }
  }
  const next = {
    ...base,
    maps: nextMaps,
  };
  if (Array.isArray(base.worlds)) {
    const nextWorlds = [...base.worlds];
    for (const mapId of patch?.maps || []) {
      if (mapId && !nextWorlds.includes(mapId)) {
        nextWorlds.push(mapId);
      }
    }
    next.worlds = nextWorlds;
  }
  return next;
}

/**
 * Compile a New Portal transactional plan (one-way, two-way, or federated pxz://).
 * @param {Record<string, any>} [input] - Input.
 * @returns {Record<string, any>}
 */
export function buildNewPortalPlan(input = {}) {
  const errors = [];
  const sourceMapId = String(input.sourceMapId || '').trim();
  if (!sourceMapId) {
    errors.push('Source map is required.');
  }

  const linkMode = input.linkMode === 'federated' ? 'federated' : 'internal';
  const targetMapId = String(input.targetMapId || '').trim();
  const targetUri = String(input.targetUri || '').trim();

  if (linkMode === 'internal' && !targetMapId) {
    errors.push('Select a destination map.');
  }
  if (linkMode === 'federated') {
    if (!targetUri) {
      errors.push('Enter a federated pxz:// destination URI.');
    } else if (!targetUri.toLowerCase().startsWith('pxz://')) {
      errors.push('Federated portal URIs must start with pxz://.');
    }
  }

  const defaultPortalId =
    linkMode === 'internal'
      ? `to_${slugifyNpcId(targetMapId || 'room')}`
      : `portal_${slugifyNpcId(sourceMapId || 'world')}`;
  const portalId = slugifyNpcId(input.portalId ? input.portalId : defaultPortalId);

  const twoWay = linkMode === 'internal' && Boolean(input.twoWay) && targetMapId !== sourceMapId;
  const defaultReturnId = `to_${slugifyNpcId(sourceMapId || 'origin')}`;
  const returnPortalId = twoWay
    ? slugifyNpcId(input.returnPortalId ? input.returnPortalId : defaultReturnId)
    : null;

  const sourceX = Number.isFinite(Number(input.sourceX))
    ? Math.max(0, Math.round(Number(input.sourceX)))
    : 2;
  const sourceY = Number.isFinite(Number(input.sourceY))
    ? Math.max(0, Math.round(Number(input.sourceY)))
    : 2;
  const sourceZ = Number.isFinite(Number(input.sourceZ)) ? Math.round(Number(input.sourceZ)) : 0;

  const destX = Number.isFinite(Number(input.destX))
    ? Math.max(0, Math.round(Number(input.destX)))
    : 4;
  const destY = Number.isFinite(Number(input.destY))
    ? Math.max(0, Math.round(Number(input.destY)))
    : 4;
  const destZ = Number.isFinite(Number(input.destZ)) ? Math.round(Number(input.destZ)) : 0;

  const sourcePortalSprite = {
    id: portalId,
    type: 'furniture/portal',
    pos: [sourceX, sourceY, sourceZ],
    zones: linkMode === 'internal' && targetMapId ? [targetMapId] : [],
    targetPortal: linkMode === 'internal' ? returnPortalId : null,
    ...(linkMode === 'federated' && targetUri ? { targetUri } : {}),
    facing: 'Down',
  };

  const returnPortalSprite = twoWay
    ? {
        id: returnPortalId,
        type: 'furniture/portal',
        pos: [destX, destY, destZ],
        zones: [sourceMapId],
        targetPortal: portalId,
        facing: 'Down',
      }
    : null;

  return {
    valid: errors.length === 0,
    errors,
    linkMode,
    sourceMapId,
    targetMapId: linkMode === 'internal' ? targetMapId : null,
    targetUri: linkMode === 'federated' ? targetUri : null,
    portalId,
    twoWay,
    returnPortalId,
    sourcePos: [sourceX, sourceY, sourceZ],
    destPos: [destX, destY, destZ],
    sourcePortalSprite,
    returnPortalSprite,
  };
}

/**
 * Generate an idempotent PixoScript quest module.
 * @param {{ id: string, title: string, giver: any, stages: any, [key: string]: any }} options - Options object.
 * @returns {string}
 */
export function buildQuestScript({ id, title, giver, stages, rewardGold, rewardItem }) {
  const escId = escapePxsString(id);
  const escTitle = escapePxsString(title);
  const escGiver = escapePxsString(giver || 'Quest Giver');
  const stageCount = Math.max(1, Array.isArray(stages) ? stages.length : 1);
  const firstStage = escapePxsString((Array.isArray(stages) && stages[0]) || 'Complete the task.');
  const gold = Math.max(0, Math.round(Number(rewardGold) || 0));
  const item = String(rewardItem || '').trim();
  const escItem = escapePxsString(item);

  const lines = [
    `-- Quest module: ${title} (${id})`,
    'local M = {}',
    `M.id = "${escId}"`,
    `M.title = "${escTitle}"`,
    `M.total_stages = ${stageCount}`,
    '',
    'function M.status()',
    '  if pixos and pixos.get_flag then',
    `    return pixos.get_flag("quest:${escId}:status") or "inactive"`,
    '  end',
    '  return "inactive"',
    'end',
    '',
    'function M.start()',
    '  if M.status() ~= "inactive" then return false end',
    '  if pixos and pixos.set_flag then',
    `    pixos.set_flag("quest:${escId}:status", "active")`,
    `    pixos.set_flag("quest:${escId}:stage", 1)`,
    '  end',
    '  if pixos and pixos.ui and pixos.ui.toast then',
    `    pixos.ui.toast("Quest Started: ${escTitle}", 2.5)`,
    '  end',
    '  return true',
    'end',
    '',
    'function M.complete()',
    '  if M.status() == "completed" then return false end',
    '  if pixos and pixos.set_flag then',
    `    pixos.set_flag("quest:${escId}:status", "completed")`,
    `    pixos.set_flag("quest:${escId}:stage", ${stageCount})`,
    '  end',
    '  local claimed = pixos and pixos.get_flag and pixos.get_flag("quest:' +
      escId +
      ':reward_claimed")',
    '  if not claimed then',
    '    if pixos and pixos.set_flag then',
    `      pixos.set_flag("quest:${escId}:reward_claimed", true)`,
    '    end',
  ];

  if (gold > 0) {
    lines.push('    if pixos and pixos.give_gold then');
    lines.push(`      pixos.give_gold(${gold})`);
    lines.push('    end');
  }
  if (item) {
    lines.push('    if pixos and pixos.give_item then');
    lines.push(`      pixos.give_item("${escItem}", 1)`);
    lines.push('    end');
  }

  lines.push(
    '  end',
    '  if pixos and pixos.ui and pixos.ui.toast then',
    `    pixos.ui.toast("Quest Completed: ${escTitle}", 3.0)`,
    '  end',
    '  return true',
    'end',
    '',
    'function onInteract(ctx)',
    '  local st = M.status()',
    '  if st == "inactive" then',
    '    M.start()',
    `    pixos.show_dialogue("${escGiver}", "${firstStage}")`,
    '  elseif st == "active" then',
    `    pixos.show_dialogue("${escGiver}", "Still working on ${escTitle}? Good luck!")`,
    '  else',
    `    pixos.show_dialogue("${escGiver}", "Thanks again for completing ${escTitle}!")`,
    '  end',
    'end',
    '',
    'return M',
    ''
  );

  return lines.join('\n');
}

/**
 * Compile a New Quest transactional plan.
 * @param {Record<string, any>} [input] - Input.
 * @returns {Record<string, any>}
 */
export function buildNewQuestPlan(input = {}) {
  const errors = [];
  const title = String(input.title || '').trim();
  if (!title) {
    errors.push('Quest title is required.');
  }

  const slug = slugifyNpcId(input.slug ? input.slug : title);
  const giver = String(input.giver || '').trim() || 'Quest Giver';
  const summary = String(input.summary || '').trim() || `Complete ${title || slug}.`;

  const rawStages = Array.isArray(input.stages)
    ? input.stages
    : String(input.stages || '').split(/\r?\n/);
  const stages = rawStages.map(s => String(s || '').trim()).filter(Boolean);
  const finalStages =
    stages.length > 0 ? stages : [`Speak with ${giver}`, `Complete ${title || slug}`];

  const rewardGold = Math.max(0, Math.round(Number(input.rewardGold) || 0));
  const rewardItem = String(input.rewardItem || '').trim();

  const scriptPath = `scripts/quests/${slug}.pxs`;
  const questRecord = {
    id: slug,
    title: title || slug,
    giver,
    summary,
    stages: finalStages,
    reward: {
      gold: rewardGold,
      ...(rewardItem ? { item: rewardItem } : {}),
    },
  };

  return {
    valid: errors.length === 0,
    errors,
    slug,
    title: title || slug,
    giver,
    summary,
    stages: finalStages,
    rewardGold,
    rewardItem,
    scriptFile: {
      path: scriptPath,
      content: buildQuestScript({
        id: slug,
        title: title || slug,
        giver,
        stages: finalStages,
        rewardGold,
        rewardItem,
      }),
    },
    questRecord,
    databasePath: 'data/quests.json',
    manifestPatch: {
      sprites: [],
      scripts: [scriptPath],
    },
  };
}

/**
 * Merge a quest record into data/quests.json without duplicating IDs.
 * @param {*} existingDb - Existing db.
 * @param {*} questRecord - Quest record.
 * @returns {{ schemaVersion: number, quests: Array<any> }}
 */
export function mergeQuestIntoDatabase(existingDb, questRecord) {
  const base =
    existingDb && typeof existingDb === 'object'
      ? { ...existingDb }
      : { schemaVersion: 1, quests: [] };
  const list = Array.isArray(base.quests) ? [...base.quests] : [];
  const existingIdx = list.findIndex(q => q?.id === questRecord.id);
  if (existingIdx >= 0) {
    list[existingIdx] = questRecord;
  } else {
    list.push(questRecord);
  }
  return {
    schemaVersion: base.schemaVersion || 1,
    ...base,
    quests: list,
  };
}

export { appendPlacedSpriteToMap, applyManifestPatch };
