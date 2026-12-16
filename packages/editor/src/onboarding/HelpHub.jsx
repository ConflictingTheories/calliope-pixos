import PropTypes from 'prop-types';
import { Button, Modal } from '@pixospritz/ui';
import './HelpHub.css';

const CORE_CONCEPTS = [
  [
    'Cartridge (.pxz)',
    'Your whole game: maps, sprites, scripts, cutscenes, audio and data in one portable file.',
  ],
  [
    'Zone',
    'A playable map. Paint tiles, set elevation, and place sprites, objects, lights and portals.',
  ],
  [
    'Portal',
    'A doorway or link from one zone to another — inside your world or across a shared universe.',
  ],
  [
    'Mode',
    'A ruleset such as explore, tactics, fight or vn. Modes run setup, update and teardown scripts.',
  ],
  ['PixoScript (.pxs)', 'Lua-style logic for triggers, NPCs, quests and game rules.'],
  ['SpritzCut (.pxc)', 'A cutscene timeline for dialogue, camera beats, cut-ins and effects.'],
];

const TUTORIAL_GUIDES = [
  { id: '01-first-world', tool: 'Map Editor', title: '1. Build Your First Playable World' },
  { id: '02-npcs-and-dialogue', tool: 'World Overview', title: '2. NPCs, Dialogue & Zone Portals' },
  {
    id: '03-cutscenes-and-vfx',
    tool: 'Cutscene & VFX',
    title: '3. Directing Cutscenes & Pixel-Art VFX',
  },
  {
    id: '04-custom-modes-and-hud',
    tool: 'Modes & HUD',
    title: '4. Custom Modes, Input & HUD Studio',
  },
  {
    id: '05-multiplayer-and-byoc',
    tool: 'Network & BYOC',
    title: '5. Multiplayer & Portable .pxa Avatars',
  },
  {
    id: '06-tileset-and-3d-blocks',
    tool: 'Tileset & 3D',
    title: '6. Tilesets, Multi-Cell Selection & 3D Blocks',
  },
  {
    id: '07-characters-database-and-saves',
    tool: 'Characters & DB',
    title: '7. Characters, State DB & Save Slots',
  },
  {
    id: '08-triggers-behaviors-and-debugging',
    tool: 'Behaviors & Debug',
    title: '8. Triggers, VFX Hooks & Live Debugging',
  },
];

const WHATS_NEW = [
  [
    '7 Studio Workspaces',
    'World, Tiles, Chars, Story, Systems, UI & Code are always visible on the left rail with hover flyouts and quick mode switching in the top bar.',
  ],
  [
    'Global search (Ctrl+P)',
    'Find dialogue, flags, functions and file names across the whole package.',
  ],
  [
    'Playtest Save & Flag Inspector',
    'Inspect live StateRegistry flags and test runtime save slots directly inside Playtest.',
  ],
  [
    'Unified VFX Picker & Hooks',
    'Bind presets or custom .vfx.json files directly from Behaviors, Map Emitters, and Cutscenes.',
  ],
];

/**
 * Renders the HelpHub component.
 * @param {{ open: boolean, onClose: Function, onOpenTour: Function, onOpenShortcuts: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function HelpHub({
  open,
  onClose,
  onOpenTour,
  onOpenShortcuts,
  onOpenDocs,
  onResetQuest,
}) {
  if (!open) return null;
  return (
    <Modal
      title="Help & learning"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 640px)' }}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {onOpenShortcuts && (
            <Button variant="secondary" onClick={onOpenShortcuts}>
              Keyboard shortcuts
            </Button>
          )}
          {onOpenTour && (
            <Button variant="primary" onClick={onOpenTour}>
              Take the welcome tour
            </Button>
          )}
        </>
      }
    >
      <div className="help-hub">
        <p className="help-hub__lede">
          Everything you need to get unstuck, without leaving the studio.
        </p>

        <section className="help-hub__section" aria-labelledby="help-hub-concepts">
          <h3 id="help-hub-concepts">The core concepts</h3>
          <dl className="help-hub__concepts">
            {CORE_CONCEPTS.map(([term, def]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{def}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="help-hub__section" aria-labelledby="help-hub-tasks">
          <h3 id="help-hub-tasks">First three things to try</h3>
          <ol className="help-hub__tasks">
            <li>
              Open a demo map and change one tile, then press <kbd>Ctrl</kbd>+<kbd>T</kbd> to see it
              live.
            </li>
            <li>
              Open <strong>Project Overview</strong> or press <kbd>Ctrl</kbd>+<kbd>P</kbd> to jump
              between maps, scripts, and assets across your project.
            </li>
            <li>
              Press <kbd>Ctrl</kbd>+<kbd>K</kbd> and type what you want to do. The command palette
              reaches every tool.
            </li>
          </ol>
        </section>

        <section className="help-hub__section" aria-labelledby="help-hub-tutorials">
          <h3 id="help-hub-tutorials">Step-by-step tutorials by tool</h3>
          <ul className="help-hub__news">
            {TUTORIAL_GUIDES.map(guide => (
              <li key={guide.id}>
                <strong>{guide.tool}</strong>
                <span>
                  {onOpenDocs ? (
                    <button type="button" onClick={() => onOpenDocs(guide.id)}>
                      {guide.title} →
                    </button>
                  ) : (
                    guide.title
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="help-hub__section" aria-labelledby="help-hub-new">
          <h3 id="help-hub-new">What&apos;s new</h3>
          <ul className="help-hub__news">
            {WHATS_NEW.map(([title, body]) => (
              <li key={title}>
                <strong>{title}</strong>
                <span>{body}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="help-hub__section">
          <h3>Creator quest</h3>
          <p className="help-hub__docs">
            The first-cartridge checklist completes itself as you open a zone, change something,
            test it and export.
            {onResetQuest && (
              <>
                {' '}
                <button type="button" onClick={onResetQuest}>
                  Restart the checklist
                </button>
              </>
            )}
          </p>
        </section>

        {onOpenDocs && (
          <section className="help-hub__section">
            <h3>Go deeper</h3>
            <p className="help-hub__docs">
              The creator documentation covers the studio, the package format, PixoScript and
              SpritzCut.{' '}
              <button type="button" onClick={() => onOpenDocs()}>
                Open the docs →
              </button>
            </p>
          </section>
        )}
      </div>
    </Modal>
  );
}

HelpHub.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  onOpenTour: PropTypes.func,
  onOpenShortcuts: PropTypes.func,
  onOpenDocs: PropTypes.func,
  onResetQuest: PropTypes.func,
};
