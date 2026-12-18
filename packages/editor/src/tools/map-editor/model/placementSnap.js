/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Surface & Wall Placement Snapping
 * ---------------------------------------------------------------
 * Sane-default snapping presets for animated tiles, wall decor,
 * non-interactive sprites, doors, and sprite portals so creators
 * can align overlays and wall-mounted assets without clipping or
 * manual pixel tweaking.
 */

export const DEFAULT_WALL_CLEARANCE = 0.06;
export const DEFAULT_FLOOR_OVERLAY_BIAS = 0.04;

export const SURFACE_SNAP_PRESETS = [
  {
    id: 'floor_center',
    label: 'Floor Center',
    shortLabel: 'Floor',
    mountSurface: 'floor',
    description: 'Centered on the tile at ground elevation.',
  },
  {
    id: 'floor_overlay',
    label: 'Floor Overlay (No Clip)',
    shortLabel: 'Overlay',
    mountSurface: 'floor_overlay',
    description: 'Lifted slightly (+0.04 Z) above floor tiles to prevent Z-fighting.',
  },
  {
    id: 'wall_north',
    label: 'Wall · North Face',
    shortLabel: 'Wall N',
    mountSurface: 'wall_n',
    defaultFacing: 'Down',
    description: 'Mounted flush on the north wall with anti-clipping clearance, facing South.',
  },
  {
    id: 'wall_south',
    label: 'Wall · South Face',
    shortLabel: 'Wall S',
    mountSurface: 'wall_s',
    defaultFacing: 'Up',
    description: 'Mounted flush on the south wall with anti-clipping clearance, facing North.',
  },
  {
    id: 'wall_west',
    label: 'Wall · West Face',
    shortLabel: 'Wall W',
    mountSurface: 'wall_w',
    defaultFacing: 'Right',
    description: 'Mounted flush on the west wall with anti-clipping clearance, facing East.',
  },
  {
    id: 'wall_east',
    label: 'Wall · East Face',
    shortLabel: 'Wall E',
    mountSurface: 'wall_e',
    defaultFacing: 'Left',
    description: 'Mounted flush on the east wall with anti-clipping clearance, facing West.',
  },
  {
    id: 'elevated_deck',
    label: 'Elevated Deck / Overpass',
    shortLabel: 'Deck Z',
    mountSurface: 'elevated',
    description: 'Snaps Z to the cell overpass/bridge deck (or ground Z + 1.5).',
  },
];

export const ANIMATED_DECOR_KINDS = [
  {
    id: 'tile',
    label: 'Animated Floor Tile',
    defaultSnap: 'floor_overlay',
    description: 'Water, lava, glowing runes, or animated floor panels.',
  },
  {
    id: 'wall_decor',
    label: 'Wall Decor / Torch / Banner',
    defaultSnap: 'wall_north',
    description: 'Non-interactive animated wall sprites snapped cleanly off the wall.',
  },
  {
    id: 'ambient_sprite',
    label: 'Ambient / Non-Interactive Sprite',
    defaultSnap: 'floor_center',
    description: 'Background NPCs, campfires, fountains, or fluttering birds.',
  },
  {
    id: 'overlay',
    label: 'Decal / Surface Overlay',
    defaultSnap: 'floor_overlay',
    description: 'Rugs, puddles, cracks, or glowing circles lifted above terrain.',
  },
];

export const OBJECT_CONTACT_MODES = [
  {
    id: 'solid',
    label: 'Solid Obstacle',
    description: 'Blocks actor movement within the object footprint.',
  },
  {
    id: 'walkable_top',
    label: 'Walkable Surface (Bridge / Platform)',
    description: 'Actors can walk across the top of this 3D object using its bounds & height.',
  },
  {
    id: 'none',
    label: 'Pass-Through / Decorative',
    description: 'No collision — actors walk freely through this object.',
  },
];

/**
 * Executes round3.
 * @param {number} v - V.
 * @returns {number}
 */
const round3 = v => Math.round(v * 1000) / 1000;

