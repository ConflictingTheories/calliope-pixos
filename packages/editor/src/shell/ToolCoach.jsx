import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Lightbulb, X } from 'lucide-react';
import { normalizeToolId } from './perspectives.js';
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
    body: 'Pick a tile, then click or drag on the map. Press 1–9 to switch modes and Ctrl+T to test the zone.',
  },
  'sprite-editor': {
    title: 'Slice and animate',
    body: 'Open a sprite sheet, set the frame grid, then map frames to directions. Use Auto-Fill to cover 8 directions fast.',
  },
  'tileset-editor': {
    title: 'Define the atlas',
    body: 'Assign the texture sheet and name each tile. Its sibling tiles.json and geometry.json stay linked here.',
  },
  'tile-editor': {
    title: 'Compose a tile',
    body: 'A tile is geometry + texture + height. Start from a preset shape, then adjust the stack.',
  },
  'geometry-editor': {
    title: 'Shape a 3D block',
    body: 'Build the vertex surfaces once, then reuse the shape across many tiles. Keep faces facing the camera.',
  },
  'script-editor': {
    title: 'Write PixoScript',
    body: 'Hooks like onInteract and onStep are your entry points. Ctrl+K finds engine commands and open scripts.',
  },
  'cutscene-tool': {
    title: 'Direct a scene',
    body: 'Add dialogue and beats in visual mode, or edit SpritzCut text directly. Preview plays the scene in order.',
  },
  'mode-editor': {
    title: 'Define a ruleset',
    body: 'A mode owns setup, update and teardown scripts. Register it in the manifest so the runtime can boot it.',
  },
  'vfx-skill-editor': {
    title: 'Stage an effect',
    body: 'Lay tracks on the timeline, preview the burst, then export the VFX for use in cutscenes or skills.',
  },
  'rpg-database-editor': {
    title: 'The world state',
    body: 'Flags, objects, items, factions and saves live here. Give entries stable ids; scripts read them by name.',
  },
  'character-builder': {
    title: 'Assemble a character',
    body: 'Stack rig layers (body, outfit, hair, weapon), preview the walk cycle, then export a portable .pxa avatar.',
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
    title: 'Design the HUD',
    body: 'Lay out meters, counters and prompts, then theme them. Keep the important numbers readable at 640×480 too.',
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
 * Renders the ToolCoach component.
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

ToolCoach.propTypes = {
  toolId: PropTypes.string,
  enabled: PropTypes.bool,
  replayKey: PropTypes.number,
};

export { TIPS as TOOL_COACH_TIPS };
