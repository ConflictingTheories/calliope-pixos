/**
 * Pure scaffolding and encoding helpers extracted from `useProjectLifecycle`
 * (blank project generators and binary-to-data-URI encoding).
 */

/**
 * Encodes a binary payload (`Uint8Array`, `ArrayBuffer`, or binary string) as a base64 `data:` URI.
 * @param {Uint8Array|ArrayBuffer|string|null|undefined} binaryString
 * @param {string} mimeType
 * @returns {string}
 */
export function binaryToDataUri(binaryString, mimeType) {
  if (!binaryString) return '';
  let bytes;
  if (binaryString instanceof Uint8Array) {
    bytes = binaryString;
  } else if (binaryString instanceof ArrayBuffer) {
    bytes = new Uint8Array(binaryString);
  } else if (typeof binaryString === 'string') {
    bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  } else {
    bytes = new Uint8Array(binaryString);
  }
  const CHUNK_SIZE = 0x8000;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK_SIZE)));
  }
  return `data:${mimeType};base64,${btoa(chunks.join(''))}`;
}

/**
 * Strips a loaded `blank` starter template down to a single clean empty zone workspace.
 * Returns `null` if the starter template does not contain a `maps/<zone>/map.json`.
 * @param {Record<string, any>|null} starter
 * @returns {Record<string, any>|null}
 */
export function buildBlankProjectFromStarter(starter) {
  const starterMapPath = starter
    ? Object.keys(starter.files || {}).find(p => p.startsWith('maps/') && p.endsWith('/map.json'))
    : null;
  if (!starter || !starterMapPath) return null;

  const files = { ...starter.files };
  const starterZoneMatch = starterMapPath.match(/^maps\/([^/]+)\/map\.json$/);
  const starterZoneId = starterZoneMatch?.[1] || 'main';
  for (const p of Object.keys(files)) {
    if (p.startsWith('maps/') && !p.startsWith(`maps/${starterZoneId}/`)) {
      delete files[p];
    }
  }
  if (files['manifest.json'] && typeof files['manifest.json'] === 'object') {
    const mf = structuredClone(files['manifest.json']);
    mf.title = 'Empty Zone';
    mf.formatVersion = mf.formatVersion || '1.2.0';
    mf.initialZones = [starterZoneId];
    mf.maps = [starterZoneId];
    files['manifest.json'] = mf;
  }
  const map = structuredClone(files[starterMapPath]);
  map.sprites = (map.sprites || []).filter(s => s.bindCamera);
  map.portals = [];
  map.lights = [];
  map.objects = [];
  files[starterMapPath] = map;

  const cellsPath = starterMapPath.replace(/map\.json$/, 'cells.json');
  const prevCells = files[cellsPath];
  const h = Array.isArray(prevCells) ? prevCells.length : map.bounds?.[3] || 10;
  const w = Array.isArray(prevCells?.[0]) ? prevCells[0].length : map.bounds?.[2] || 10;
  files[cellsPath] = Array.from({ length: h }, () => Array(w).fill('FLOOR'));

  return {
    ...starter,
    id: 'blank-workspace',
    name: 'Empty Zone',
    files,
  };
}

/**
 * Builds a minimal self-contained blank PixoSpritz project when the bundled `blank`
 * starter template cannot be fetched.
 * @returns {{ name: string, files: Record<string, any> }}
 */
