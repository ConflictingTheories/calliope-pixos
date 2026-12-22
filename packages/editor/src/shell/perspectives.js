/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Perspectives & Workspaces
 * ---------------------------------------------------------------
 * Unified 7-Workspace mental model organized across 3 semantic bands
 * (Spatial: World, Tiles, Chars | Narrative: Story, Systems, UI | Logic: Code).
 * Every authoring tool is 1-click reachable in the left IconRail flyouts
 * and in the active workspace switcher at the top bar—nothing is hidden.
 */

import { isAiGeneratorEnabled } from './toolRegistry.js';

export const STUDIO_WORKSPACES = [
  {
    id: 'world',
    label: 'World',
    band: 'spatial',
    perspective: 'world',
    description: 'World & Map Studio — World Graph, 2.5HD maps, portals, lighting & skybox',
    defaultTool: 'world-overview',
    tools: [
      {
        id: 'world-overview',
        label: 'World Graph',
        title: 'World & Zone Linkages',
        hint: 'Zones, portals & package health',
      },
      {
        id: 'map-editor',
        label: '2.5HD Map',
        title: 'Map / Zone Editor',
        hint: 'Paint tiles, heights, portals, lights & entities',
      },
      {
        id: 'skybox-editor',
        label: 'Skybox',
        title: 'Skybox & Atmosphere',
        hint: 'Horizon gradients, fog & lighting presets',
      },
    ],
  },
  {
    id: 'tilesets',
    label: 'Tiles',
    band: 'spatial',
    perspective: 'world',
    description:
      'Tileset Studio — Unified 3D bricks, composite tiles, atlas slicing & 2.5HD diorama sandbox',
    defaultTool: 'tileset-editor',
    tools: [
      {
        id: 'tileset-editor',
        label: 'Tileset Studio',
        title: 'Tileset Studio',
        hint: 'Unified 3D bricks, composite tiles, atlas slicing & 2.5HD sandbox',
      },
    ],
  },
  {
    id: 'characters',
    label: 'Chars',
    band: 'spatial',
    perspective: 'craft',
    description:
      'Character & Sprite Studio — Sprite sheets, 48×64 Designer, .pxa Avatars, 3D Baker & Models',
    defaultTool: 'sprite-editor',
    tools: [
      {
        id: 'sprite-editor',
        label: 'Sprites',
        title: 'Sprite & Animation Editor',
        hint: 'Slice sheets & map 8-dir walk animations',
      },
      {
        id: 'character-builder',
        label: 'Designer',
        title: 'Character Builder & Status Studio',
        hint: '48×64 modular rig layers & character stats',
      },
      {
        id: 'avatar-viewer',
        label: '.pxa Viewer',
        title: 'Universal Avatar (.pxa) Viewer',
        hint: 'Inspect portable avatars & simulate BYOC rules',
      },
      {
        id: 'sprite-baker',
        label: '3D Baker',
        title: '3D-to-2.5HD Sprite Baker',
        hint: 'Render 3D models into pixel-aligned sheets',
      },
      {
        id: 'model-preview',
        label: '3D Models',
        title: '3D Model Previewer',
        hint: 'Orbit & inspect .glb, .gltf & .obj models',
      },
    ],
  },
  {
    id: 'story',
    label: 'Story',
    band: 'narrative',
    perspective: 'story',
    description: 'Story & Cutscene Director — SpritzCut 2.0, dialogue & VFX timelines',
    defaultTool: 'cutscene-tool',
    tools: [
      {
        id: 'cutscene-tool',
        label: 'Cutscenes',
        title: 'Cutscene & Dialogue Editor',
        hint: 'Direct SpritzCut 2.0 scenes & branching dialogue',
      },
      {
        id: 'vfx-skill-editor',
        label: 'VFX',
        title: 'VFX & Skill Timeline Editor',
        hint: 'Choreograph pixel VFX bursts & camera beats',
      },
    ],
  },
  {
    id: 'systems',
    label: 'Systems',
    band: 'narrative',
    perspective: 'story',
    description:
      'Systems & Database — State & World Database, archetypes, items/parts & game modes',
    defaultTool: 'game-database-editor',
    tools: [
      {
        id: 'game-database-editor',
        label: 'Database',
        title: 'State & World Database',
        hint: 'Flags, items/parts, archetypes, abilities, teams & saves',
      },
      {
        id: 'mode-editor',
        label: 'Game Modes',
        title: 'Game Mode Editor',
        hint: 'Configure explore, tactics, arcade & custom modes',
      },
    ],
  },
  {
    id: 'ui',
    label: 'UI',
    band: 'narrative',
    perspective: 'craft',
    description: 'UI & HUD Studio — Declarative HUD, 9-slice UI themes & game menus',
    defaultTool: 'hud-editor',
    tools: [
      {
        id: 'hud-editor',
        label: 'HUD & Themes',
        title: 'HUD & UI Theme Studio',
        hint: 'Declarative HUD layout, 9-slice frames & UI SFX',
      },
      {
        id: 'menu-editor',
        label: 'Menus',
        title: 'Menu Editor',
        hint: 'Title, pause, shop & dialogue menu trees',
      },
    ],
  },
  {
    id: 'code',
    label: 'Code',
    band: 'logic',
    perspective: 'code',
    description:
      'Code, Shaders & Tools — PixoScript, Visual Events, Shaders, Multiplayer & History',
    defaultTool: 'script-editor',
    tools: [
      {
        id: 'script-editor',
        label: 'Scripts',
        title: 'PixoScript & Visual Events',
        hint: 'Lua-style scripts & visual event sheets',
      },
      {
        id: 'shader-editor',
        label: 'Shaders',
        title: 'Shader Editor',
        hint: 'Live WebGL preview + Monaco .pxsl / GLSL code',
      },
      {
        id: 'network-editor',
        label: 'Multiplayer',
        title: 'Multiplayer & Network Settings',
        hint: 'Zone relay server & co-op room settings',
      },
      ...(isAiGeneratorEnabled()
        ? [
            {
              id: 'ai-generator',
              label: 'AI Studio',
              title: 'AI Asset Generator',
              hint: 'Optional local-first AI asset assistant',
            },
          ]
        : []),
      {
        id: 'update-tracker',
        label: 'History',
        title: 'Project Update History',
        hint: 'Track saved changes & project changelog',
      },
    ],
  },
];

