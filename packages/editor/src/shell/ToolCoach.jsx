import { useEffect, useRef, useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { normalizeToolId } from './perspectives.js';
import { formatShortcut } from './commands/keymap.js';
import './ToolCoach.css';

const STORAGE_KEY = 'pixospritz_coach_seen';

/**
 * One-line, action-first tips per tool. Keep each tip to: what this is,
 * the first thing to do, and the shortcut that makes it fast.
 */
const TIPS = {
  'world-overview': {
    title: 'This is your world',
    body: 'Maps are nodes and portals are edges. Open a map to edit it, or click a portal to see where it leads.',
  },
  'map-editor': {
    title: 'Paint a zone',
    body: `Pick a tile, then click or drag on the map. Press 1–9 to switch modes and ${formatShortcut('Ctrl+T')} to test the zone.`,
  },
  'sprite-editor': {
    title: 'Unified Sprite Studio',
    body: 'Slice sheets and map 8-dir animations, or switch to 3D Bake to render 3D models directly into pixel-aligned sheets.',
  },
  'tileset-editor': {
    title: 'Unified Tileset Studio',
    body: 'Slice your atlas, shape 3D bricks, compose layered tiles, and test lighting in the 2.5HD Sandbox — all synced together.',
  },
  'script-editor': {
    title: 'Write PixoScript',
    body: `Hooks like onInteract and onStep are your entry points. ${formatShortcut('Ctrl+K')} finds engine commands and open scripts.`,
  },
  'cutscene-tool': {
    title: 'Direct a scene',
    body: 'Write SpritzCut text, arrange beats in Visual mode, or map branches in Flow view. Preview plays live over your 2.5HD map.',
  },
  'mode-editor': {
    title: 'Define a ruleset',
    body: 'A mode owns setup, update and teardown scripts. Register it in the manifest so the runtime can boot it.',
  },
  'vfx-skill-editor': {
    title: 'Stage an effect',
    body: 'Lay tracks on the timeline, preview the burst, then export the VFX for use in cutscenes or skills.',
  },
  'game-database-editor': {
    title: 'The world state',
    body: 'Flags, objects, items, factions and saves live here. Give entries stable ids; scripts read them by name.',
  },
  'character-builder': {
    title: 'Character & .pxa Avatar Studio',
    body: 'Configure characters, rig layers, and party rules, then switch to .pxa Avatar to inspect exports and simulate BYOC rules.',
  },
  'avatar-viewer': {
    title: 'Inspect a .pxa avatar',
    body: 'Drop a Universal Avatar (.pxa) to inspect rig layers, earned items/skills, save logs, and simulate BYOC world rules.',
  },
  'sprite-baker': {
    title: 'Bake 3D models to sprites',
    body: 'Render animated 3D models from 8 camera angles straight into PixoSpritz pixel-aligned sprite sheets.',
  },
  'skybox-editor': {
    title: 'Atmosphere & skybox',
    body: 'Pick horizon gradients, fog tint, and ambient lighting presets for the active map.',
  },
  'shader-editor': {
    title: 'Write a shader',
    body: 'Edit .pxsl source, save it to the package, and try it on a map or sprite before shipping it.',
  },
  'menu-editor': {
    title: 'Design a menu',
    body: 'Menus are data: a title and a list of items with actions. Preview the flow before wiring it to a mode.',
  },
  'hud-editor': {
    title: 'UI, HUD & Menu Studio',
    body: 'Theme 9-slice HUD panels, lay out widgets and mobile pads, and design game menus sharing one manifest theme.',
  },
  'network-editor': {
    title: 'Multiplayer settings',
    body: 'Configure the zone server and session options here. Test locally before pointing anyone at a remote host.',
  },
  'model-preview': {
    title: 'Inspect a 3D model',
    body: 'Orbit, zoom and check materials. Models can be placed on maps or baked into 2.5HD sprites.',
  },
  'ai-generator': {
    title: 'Local-first AI',
    body: 'Models run on your machine by default. If no local model is found, start from a template instead.',
  },
  'update-tracker': {
    title: 'Project history',
    body: 'Review saved changes here. Use it to remember what you changed before the last playtest.',
  },
  'pack-plugins': {
    title: 'Packs & Script Libraries',
    body: 'Mount reusable .pxpack plugins and scripts/lib/*.pxs modules onto pixos.lib.* and tune parameters with live Playtest HMR.',
  },
  settings: {
    title: 'Project settings',
    body: 'The manifest lives here: title, starting zones, modes, resolution and save options. Invalid values block export.',
  },
};

/**
 * Reads seen.
 * @returns {Record<string, any>}
 */
function readSeen() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

/**
 * @param {{ toolId: string, enabled?: boolean, replayKey?: number }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function ToolCoach({ toolId, enabled = true, replayKey = 0 }) {
  const canonicalToolId = normalizeToolId(toolId) || toolId;
  const [visible, setVisible] = useState(false);
  const lastReplay = useRef(replayKey);

  useEffect(() => {
    const tip = TIPS[canonicalToolId];
    if (!enabled || !tip) {
      setVisible(false);
      return;
    }
    if (replayKey !== lastReplay.current) {
      lastReplay.current = replayKey;
      setVisible(true);
      return;
    }
    setVisible(!readSeen()[canonicalToolId]);
  }, [canonicalToolId, enabled, replayKey]);

  if (!visible || !TIPS[canonicalToolId]) return null;
  const tip = TIPS[canonicalToolId];

  const dismiss = () => {
    setVisible(false);
    try {
      const seen = readSeen();
      seen[canonicalToolId] = true;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seen));
    } catch {
      /* storage may be unavailable */
    }
  };

  return (
    <aside className="tool-coach" aria-label={`Tip for ${toolId}`}>
      <Lightbulb size={14} className="tool-coach__icon" aria-hidden="true" />
      <div className="tool-coach__body">
        <strong>{tip.title}</strong>
        <span>{tip.body}</span>
      </div>
      <button
        type="button"
        className="tool-coach__dismiss"
        onClick={dismiss}
        aria-label="Dismiss tip"
        title="Dismiss tip"
      >
        <X size={13} aria-hidden="true" />
      </button>
    </aside>
  );
}

export { TIPS as TOOL_COACH_TIPS };