export function buildFallbackBlankProject() {
  const floorRow = Array(10).fill('FLOOR');
  return {
    name: 'Blank Project',
    files: {
      'manifest.json': {
        title: 'My First World',
        version: '1.0.0',
        description: 'A new PixoSpritz game',
        author: '',
        format: 'spritz',
        formatVersion: '1.2.0',
        initialZones: ['main'],
        maps: ['main'],
        modes: ['explore'],
        tilesets: ['default'],
        scripts: ['scripts/main.pxs'],
        cutscenes: ['cutscenes/intro.pxc'],
      },
      'tilesets/default/tileset.json': {
        name: 'default',
        tileSize: 16,
        sheetSize: [64, 64],
        textures: { FLOOR: [0, 0], WALL: [1, 0] },
      },
      'tilesets/default/geometry.json': {
        FLAT: {
          vertices: [
            [
              [0, 0, 0],
              [1, 0, 0],
              [1, 1, 0],
            ],
            [
              [0, 0, 0],
              [1, 1, 0],
              [0, 1, 0],
            ],
          ],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
            ],
            [
              [0, 0],
              [1, 1],
              [0, 1],
            ],
          ],
        },
        BLOCK: {
          vertices: [
            [
              [0, 0, 1],
              [1, 0, 1],
              [1, 1, 1],
            ],
            [
              [0, 0, 1],
              [1, 1, 1],
              [0, 1, 1],
            ],
          ],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
            ],
            [
              [0, 0],
              [1, 1],
              [0, 1],
            ],
          ],
        },
      },
      'tilesets/default/tiles.json': {
        FLOOR: ['FLAT', 'FLOOR', 0],
        WALL: ['BLOCK', 'WALL', 0],
      },
      'maps/main/map.json': {
        id: 'main',
        name: 'Main Map',
        bounds: [0, 0, 10, 10],
        mode: 'explore',
        tileset: 'default',
        sprites: [],
        portals: [],
        lights: [],
        objects: [],
      },
      'maps/main/cells.json': Array.from({ length: 10 }, () => [...floorRow]),
      'modes/explore/mode.json': {
        name: 'explore',
        setup: 'setup.pxs',
        update: 'update.pxs',
      },
      'modes/explore/setup.pxs':
        '-- ============================================================================\n' +
        '-- Mode: Explore — Setup\n' +
        '-- Configures the 2.5HD camera, initializes starter flags, and opens the zone.\n' +
        '-- ============================================================================\n' +
        "pixos.register_mode('explore', {\n" +
        '  picker = false,\n' +
        '  setup = function()\n' +
        '    pixos.set_flag("world_started", true)\n' +
        '    pixos.camera_hd2d_preset()\n' +
        '    pixos.show_banner("EMPTY ZONE — READY TO BUILD", "#36cef0", 1400)\n' +
        '    return {}\n' +
        '  end,\n' +
        '  teardown = function() end,\n' +
        '})\n',
      'modes/explore/update.pxs':
        '-- ============================================================================\n' +
        '-- Mode: Explore — Per-Frame Update\n' +
        '-- Handles 8-directional movement when a player sprite exists in the zone.\n' +
        '-- ============================================================================\n' +
        'local MOVE_SPEED = 0.08\n' +
        'local DIAGONAL_NORM = 0.7071\n\n' +
        'return function(time, params)\n' +
        '  local heroPos = pixos.get_sprite_pos("avatar") or pixos.get_sprite_pos("player")\n' +
        '  if not heroPos then return end\n' +
        '  local heroId = pixos.get_sprite_pos("avatar") and "avatar" or "player"\n\n' +
        '  local moveX, moveY = 0, 0\n' +
        '  if pixos.input_down("right") or pixos.input_down("d") then moveX = moveX + 1 end\n' +
        '  if pixos.input_down("left") or pixos.input_down("a") then moveX = moveX - 1 end\n' +
        '  if pixos.input_down("down") or pixos.input_down("s") then moveY = moveY + 1 end\n' +
        '  if pixos.input_down("up") or pixos.input_down("w") then moveY = moveY - 1 end\n\n' +
        '  if moveX ~= 0 or moveY ~= 0 then\n' +
        '    local scale = (moveX ~= 0 and moveY ~= 0) and (MOVE_SPEED * DIAGONAL_NORM) or MOVE_SPEED\n' +
        '    pixos.move_sprite(heroId, moveX * scale, moveY * scale)\n' +
        '  end\n' +
        'end\n',
      'menus.json': {
        menus: {
          pause: {
            title: 'PAUSE MENU',
            items: [
              { id: 'resume', label: 'Resume', action: 'resume' },
              { id: 'save', label: 'Save / Load', action: 'open_saves' },
              { id: 'controls', label: 'Controls', action: 'open_controls' },
            ],
          },
        },
      },
      'cutscenes/intro.pxc':
        '# Opening Scene\n@transition fade_in [duration=400]\nHERO: "Ready to shape a brand-new PixoSpritz world!"\n@end\n',
      'scripts/main.pxs':
        '-- ============================================================================\n' +
        '-- Main Entry Script\n' +
        '-- Initializes world flags when the cartridge boots.\n' +
        '-- ============================================================================\n' +
        'pixos.set_flag("world_started", true)\n',
    },
  };
}