/*
 * Perspectives are a four-way roll-up of the seven workspaces, not a second
 * navigation model. They are derived from STUDIO_WORKSPACES so the two can
 * never drift apart: a tool belongs to a perspective because its workspace does.
 */
const PERSPECTIVE_META = [
  {
    id: 'world',
    label: 'World',
    description: 'World Graph, 2.5HD Maps, Skybox, Tileset Atlas & 3D Blocks',
    workspaces: ['world', 'tilesets'],
  },
  {
    id: 'story',
    label: 'Story',
    description: 'Cutscenes, VFX Timelines, State & World Database & Modes',
    workspaces: ['story', 'systems'],
  },
  {
    id: 'craft',
    label: 'Craft',
    description: 'Sprites, 48×64 Character Designer, 3D Baker, HUD Themes & Menus',
    workspaces: ['characters', 'ui'],
  },
  {
    id: 'code',
    label: 'Code',
    description: 'PixoScript, Visual Events, Shaders, Multiplayer, AI Studio & History',
    workspaces: ['code'],
  },
];

export const PERSPECTIVES = PERSPECTIVE_META.map(({ workspaces, ...meta }) => {
  const ownedWorkspaces = workspaces
    .map(wsId => STUDIO_WORKSPACES.find(ws => ws.id === wsId))
    .filter(Boolean);
  return {
    ...meta,
    workspaces,
    tools: ownedWorkspaces.flatMap(ws => ws.tools.map(t => t.id)),
    defaultTool: ownedWorkspaces[0]?.defaultTool || 'world-overview',
  };
});

/** Flat list of every tool ID owned by the 7 Studio Workspaces. */
export const ALL_WORKSPACE_TOOL_IDS = STUDIO_WORKSPACES.flatMap(ws => ws.tools.map(t => t.id));

/** True when a tool ID is a workspace-level (project-scoped) tool rather than a file-backed document. */
export function isWorkspaceToolId(toolId) {
  return Boolean(toolId) && ALL_WORKSPACE_TOOL_IDS.includes(toolId);
}

/**
 * Tools that explicitly own and render their own right-hand inspector pane,
 * opting out of the Shell's unified Right Inspector so they aren't shadowed.
 */
export const TOOLS_WITH_OWN_INSPECTOR = new Set([
  'tileset-editor',
  'sprite-editor',
  'character-builder',
  'avatar-viewer',
  'sprite-baker',
  'cutscene-tool',
  'vfx-skill-editor',
  'game-database-editor',
  'hud-editor',
  'menu-editor',
]);

/**
 * Canonical tool ID resolution.
 * @param {string} toolId - Tool ID.
 * @returns {string}
 */
export function normalizeToolId(toolId) {
  if (toolId === 'rpg-database-editor') return 'game-database-editor';
  if (toolId === 'tile-editor' || toolId === 'geometry-editor' || toolId === 'tileset-studio') {
    return 'tileset-editor';
  }
  return toolId || 'world-overview';
}

/**
 * Look up one of the 7 Studio Workspaces by ID.
 * @param {string} workspaceId - Workspace ID.
 * @returns {*|null}
 */
