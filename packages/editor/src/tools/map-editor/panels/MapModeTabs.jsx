/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – MapModeTabs
 * ---------------------------------------------------------------
 * Horizontal, keyboard-navigable tab strip (WAI-ARIA tablist) for
 * switching between all map-scoped systems (Tiles, Sprites, Objects,
 * Animated, Lights, Portals, Cells, Logic, Skybox).
 */

import PropTypes from 'prop-types';
import {
  ArrowLeftRight,
  Box,
  CloudSun,
  Grid3x3,
  Lightbulb,
  SlidersHorizontal,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import { Tooltip } from '@pixospritz/ui';
import './MapModeTabs.css';

const MODES = [
  { id: 'tiles', label: 'Tiles', Icon: Grid3x3, hint: 'Paint / erase / pick tiles' },
  { id: 'sprites', label: 'Sprites', Icon: User, hint: 'Place & wire actors and avatars' },
  { id: 'objects', label: 'Objects', Icon: Box, hint: 'Place props & edit behaviors' },
  { id: 'animatedTiles', label: 'Animated', Icon: Sparkles, hint: 'Place animated tile effects' },
  { id: 'lights', label: 'Lights', Icon: Lightbulb, hint: 'Place and tune scene lights' },
  {
    id: 'portals',
    label: 'Portals',
    Icon: ArrowLeftRight,
    hint: 'Place and link doorways between maps',
  },
  {
    id: 'attributes',
    label: 'Cells',
    Icon: SlidersHorizontal,
    hint: 'Per-cell walkability, geo & events',
  },
  { id: 'triggers', label: 'Logic', Icon: Zap, hint: 'Map scripts and triggers' },
  { id: 'skybox', label: 'Sky & Mode', Icon: CloudSun, hint: 'Map skybox shader and game mode' },
];

/**
 * Renders the MapModeTabs component.
 * @param {{ editorMode: string, onSelectMode: Function, cells?: Array<any>, sprites?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function MapModeTabs({
  editorMode,
  onSelectMode,
  cells = [],
  sprites = [],
  objects = [],
  animatedTiles = [],
  lights = [],
  portals = [],
  scriptCount = 0,
}) {
  const counts = {
    tiles: cells.length ? `${cells[0]?.length || 0}×${cells.length}` : '0',
    sprites: sprites.length,
    objects: objects.length,
    animatedTiles: animatedTiles.length,
    lights: lights.length,
    portals: portals.length,
    attributes: '—',
    triggers: scriptCount,
    skybox: '—',
  };

  const onKeyDown = (event, index) => {
    const count = MODES.length;
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    else if (/^[1-9]$/.test(event.key)) next = Number(event.key) - 1;
    if (next != null && MODES[next]) {
      event.preventDefault();
      onSelectMode(MODES[next].id);
    }
  };

  return (
    <div className="map-mode-tabs" role="tablist" aria-label="Map editor mode">
      {MODES.map((mode, index) => {
        const active = editorMode === mode.id;
        const count = counts[mode.id];
        const ModeIcon = mode.Icon;
        return (
          <Tooltip key={mode.id} text={mode.hint} shortcut={String(index + 1)} placement="bottom">
            <button
              type="button"
              role="tab"
              id={`map-mode-${mode.id}`}
              aria-selected={active}
              aria-controls="map-mode-panel"
              tabIndex={active ? 0 : -1}
              className={`map-mode-tabs__tab${active ? ' is-active' : ''}`}
              onClick={() => onSelectMode(mode.id)}
              onKeyDown={e => onKeyDown(e, index)}
              title={`${mode.hint} (${index + 1})`}
            >
              <span className="map-mode-tabs__glyph" aria-hidden="true">
                <ModeIcon size={13} />
              </span>
              <span className="map-mode-tabs__label">{mode.label}</span>
              <kbd className="map-mode-tabs__key" aria-hidden="true">
                {index + 1}
              </kbd>
              {count !== '—' && <span className="map-mode-tabs__count">{count}</span>}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

MapModeTabs.propTypes = {
  editorMode: PropTypes.string,
  onSelectMode: PropTypes.func,
  cells: PropTypes.array,
  sprites: PropTypes.array,
  objects: PropTypes.array,
  animatedTiles: PropTypes.array,
  lights: PropTypes.array,
  portals: PropTypes.array,
  scriptCount: PropTypes.number,
};

export default MapModeTabs;
