/**
 * PixoSpritz Shared Specifications
 *
 * This package provides shared specifications, schemas, and constants
 * that are used by both the JavaScript (WebGL) and C (OpenGL) engines.
 *
 * This ensures consistency across:
 * - Math operations (vector, matrix, camera)
 * - File formats (saves, sprites, maps, manifests)
 * - Game constants (directions, events, shader types)
 * - Shader code fragments (lighting, transforms)
 */

// Math specifications
import vectorSpec from './math/vector.spec.json' with { type: 'json' };
import matrixSpec from './math/matrix.spec.json' with { type: 'json' };
import cameraSpec from './math/camera.spec.json' with { type: 'json' };

// Format schemas
import saveSchema from './formats/save.schema.json' with { type: 'json' };
import memoryCardSchema from './formats/memory-card.schema.json' with { type: 'json' };
import spriteSchema from './formats/sprite.schema.json' with { type: 'json' };
import mapSchema from './formats/map.schema.json' with { type: 'json' };
import manifestSchema from './formats/manifest.schema.json' with { type: 'json' };
import characterSchema from './formats/character.schema.json' with { type: 'json' };
import characterSchemaDef from './formats/character-schema.schema.json' with { type: 'json' };
import packSchema from './formats/pack.schema.json' with { type: 'json' };
import avatarBundleSchema from './formats/avatar-bundle.schema.json' with { type: 'json' };
import uiThemeSchema from './formats/ui-theme.schema.json' with { type: 'json' };
import assetSpecSchema from './formats/asset-spec.schema.json' with { type: 'json' };
import tilesetSchema from './formats/tileset.schema.json' with { type: 'json' };
import tilesSchema from './formats/tiles.schema.json' with { type: 'json' };
import geometrySchema from './formats/geometry.schema.json' with { type: 'json' };
import mapSidecarsSchema from './formats/map-sidecars.schema.json' with { type: 'json' };
import vfxSchema from './formats/vfx.schema.json' with { type: 'json' };
import universeSchema from './formats/universe.schema.json' with { type: 'json' };
import localeSchema from './formats/locale.schema.json' with { type: 'json' };
import dataTableSchema from './formats/data-table.schema.json' with { type: 'json' };
import pocketProfileSchema from './formats/pocket-profile.schema.json' with { type: 'json' };

// Constants
import directions from './constants/directions.json' with { type: 'json' };
import events from './constants/events.json' with { type: 'json' };
import shaderTypes from './constants/shader-types.json' with { type: 'json' };
import multiplayerProtocol from './constants/multiplayer-protocol.json' with { type: 'json' };

import {
  validateSave,
  validateMemoryCard,
  validateSprite,
  validateMap,
  validateManifest,
  validateCharacter,
  validateCharacterSchema,
  validateUiTheme,
  validateAssetSpec,
  validatePack,
  validateTileset,
  validateTiles,
  validateGeometry,
  validateMapSidecars,
  validateVfx,
  validateUniverse,
  validateLocale,
  validateDataTable,
  schemas,
  ISSUE_CODES,
} from './src/validator.js';

// Export all specifications
export const math = {
  vector: vectorSpec,
  matrix: matrixSpec,
  camera: cameraSpec,
};

export const formats = {
  save: saveSchema,
  memoryCard: memoryCardSchema,
  sprite: spriteSchema,
  map: mapSchema,
  manifest: manifestSchema,
  character: characterSchema,
  characterSchema: characterSchemaDef,
  pack: packSchema,
  avatarBundle: avatarBundleSchema,
  uiTheme: uiThemeSchema,
  assetSpec: assetSpecSchema,
  tileset: tilesetSchema,
  tiles: tilesSchema,
  geometry: geometrySchema,
  mapSidecars: mapSidecarsSchema,
  vfx: vfxSchema,
  universe: universeSchema,
  locale: localeSchema,
  dataTable: dataTableSchema,
  pocketProfile: pocketProfileSchema,
};

export const constants = {
  directions,
  events,
  shaderTypes,
  multiplayerProtocol,
};

export {
  ASSET_LAYOUTS,
  CHROMA_KEYS,
  TILESET_SEMANTIC_SLOTS,
  getAssetLayout,
} from './src/asset-layouts.js';

export {
  CANONICAL_LAYER_SLOTS,
  LAYER_SLOT_BY_ID,
  RIG_PROFILES,
  CHARACTER_SCHEMA_PRESETS,
  resolveLayerZOrder,
  checkOverlayCompatibility,
} from './src/overlay-rig.js';

export {
  BYOC_POLICIES,
  MEMORY_CARD_FORMAT,
  MEMORY_CARD_SPEC_VERSION,
  createAvatarDoc,
  createMemoryCardDoc,
  validateMemoryCardDoc,
  resolveByocPolicy,
  isSafeAvatarAssetPath,
  validateAvatarBundle,
  checkByocCompatibility,
  projectAvatarForWorld,
  commitWorldSaveToAvatar,
} from './src/byoc.js';

export {
  PACK_FORMAT,
  PACK_FORMAT_VERSION,
  PACK_CATEGORIES,
  isSafePackPath,
  validatePackArchive,
} from './src/pack.js';

export {
  PIXOSPRITZ_BRAND_STYLE,
  PIXOSPRITZ_PALETTE_GROUPS,
  FOOTSTEP_SURFACES,
  ASSET_SPEC_EXAMPLES,
  createAssetSpec,
  validateAssetSpecCollection,
} from './src/asset-spec.js';

export { POCKET_PROFILE_SPEC, validatePocketProfile } from './src/pocket-profile.js';

export {
  SPRITZCUT_SPEC_VERSION,
  SPRITZCUT_DIRECTIVES,
  SPRITZCUT_DIRECTIVE_NAMES,
  isKnownSpritzCutDirective,
} from './src/spritzcut-directives.js';

export {
  MULTIPLAYER_PROTOCOL_VERSION,
  CORE_ZONE_CLIENT_MESSAGES,
  LOBBY_SESSION_CLIENT_MESSAGES,
  SERVER_EVENTS,
  AVATAR_DELTA_FIELDS,
  PORTAL_ID_REGEX,
  MAX_REGISTERED_PORTALS,
  isCoreZoneClientMessage,
  isLobbyOrSessionClientMessage,
  isKnownServerEvent,
  createProtocolEnvelope,
  computeAvatarDelta,
} from './src/multiplayer-protocol.js';

export {
  validateSave,
  validateMemoryCard,
  validateSprite,
  validateMap,
  validateManifest,
  validateCharacter,
  validateCharacterSchema,
  validateUiTheme,
  validateAssetSpec,
  validatePack,
  validateTileset,
  validateTiles,
  validateGeometry,
  validateMapSidecars,
  validateVfx,
  validateUniverse,
  validateLocale,
  validateDataTable,
  schemas,
  ISSUE_CODES,
};

export default {
  math,
  formats,
  constants,
  validateSave,
  validateMemoryCard,
  validateSprite,
  validateMap,
  validateManifest,
  validateCharacter,
  validateCharacterSchema,
  validateUiTheme,
  validateAssetSpec,
  validatePack,
  validateTileset,
  validateTiles,
  validateGeometry,
  validateMapSidecars,
  validateVfx,
  validateUniverse,
  validateLocale,
  validateDataTable,
};
