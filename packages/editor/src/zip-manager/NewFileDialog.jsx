/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – NewFileDialog
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Visual asset creation & import dialog supporting every PixoSpritz
 * asset type (maps + sidecars, sprites, tilesets, scripts, cutscenes,
 * modes, shaders, menus, RPG database, VFX, data, and binary imports).
 */

import { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  Boxes,
  Clapperboard,
  Database,
  Drama,
  FileCode2,
  FileJson,
  FileText,
  ListOrdered,
  Map as MapIcon,
  Palette,
  Sparkles,
  Upload,
  UserPlus,
  Wand2,
} from 'lucide-react';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { SelectPicker } from '@pixospritz/ui/studio';
import './NewFileDialog.css';

const TEMPLATES = [
  {
    value: 'map',
    shortLabel: 'Map / Zone',
    label: 'Map / Zone (map.json + cells + heights)',
    Icon: MapIcon,
    desc: '3D playable zone with cells & heights',
    placeholder: 'village_square',
    defaultFolder: 'maps/',
    ext: '.json',
    build: rawName => {
      const slug =
        rawName
          .replace(/^maps\//i, '')
          .replace(/\/map\.json$/i, '')
          .replace(/\.json$/i, '')
          .replace(/[^a-z0-9_-]/gi, '_') || 'new_map';
      const rows = Array.from({ length: 10 }, () => Array(10).fill(0));
      const cells = Array.from({ length: 10 }, () => Array(10).fill('floor'));
      return {
        primaryPath: `maps/${slug}/map.json`,
        content: JSON.stringify(
          {
            name: slug,
            bounds: [0, 0, 10, 10],
            mode: 'explore',
            tileset: 'default',
            sprites: [],
            lights: [],
            portals: [],
          },
          null,
          2
        ),
        extraFiles: [
          { path: `maps/${slug}/cells.json`, content: JSON.stringify(cells) },
          { path: `maps/${slug}/heights.json`, content: JSON.stringify(rows) },
        ],
        manifestPatch: m => ({
          maps: [...new Set([...(m?.maps || []), slug])],
        }),
      };
    },
  },
  {
    value: 'npc',
    shortLabel: 'NPC Character',
    label: 'NPC Character (sprite + talk script)',
    Icon: UserPlus,
    desc: 'Sprite + talk script wired together',
    placeholder: 'lantern_keeper',
    defaultFolder: 'sprites/npc/',
    ext: '.json',
    build: rawName => {
      const slug =
        rawName
          .replace(/^sprites\/(?:npc\/)?/i, '')
          .replace(/\.json$/i, '')
          .replace(/[^a-z0-9_-]/gi, '_') || 'villager';
      const displayName = slug
        .split(/[_-]+/)
        .filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      const cols = Array.from({ length: 4 }, (_, i) => i * 96);
      const dirs = {
        S: cols.map(x => [x, 0]),
        W: cols.map(x => [x, 128]),
        E: cols.map(x => [x, 256]),
        N: cols.map(x => [x, 384]),
      };
      const scriptPath = `scripts/sprite/${slug}_talk.pxs`;
      return {
        primaryPath: `sprites/npc/${slug}.json`,
        content: JSON.stringify(
          {
            type: 'npc',
            name: displayName,
            src: `sprites/npc/${slug}.png`,
            sheetSize: [384, 512],
            tileSize: [96, 128],
            worldSize: [1.2, 1.6],
            defaultAnimation: 'idle',
            billboard: true,
            anchor: [0.5, 0.92],
            interactScript: scriptPath,
            directions: dirs,
            frames: { ...dirs, SE: dirs.S, SW: dirs.S, NE: dirs.N, NW: dirs.N },
            animations: {
              idle: { frames: [0, 1], speed: 4, loop: true },
              walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
            },
          },
          null,
          2
        ),
        extraFiles: [
          {
            path: scriptPath,
            content: `-- ${displayName} dialogue script\npixos.show_dialogue("${displayName}", "Hello, traveler! Welcome to our world.")\n`,
          },
        ],
        manifestPatch: m => ({
          sprites: [...new Set([...(m?.sprites || []), `npc/${slug}`])],
          scripts: [...new Set([...(m?.scripts || []), scriptPath])],
        }),
      };
    },
  },
  {
    value: 'sprite',
    shortLabel: 'Sprite',
    label: 'Sprite Definition (.json)',
    Icon: Palette,
    desc: 'Animated character or object sprite',
    placeholder: 'sprites/hero.json',
    defaultFolder: 'sprites/',
    ext: '.json',
    build: rawName => {
      const id =
        rawName
          .split('/')
          .pop()
          .replace(/\.json$/i, '') || 'hero';
      const cols = Array.from({ length: 4 }, (_, i) => i * 96);
      const dirs = {
        S: cols.map(x => [x, 0]),
        W: cols.map(x => [x, 128]),
        E: cols.map(x => [x, 256]),
        N: cols.map(x => [x, 384]),
      };
      return {
        primaryPath: `sprites/${id}.json`,
        content: JSON.stringify(
          {
            type: 'npc',
            src: `sprites/${id}.png`,
            sheetSize: [384, 512],
            tileSize: [96, 128],
            worldSize: [1.2, 1.6],
            defaultAnimation: 'idle',
            billboard: true,
            anchor: [0.5, 0.92],
            directions: dirs,
            frames: { ...dirs, SE: dirs.S, SW: dirs.S, NE: dirs.N, NW: dirs.N },
            animations: {
              idle: { frames: [0, 1], speed: 4, loop: true },
              walk: { frames: [0, 1, 2, 3], speed: 8, loop: true },
              attack: { frames: [2, 3], speed: 10, loop: false },
            },
          },
          null,
          2
        ),
        manifestPatch: m => ({
          sprites: [...new Set([...(m?.sprites || []), id])],
        }),
      };
    },
  },
  {
    value: 'tileset',
    shortLabel: 'Tileset',
    label: 'Tileset Studio (tileset.json + tiles + geometry)',
    Icon: Boxes,
    desc: '3D block atlas, tiles & geometry',
    placeholder: 'dungeon',
    defaultFolder: 'tilesets/',
    ext: '.json',
    build: rawName => {
      const slug =
        rawName
          .replace(/^tilesets\//i, '')
          .replace(/\/tileset\.json$/i, '')
          .replace(/\.json$/i, '')
          .replace(/[^a-z0-9_-]/gi, '_') || 'new_tileset';
      return {
        primaryPath: `tilesets/${slug}/tileset.json`,
        content: JSON.stringify(
          {
            name: slug,
            src: `textures/${slug}.png`,
            tileSize: 32,
            sheetSize: [256, 256],
            textures: { floor: [0, 0], wall: [1, 0] },
          },
          null,
          2
        ),
        extraFiles: [
          {
            path: `tilesets/${slug}/tiles.json`,
            content: JSON.stringify(
              { floor: ['flat', 'floor', 0], wall: ['cube', 'wall', 0] },
              null,
              2
            ),
          },
          {
            path: `tilesets/${slug}/geometry.json`,
            content: JSON.stringify(
              {
                flat: {
                  type: 0,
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
                cube: {
                  type: 0,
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
                    [
                      [0, 0, 0],
                      [1, 0, 0],
                      [1, 0, 1],
                    ],
                    [
                      [0, 0, 0],
                      [1, 0, 1],
                      [0, 0, 1],
                    ],
                    [
                      [1, 0, 0],
                      [1, 1, 0],
                      [1, 1, 1],
                    ],
                    [
                      [1, 0, 0],
                      [1, 1, 1],
                      [1, 0, 1],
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
              null,
              2
            ),
          },
        ],
        manifestPatch: m => ({
          tilesets: [...new Set([...(m?.tilesets || []), slug])],
        }),
      };
    },
  },
  {
    value: 'pxs',
    shortLabel: 'PixoScript',
    label: 'PixoScript (.pxs)',
    Icon: FileCode2,
    desc: 'Lua-inspired gameplay script',
    placeholder: 'scripts/my_script.pxs',
    defaultFolder: 'scripts/',
    ext: '.pxs',
    build: () => '-- New PixoScript\n\nfunction onStart()\n  pixos.log("Script started")\nend\n',
  },
  {
    value: 'pxc',
    shortLabel: 'Cutscene',
    label: 'Cutscene (.pxc)',
    Icon: Clapperboard,
    desc: 'SpritzCut dialogue & stage timeline',
    placeholder: 'cutscenes/intro.pxc',
    defaultFolder: 'cutscenes/',
    ext: '.pxc',
    build: () =>
      '# SpritzCut Cutscene\n@backdrop textures/backdrop.png\nHERO: [expression=neutral] The journey begins...\nwaitInput\n@end\n',
  },
  {
    value: 'mode',
    shortLabel: 'Game Mode',
    label: 'Game Mode (mode.json + setup + update + teardown)',
    Icon: Drama,
    desc: 'Setup, update & teardown loop for a mode',
    placeholder: 'battle',
    defaultFolder: 'modes/',
    ext: '.pxs',
    build: rawName => {
      const slug =
        rawName
          .replace(/^modes\//i, '')
          .replace(/\/.*$/, '')
          .replace(/[^a-z0-9_-]/gi, '_') || 'new_mode';
      return {
        primaryPath: `modes/${slug}/setup.pxs`,
        content: `-- ${slug} mode setup\npixos.log("${slug} mode initialized")\n`,
        extraFiles: [
          {
            path: `modes/${slug}/update.pxs`,
            content: `-- ${slug} per-frame update\n`,
          },
          {
            path: `modes/${slug}/teardown.pxs`,
            content: `-- ${slug} mode teardown (optional)\n`,
          },
          {
            path: `modes/${slug}/mode.json`,
            content: JSON.stringify(
              {
                name: slug,
                picker: true,
                setup: 'setup.pxs',
                update: 'update.pxs',
                teardown: 'teardown.pxs',
                mappings: {},
              },
              null,
              2
            ),
          },
        ],
        manifestPatch: m => ({
          modes: [...new Set([...(m?.modes || []), slug])],
        }),
      };
    },
  },
  {
    value: 'shader',
    shortLabel: 'Shader',
    label: 'Shader (.pxsl)',
    Icon: Wand2,
    desc: 'Custom WebGL fragment shader',
    placeholder: 'shaders/custom.pxsl',
    defaultFolder: 'shaders/',
    ext: '.pxsl',
    build: () =>
      'precision mediump float;\nvarying vec2 vTexCoord;\nuniform sampler2D uSampler;\nuniform float uTime;\nvoid main() {\n  gl_FragColor = texture2D(uSampler, vTexCoord);\n}\n',
  },
  {
    value: 'menu',
    shortLabel: 'Menu',
    label: 'Menus Document (menus.json)',
    Icon: ListOrdered,
    desc: 'UI menu screens & actions',
    placeholder: 'menus.json',
    defaultFolder: '',
    ext: '.json',
    build: () =>
      JSON.stringify(
        {
          menus: {
            'main-menu': {
              title: 'Main Menu',
              items: [
                { id: 'new-game', label: 'New Game', action: 'new_game' },
                { id: 'options', label: 'Options', action: 'open_options' },
              ],
            },
          },
        },
        null,
        2
      ),
  },
  {
    value: 'rpg_db',
    shortLabel: 'RPG DB',
    label: 'RPG Database (data/*.json)',
    Icon: Database,
    desc: 'Classes, skills, items, or stages',
    placeholder: 'data/classes.json',
    defaultFolder: 'data/',
    ext: '.json',
    build: () => JSON.stringify([], null, 2),
  },
  {
    value: 'vfx',
    shortLabel: 'VFX Skill',
    label: 'VFX Skill (.vfx.json)',
    Icon: Sparkles,
    desc: 'Skill particle & timing definition',
    placeholder: 'vfx/crimson_flame.vfx.json',
    defaultFolder: 'vfx/',
    ext: '.vfx.json',
    build: rawName =>
      JSON.stringify(
        {
          id:
            rawName
              .split('/')
              .pop()
              .replace(/\.vfx\.json$/i, '') || 'new_vfx',
          durationMs: 900,
          tracks: [],
        },
        null,
        2
      ),
  },
  {
    value: 'json',
    shortLabel: 'JSON Data',
    label: 'Data (.json)',
    Icon: FileJson,
    desc: 'Structured JSON data file',
    placeholder: 'data/config.json',
    defaultFolder: 'data/',
    ext: '.json',
    build: () => '{\n}\n',
  },
  {
    value: 'txt',
    shortLabel: 'Text',
    label: 'Text (.txt)',
    Icon: FileText,
    desc: 'Plain text or notes file',
    placeholder: 'notes.txt',
    defaultFolder: '',
    ext: '.txt',
    build: () => '',
  },
];

const TEMPLATE_GROUPS = [
  { id: 'world', label: 'World', values: ['map', 'npc'] },
  { id: 'story', label: 'Story & RPG', values: ['pxc', 'rpg_db', 'mode', 'menu'] },
  { id: 'craft', label: 'Art & Craft', values: ['sprite', 'tileset', 'vfx'] },
  { id: 'code', label: 'Logic & Systems', values: ['pxs', 'shader', 'json', 'txt'] },
];

const BINARY_FOLDERS = [
  { value: 'textures/', label: 'textures/ (Images, Backdrops, Atlases)' },
  { value: 'sprites/', label: 'sprites/ (Sprite Sheets)' },
  { value: 'audio/', label: 'audio/ (Music & SFX)' },
  { value: 'models/', label: 'models/ (OBJ, MTL, GLTF, GLB)' },
];

/**
 * Renders the NewFileDialog component.
 * @param {{ open: boolean, onClose: Function, onCreate: Function, onImportFiles: Function, initialTemplate?: string }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function NewFileDialog({ open, onClose, onCreate, onImportFiles, initialTemplate = 'pxs' }) {
  const [template, setTemplate] = useState(initialTemplate);

  useEffect(() => {
    if (open && initialTemplate) {
      setTemplate(initialTemplate);
    }
  }, [open, initialTemplate]);
  const [name, setName] = useState('');
  const [importFolder, setImportFolder] = useState('textures/');
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);

  const selected = TEMPLATES.find(t => t.value === template) || TEMPLATES[0];

  const handleCreate = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a file or asset name.');
      return;
    }
    const built = selected.build(trimmed);
    if (built && typeof built === 'object' && built.primaryPath) {
      setError(null);
      onCreate(
        built.primaryPath,
        built.content,
        built.extraFiles || [],
        built.manifestPatch || null
      );
      setName('');
      onClose();
      return;
    }
    let finalName = trimmed;
    if (!finalName.includes('/') && selected.defaultFolder) {
      finalName = `${selected.defaultFolder}${finalName}`;
    }
    if (!finalName.toLowerCase().endsWith(selected.ext)) {
      finalName += selected.ext;
    }
    const manifestPatch =
      selected.value === 'shader'
        ? m => ({ shaders: [...new Set([...(m?.shaders || []), finalName])] })
        : selected.value === 'pxs'
          ? m => ({ scripts: [...new Set([...(m?.scripts || []), finalName])] })
          : selected.value === 'pxc'
            ? m => ({ cutscenes: [...new Set([...(m?.cutscenes || []), finalName])] })
            : null;
    setError(null);
    onCreate(finalName, built, [], manifestPatch);
    setName('');
    onClose();
  };

  const handleBinaryImport = async e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    if (onImportFiles) {
      await onImportFiles(files, importFolder);
      onClose();
    }
  };

  if (!open) return null;

  return (
    <Modal
      title="Add or Create Asset"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 580px)' }}
      footer={
        <div className="new-file-dialog__footer">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleCreate}>
            Create asset
          </Button>
        </div>
      }
    >
      <div className="new-file-dialog">
        <div className="new-file-dialog__field">
          <span className="new-file-dialog__label">Asset Type</span>
          <div className="new-file-dialog__groups" role="radiogroup" aria-label="Asset Type">
            {TEMPLATE_GROUPS.map(group => {
              const groupItems = group.values
                .map(val => TEMPLATES.find(t => t.value === val))
                .filter(Boolean);
              return (
                <div key={group.id} className="new-file-dialog__group">
                  <span className="new-file-dialog__group-heading">{group.label}</span>
                  <div className="new-file-dialog__grid">
                    {groupItems.map(t => {
                      const Icon = t.Icon;
                      const active = t.value === template;
                      return (
                        <button
                          key={t.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`new-file-dialog__type-card${active ? ' is-selected' : ''}`}
                          onClick={() => {
                            setTemplate(t.value);
                            setError(null);
                          }}
                        >
                          <Icon
                            size={16}
                            className="new-file-dialog__type-icon"
                            aria-hidden="true"
                          />
                          <span className="new-file-dialog__type-text">
                            <strong>{t.shortLabel}</strong>
                            <small>{t.desc}</small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <Field label="Name or Path" htmlFor="new-file-name" style={{ marginBottom: 0 }}>
          <Input
            id="new-file-name"
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') handleCreate();
            }}
            error={Boolean(error)}
            placeholder={selected.placeholder}
          />
        </Field>
        {error && (
          <p className="new-file-dialog__error" role="alert">
            {error}
          </p>
        )}
        <p className="new-file-dialog__hint">
          Maps, NPCs, modes, and tilesets automatically scaffold their required sidecar files and
          register in <code>manifest.json</code>.
        </p>

        {onImportFiles && (
          <div className="new-file-dialog__import-box">
            <span className="new-file-dialog__label">Or Import Binary Asset</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <SelectPicker
                value={importFolder}
                onChange={setImportFolder}
                data={BINARY_FOLDERS}
                style={{ flex: 1 }}
              />
              <Button variant="ghost" onClick={() => fileInputRef.current?.click()}>
                <Upload size={13} aria-hidden="true" />
                Choose file…
              </Button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.gif,.jpg,.jpeg,.bmp,.webp,.wav,.mp3,.ogg,.obj,.mtl,.gltf,.glb"
              hidden
              onChange={handleBinaryImport}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}

NewFileDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  onCreate: PropTypes.func,
  onImportFiles: PropTypes.func,
  initialTemplate: PropTypes.string,
};

export default NewFileDialog;