export function getWorkspaceById(workspaceId) {
  if (!workspaceId) return null;
  return STUDIO_WORKSPACES.find(ws => ws.id === workspaceId) || null;
}

/**
 * Resolve the cohesive Studio Workspace (one of 7) that owns a given tool ID.
 * @param {string} toolId - Tool ID.
 * @returns {*|null}
 */
export function getWorkspaceForTool(toolId) {
  if (!toolId) return null;
  const canonical = normalizeToolId(toolId);
  return STUDIO_WORKSPACES.find(ws => ws.tools.some(t => t.id === canonical)) || null;
}

/**
 * Resolve the Studio Perspective (world | story | craft | code) that owns a given tool ID.
 * Returns null for unknown tool IDs so callers can handle them explicitly.
 * @param {string} toolId - Tool ID.
 * @returns {*|null}
 */
export function getPerspectiveForTool(toolId) {
  if (!toolId) return null;
  const canonical = normalizeToolId(toolId);
  const found = PERSPECTIVES.find(p => p.tools.includes(canonical));
  return found ? found.id : null;
}

/**
 * Get the default tool ID to activate when switching to a perspective or workspace ID.
 * @param {string} perspectiveId - Perspective ID.
 * @returns {string}
 */
export function getDefaultToolForPerspective(perspectiveId) {
  const fromPerspective = PERSPECTIVES.find(p => p.id === perspectiveId);
  if (fromPerspective) return fromPerspective.defaultTool;
  const fromWorkspace = STUDIO_WORKSPACES.find(ws => ws.id === perspectiveId);
  return fromWorkspace ? fromWorkspace.defaultTool : 'world-overview';
}

/**
 * UI-only Studio focus presets tailored to common 2.5HD Spritz workflows.
 * Every project remains a standard `.pxz` Spritz cartridge with identical
 * runtime & Console execution across Games, Visual Novels, Movies & Podcasts.
 */
export const FORMAT_MODES = [
  {
    id: 'game',
    label: 'Game',
    description: 'Full 2.5HD RPG & interactive world studio (all 7 workspaces)',
    workspaces: ['world', 'tilesets', 'characters', 'story', 'systems', 'ui', 'code'],
    hiddenTools: [],
    defaultTool: 'map-editor',
  },
  {
    id: 'visual-novel',
    label: 'Visual Novel',
    description: 'Branching dialogue, character portraits, emotions, UI & voice lines',
    workspaces: ['story', 'characters', 'ui', 'code'],
    hiddenTools: ['sprite-baker', 'model-preview', 'network-editor'],
    defaultTool: 'cutscene-tool',
  },
  {
    id: 'cinema',
    label: 'Movie',
    description: 'Diorama staging, camera rails, atmosphere/DoF, SpritzCut & video export',
    workspaces: ['world', 'story', 'characters', 'code'],
    hiddenTools: ['world-overview', 'network-editor'],
    defaultTool: 'cutscene-tool',
  },
  {
    id: 'podcast',
    label: 'Podcast',
    description: 'Voice-driven 2.5HD diorama backdrops, lip-sync portraits, captions & 9:16 clips',
    workspaces: ['story', 'characters', 'world'],
    hiddenTools: [
      'world-overview',
      'sprite-baker',
      'model-preview',
      'avatar-viewer',
      'vfx-skill-editor',
    ],
    defaultTool: 'cutscene-tool',
  },
];

/**
 * Look up a Format Mode by ID (defaults to `game`).
 * @param {string} modeId
 * @returns {typeof FORMAT_MODES[number]}
 */
export function getFormatModeById(modeId) {
  return FORMAT_MODES.find(m => m.id === modeId) || FORMAT_MODES[0];
}

/**
 * Returns the subset of `STUDIO_WORKSPACES` visible for the selected Format Mode.
 * When `showAllTools` is true, returns all 7 workspaces unfiltered.
 * @param {string} modeId
 * @param {boolean} [showAllTools=false]
 * @returns {Array<typeof STUDIO_WORKSPACES[number]>}
 */
export function getWorkspacesForFormatMode(modeId, showAllTools = false) {
  if (showAllTools) return STUDIO_WORKSPACES;
  const mode = getFormatModeById(modeId);
  const hidden = new Set(mode.hiddenTools || []);
  return STUDIO_WORKSPACES.filter(ws => mode.workspaces.includes(ws.id)).map(ws => ({
    ...ws,
    tools: ws.tools.filter(t => !hidden.has(t.id)),
  }));
}

/**
 * Returns the default entry tool for a Format Mode.
 * @param {string} modeId
 * @returns {string}
 */
export function getDefaultToolForFormatMode(modeId) {
  return getFormatModeById(modeId).defaultTool;
}