/**
 * Computes snapped [x, y, z] coordinates, facing, and mount metadata for a cell.
 * Uses integer cell coordinates so repeated preset clicks never drift across cells.
 *
 * @param {object} opts
 * @param {number} opts.cellX - Integer cell X (or current entity X, rounded to cell)
 * @param {number} opts.cellY - Integer cell Y (or current entity Y, rounded to cell)
 * @param {number} [opts.groundZ=0] - Base ground elevation of the cell
 * @param {number|null} [opts.upperZ=null] - Overpass/bridge deck Z if present on the cell
 * @param {string} [opts.preset='floor_center'] - One of SURFACE_SNAP_PRESETS ids
 * @param {string} [opts.facing] - Optional existing facing to preserve for non-wall snaps
 * @param {number} [opts.clearance=0.06] - Anti-clipping offset from wall/floor surface
 * @returns {{ pos: [number, number, number], facing: string, mountSurface: string, snapPreset: string, depthBias: number }}
 */
export function computeSnappedPlacement({
  cellX,
  cellY,
  groundZ = 0,
  upperZ = null,
  preset = 'floor_center',
  facing = 'Down',
  clearance = DEFAULT_WALL_CLEARANCE,
}) {
  const gx = Math.round(Number(cellX) || 0);
  const gy = Math.round(Number(cellY) || 0);
  const gz = Number(groundZ) || 0;
  const wallOffset = Math.max(
    0.01,
    Math.min(0.45, 0.5 - Number(clearance || DEFAULT_WALL_CLEARANCE))
  );
  const floorBias = Math.max(0.01, Number(clearance || DEFAULT_FLOOR_OVERLAY_BIAS));

  switch (preset) {
    case 'floor_overlay':
      return {
        pos: [gx, gy, round3(gz + Math.min(floorBias, 0.08))],
        facing: facing || 'Down',
        mountSurface: 'floor_overlay',
        snapPreset: 'floor_overlay',
        depthBias: round3(Math.min(floorBias, 0.08)),
      };
    case 'wall_north':
      return {
        pos: [gx, round3(gy - wallOffset), round3(gz + 0.02)],
        facing: 'Down',
        mountSurface: 'wall_n',
        snapPreset: 'wall_north',
        depthBias: round3(clearance),
      };
    case 'wall_south':
      return {
        pos: [gx, round3(gy + wallOffset), round3(gz + 0.02)],
        facing: 'Up',
        mountSurface: 'wall_s',
        snapPreset: 'wall_south',
        depthBias: round3(clearance),
      };
    case 'wall_west':
      return {
        pos: [round3(gx - wallOffset), gy, round3(gz + 0.02)],
        facing: 'Right',
        mountSurface: 'wall_w',
        snapPreset: 'wall_west',
        depthBias: round3(clearance),
      };
    case 'wall_east':
      return {
        pos: [round3(gx + wallOffset), gy, round3(gz + 0.02)],
        facing: 'Left',
        mountSurface: 'wall_e',
        snapPreset: 'wall_east',
        depthBias: round3(clearance),
      };
    case 'elevated_deck': {
      const targetZ = typeof upperZ === 'number' ? upperZ : gz + 1.5;
      return {
        pos: [gx, gy, round3(targetZ)],
        facing: facing || 'Down',
        mountSurface: 'elevated',
        snapPreset: 'elevated_deck',
        depthBias: 0,
      };
    }
    case 'floor_center':
    default:
      return {
        pos: [gx, gy, round3(gz)],
        facing: facing || 'Down',
        mountSurface: 'floor',
        snapPreset: 'floor_center',
        depthBias: 0,
      };
  }
}

/**
 * Returns a human-readable badge label for a snap preset or mount surface.
 * @param {*} presetOrSurface - Preset or surface.
 * @returns {string}
 */
export function snapPresetLabel(presetOrSurface) {
  const found = SURFACE_SNAP_PRESETS.find(
    p => p.id === presetOrSurface || p.mountSurface === presetOrSurface
  );
  return found ? found.shortLabel : 'Floor';
}
