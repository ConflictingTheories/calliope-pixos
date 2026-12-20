/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useMemo, useState } from 'react';
import { Button, Input, InputNumber } from '@pixospritz/ui';
import {
  ARCH_PRESET_KEYS,
  DEFAULT_TRIANGLE,
  PRIMITIVE_PRESET_KEYS,
  SHAPE_PRESETS,
  buildParametricShape,
  deriveWalkPolyFromVertices,
  roundCoord,
} from '../geometry-editor/geometryPresets.js';
import { GeometryPreview } from '../geometry-editor/GeometryPreviews.jsx';
import { GeometryShapeThumb } from '../tile-editor/TileEditorPreviews.jsx';
import { InteractiveUvEditor } from './InteractiveUvEditor.jsx';
import { normalizeIdentifier } from './tilesetBundle.js';

const COMPASS_DIRS = [
  { key: 'N', bit: 1, row: 1, col: 2, label: 'N ↑' },
  { key: 'W', bit: 8, row: 2, col: 1, label: 'W ←' },
  { key: 'E', bit: 2, row: 2, col: 3, label: 'E →' },
  { key: 'S', bit: 4, row: 3, col: 2, label: 'S ↓' },
];

/**
 * Stage 1 — Geometry Bricks (Visual 3D Brick & Interactive UV Workbench).
 * @param {{
 *   bundle: import('./tilesetBundle.js').TilesetBundle,
 *   selectedGeometry: string,
 *   selectedTexture: string,
 *   onSelectGeometry: (name: string) => void,
 *   atlasImage: HTMLImageElement | null,
 *   onCreateTileForBrick: (geomName: string) => void,
 *   onError: (msg: string) => void,
 * }} props
 * @returns {JSX.Element}
 */
export function GeometryBricksTab({
  bundle,
  selectedGeometry,
  selectedTexture,
  onSelectGeometry,
  atlasImage,
  onCreateTileForBrick,
  onError,
}) {
  const [filter, setFilter] = useState('');
  const [newName, setNewName] = useState('');
  const [renameDraft, setRenameDraft] = useState(selectedGeometry || '');
  const [selectedTriangle, setSelectedTriangle] = useState(0);

  const [paramMode, setParamMode] = useState('box');
  const [widthX, setWidthX] = useState(1);
  const [depthY, setDepthY] = useState(1);
  const [heightZ, setHeightZ] = useState(1);
  const [baseZ, setBaseZ] = useState(0);
  const [steps, setSteps] = useState(4);

  const resolvedGeometry = bundle.resolvedGeometry;
  const shapeNames = useMemo(() => Object.keys(resolvedGeometry), [resolvedGeometry]);
  const filteredNames = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? shapeNames.filter(n => n.toLowerCase().includes(q)) : shapeNames;
  }, [shapeNames, filter]);

  const shape = selectedGeometry ? resolvedGeometry[selectedGeometry] : null;
  const origin = selectedGeometry ? bundle.getOrigin('geometry', selectedGeometry) : 'missing';
  const isInheritedOnly = origin === 'inherited';
  const impactTiles = useMemo(
    () => (selectedGeometry ? bundle.getImpactReport('geometry', selectedGeometry) : []),
    [bundle, selectedGeometry]
  );

  useEffect(() => {
    setRenameDraft(selectedGeometry || '');
    setSelectedTriangle(0);
  }, [selectedGeometry]);

  const ensureLocalAndEdit = (label, mutator) => {
    if (!selectedGeometry || !shape) return;
    bundle.updateGeometry(label, current => {
      const base = current[selectedGeometry]
        ? structuredClone(current[selectedGeometry])
        : structuredClone(shape);
      return { ...current, [selectedGeometry]: mutator(base) };
    });
  };

  const addBrick = (presetKey = null) => {
    const base = normalizeIdentifier(newName || presetKey || `BRICK_${shapeNames.length + 1}`);
    let name = base || 'BRICK';
    let idx = 2;
    while (name in resolvedGeometry) name = `${base}_${idx++}`;

    const preset = presetKey ? SHAPE_PRESETS[presetKey] : null;
    const nextShape = preset
      ? {
          vertices: structuredClone(preset.vertices),
          surfaces: structuredClone(preset.surfaces),
          type: preset.type ?? 15,
        }
      : {
          vertices: [DEFAULT_TRIANGLE.map(pt => [...pt])],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [0, 1],
            ],
          ],
          type: 15,
        };

    bundle.updateGeometry(`Add geometry "${name}"`, current => ({ ...current, [name]: nextShape }));
    onSelectGeometry(name);
    setNewName('');
    onError('');
  };

  const commitRename = () => {
    if (!selectedGeometry || isInheritedOnly) return;
    const res = bundle.renameGeometry(selectedGeometry, renameDraft);
    if (!res.ok) {
      onError(res.error || 'Could not rename geometry.');
      return;
    }
    onSelectGeometry(normalizeIdentifier(renameDraft));
    onError('');
  };

  const transformBrick = mode => {
    ensureLocalAndEdit(`Transform ${selectedGeometry} (${mode})`, s => {
      const vertices = (s.vertices || []).map(tri => {
        const mapped = tri.map(([x, y, z]) => {
          if (mode === 'rot90') return [roundCoord(1 - y), roundCoord(x), roundCoord(z)];
          if (mode === 'mirrorX') return [roundCoord(1 - x), roundCoord(y), roundCoord(z)];
          if (mode === 'mirrorY') return [roundCoord(x), roundCoord(1 - y), roundCoord(z)];
          if (mode === 'scaleZHalf') return [x, y, roundCoord(z * 0.5)];
          if (mode === 'shiftZUp') return [x, y, roundCoord(z + 0.25)];
          if (mode === 'shiftZDown') return [x, y, roundCoord(z - 0.25)];
          return [x, y, z];
        });
        return mode === 'mirrorX' || mode === 'mirrorY' || mode === 'flip'
          ? [mapped[0], mapped[2], mapped[1]]
          : mapped;
      });
      return { ...s, vertices };
    });
  };

  const projectUVs = mode => {
    ensureLocalAndEdit(`Project UVs (${mode}) on ${selectedGeometry}`, s => {
      if (mode === 'rot90' || mode === 'flipU') {
        const surfaces = (s.surfaces || []).map(tri =>
          (Array.isArray(tri) ? tri : []).map(([u, v]) =>
            mode === 'rot90'
              ? [roundCoord(1 - v), roundCoord(u)]
              : [roundCoord(1 - u), roundCoord(v)]
          )
        );
        return { ...s, surfaces };
      }
      const surfaces = (s.vertices || []).map(tri => {
        if (!Array.isArray(tri) || tri.length < 3) {
          return [
            [0, 0],
            [1, 0],
            [0, 1],
          ];
        }
        if (mode === 'planarTop') return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
        const [a, b, c] = tri;
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2];
        const vx = c[0] - a[0],
          vy = c[1] - a[1],
          vz = c[2] - a[2];
        const nx = Math.abs(uy * vz - uz * vy);
        const ny = Math.abs(uz * vx - ux * vz);
        const nz = Math.abs(ux * vy - uy * vx);
        if (nz >= nx && nz >= ny) return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
        if (nx >= ny) return tri.map(([, y, z]) => [roundCoord(y), roundCoord(1 - z)]);
        return tri.map(([x, , z]) => [roundCoord(x), roundCoord(1 - z)]);
      });
      return { ...s, surfaces };
    });
  };

  const mask = Number(shape?.type ?? 0) | 0;
  const uvPreviewTex =
    selectedTexture || Object.keys(bundle.resolvedTileset?.textures || {})[0] || '';

  return (
    <section className="px-ts-pane" aria-label="Geometry bricks workbench">
      {/* Left Sidebar: Visual Brick Library */}
      <aside className="px-ts-sidebar">
        <div className="px-ts-row">
          <Input
            placeholder="NEW_BRICK"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addBrick()}
            aria-label="New geometry brick name"
          />
          <Button size="small" variant="primary" onClick={() => addBrick()}>
            + Add
          </Button>
        </div>

        <details className="px-ts-card" open>
          <summary className="px-ts-card__title">Quick Shape Presets</summary>
          <div className="px-ts-row">
            {[...PRIMITIVE_PRESET_KEYS, ...ARCH_PRESET_KEYS].map(key => (
              <Button key={key} size="small" variant="ghost" onClick={() => addBrick(key)}>
                + {SHAPE_PRESETS[key].label}
              </Button>
            ))}
          </div>
        </details>

        <Input
          placeholder="Filter bricks…"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          aria-label="Filter geometry bricks"
        />

        <div className="px-ts-list">
          {filteredNames.map(name => {
            const itemOrigin = bundle.getOrigin('geometry', name);
            return (
              <button
                key={name}
                type="button"
                className={`px-ts-list-item${name === selectedGeometry ? ' is-selected' : ''}`}
                onClick={() => onSelectGeometry(name)}
              >
                <span className="px-ts-row">
                  <GeometryShapeThumb geometryData={resolvedGeometry} geometryName={name} />
                  <span>{name}</span>
                </span>
                <span className="px-ts-list-item__meta">
                  {itemOrigin === 'inherited' && (
                    <span className="px-ts-pill px-ts-pill--inherited">base</span>
                  )}
                  {itemOrigin === 'override' && (
                    <span className="px-ts-pill px-ts-pill--override">override</span>
                  )}
                </span>
              </button>
            );
          })}
          {filteredNames.length === 0 && <p className="px-ts-empty">No geometry bricks yet.</p>}
        </div>
      </aside>

      {/* Center Stage: Dominant 3D Brick Canvas + Parametric Kitbasher */}
      <div className="px-ts-stage">
        {shape ? (
          <>
            <div className="px-ts-row px-ts-row--between">
              <div className="px-ts-row">
                <strong>{selectedGeometry}</strong>
                {origin === 'inherited' && (
                  <span className="px-ts-pill px-ts-pill--inherited">Inherited from extends</span>
                )}
                {origin === 'override' && (
                  <span className="px-ts-pill px-ts-pill--override">Local Override</span>
                )}
                <span className="px-ts-pill">
                  {impactTiles.length} tile{impactTiles.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="px-ts-row">
                {origin === 'inherited' && (
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() => bundle.overrideInherited('geometry', selectedGeometry)}
                  >
                    Override Locally
                  </Button>
                )}
                {origin === 'override' && (
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => bundle.revertLocalOverride('geometry', selectedGeometry)}
                  >
                    Revert to Inherited
                  </Button>
                )}
                <Button
                  size="small"
                  variant="primary"
                  onClick={() => onCreateTileForBrick(selectedGeometry)}
                >
                  Use Brick in Tile Composer →
                </Button>
              </div>
            </div>

            <div className="px-ts-hero-stage">
              <GeometryPreview
                shape={shape}
                highlightedTriangle={selectedTriangle}
                onSelectTriangle={setSelectedTriangle}
                tilesetData={bundle.resolvedTileset}
                atlasImage={atlasImage}
              />
            </div>

            <div className="px-ts-card">
              <div className="px-ts-row px-ts-row--between">
                <h4 className="px-ts-card__title">Parametric Sculptor &amp; Transforms</h4>
                <Button
                  size="small"
                  variant="primary"
                  onClick={() => {
                    const built = buildParametricShape({
                      mode: paramMode,
                      widthX,
                      depthY,
                      heightZ,
                      baseZ,
                      steps,
                    });
                    ensureLocalAndEdit(`Build ${paramMode} for ${selectedGeometry}`, s => ({
                      ...s,
                      ...built,
                    }));
                  }}
                >
                  Apply Shape
                </Button>
              </div>
              <div className="px-ts-row">
                <label className="px-ts-field">
                  <span>Profile</span>
                  <select
                    className="ps-input"
                    value={paramMode}
                    onChange={e => setParamMode(e.target.value)}
                    aria-label="Parametric shape mode"
                  >
                    <option value="box">Box / Platform</option>
                    <option value="ramp_n">Ramp (North)</option>
                    <option value="ramp_s">Ramp (South)</option>
                    <option value="ramp_e">Ramp (East)</option>
                    <option value="ramp_w">Ramp (West)</option>
                    <option value="steps">Steps / Stairs</option>
                  </select>
                </label>
                <label className="px-ts-field">
                  <span>X: {widthX.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={widthX}
                    onChange={e => setWidthX(Number(e.target.value))}
                  />
                </label>
                <label className="px-ts-field">
                  <span>Y: {depthY.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={depthY}
                    onChange={e => setDepthY(Number(e.target.value))}
                  />
                </label>
                <label className="px-ts-field">
                  <span>H: {heightZ.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.05}
                    value={heightZ}
                    onChange={e => setHeightZ(Number(e.target.value))}
                  />
                </label>
                <label className="px-ts-field">
                  <span>Base Z: {baseZ.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={baseZ}
                    onChange={e => setBaseZ(Number(e.target.value))}
                  />
                </label>
                {paramMode === 'steps' && (
                  <label className="px-ts-field">
                    <span>Steps: {steps}</span>
                    <input
                      type="range"
                      min={2}
                      max={6}
                      step={1}
                      value={steps}
                      onChange={e => setSteps(Number(e.target.value))}
                    />
                  </label>
                )}
              </div>
              <div className="px-ts-row">
                <Button size="small" variant="ghost" onClick={() => transformBrick('rot90')}>
                  Rot 90° Z
                </Button>
                <Button size="small" variant="ghost" onClick={() => transformBrick('mirrorX')}>
                  Mirror X
                </Button>
                <Button size="small" variant="ghost" onClick={() => transformBrick('mirrorY')}>
                  Mirror Y
                </Button>
                <Button size="small" variant="ghost" onClick={() => transformBrick('scaleZHalf')}>
                  Z ×0.5
                </Button>
                <Button size="small" variant="ghost" onClick={() => transformBrick('shiftZUp')}>
                  Z +0.25
                </Button>
                <Button size="small" variant="ghost" onClick={() => transformBrick('shiftZDown')}>
                  Z −0.25
                </Button>
              </div>
            </div>
          </>
        ) : (
          <p className="px-ts-empty">Select or create a geometry brick to begin.</p>
        )}
      </div>

      {/* Right Inspector: Interactive Graphical UV Editor, Walkability Compass, Identity */}
      <aside className="px-ts-inspector">
        {shape ? (
          <>
            <div className="px-ts-card">
              <h4 className="px-ts-card__title">
                Graphical UV Editor (Tri #{selectedTriangle + 1})
              </h4>
              <InteractiveUvEditor
                surfaces={shape.surfaces || []}
                highlightedTriangle={selectedTriangle}
                atlasImage={atlasImage}
                tilesetData={bundle.resolvedTileset}
                previewTexture={uvPreviewTex}
                onChangeSurfaces={nextSurfaces =>
                  ensureLocalAndEdit(`Edit UV on ${selectedGeometry}`, s => ({
                    ...s,
                    surfaces: nextSurfaces,
                  }))
                }
                onProject={projectUVs}
              />
            </div>

            <div className="px-ts-card">
              <div className="px-ts-row px-ts-row--between">
                <h4 className="px-ts-card__title">Walkability Compass</h4>
                <div className="px-ts-row">
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() =>
                      ensureLocalAndEdit(`Set ${selectedGeometry} walkable`, s => ({
                        ...s,
                        type: 15,
                      }))
                    }
                  >
                    All
                  </Button>
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() =>
                      ensureLocalAndEdit(`Set ${selectedGeometry} solid`, s => ({ ...s, type: 0 }))
                    }
                  >
                    Solid
                  </Button>
                </div>
              </div>
              <div className="px-ts-compass" role="group" aria-label="Directional walkability">
                {COMPASS_DIRS.map(dir => {
                  const active = (mask & dir.bit) !== 0;
                  return (
                    <button
                      key={dir.key}
                      type="button"
                      style={{ gridRow: dir.row, gridColumn: dir.col }}
                      className={`px-ts-compass__btn${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() =>
                        ensureLocalAndEdit(`Toggle ${dir.key} walkability`, s => ({
                          ...s,
                          type: active ? mask & ~dir.bit : mask | dir.bit,
                        }))
                      }
                    >
                      {dir.label}
                    </button>
                  );
                })}
                <div className="px-ts-compass__center" style={{ gridRow: 2, gridColumn: 2 }}>
                  {mask === 15 ? 'OPEN' : mask === 0 ? 'SOLID' : mask}
                </div>
              </div>
              <div className="px-ts-row px-ts-row--between">
                <span className="px-ts-studio__subtitle">
                  walkPoly:{' '}
                  {Array.isArray(shape.walkPoly) ? `${shape.walkPoly.length} tri` : 'auto'}
                </span>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => {
                    const derived = deriveWalkPolyFromVertices(shape.vertices || []);
                    if (derived.length > 0) {
                      ensureLocalAndEdit(`Derive walkPoly for ${selectedGeometry}`, s => ({
                        ...s,
                        walkPoly: derived,
                      }));
                    }
                  }}
                >
                  Auto WalkPoly
                </Button>
              </div>
            </div>

            <div className="px-ts-card">
              <h4 className="px-ts-card__title">Sprite Height Profile &amp; Cliff Edges</h4>
              <label className="px-ts-field">
                <span>Walk Height Interpolation</span>
                <select
                  className="ps-input"
                  aria-label="Sprite height profile mode"
                  value={shape.heightProfile?.mode || 'auto'}
                  onChange={e => {
                    const nextMode = e.target.value;
                    ensureLocalAndEdit(`Set heightProfile (${nextMode})`, s => {
                      const copy = { ...s };
                      if (nextMode === 'auto') {
                        delete copy.heightProfile;
                      } else {
                        copy.heightProfile = {
                          mode: nextMode,
                          dir: s.heightProfile?.dir || 'N',
                          minZ: s.heightProfile?.minZ ?? 0,
                          maxZ:
                            nextMode === 'constant'
                              ? (s.heightProfile?.minZ ?? 0)
                              : (s.heightProfile?.maxZ ?? 1),
                        };
                      }
                      return copy;
                    });
                  }}
                >
                  <option value="auto">Auto (from top faces)</option>
                  <option value="constant">Constant (flat height)</option>
                  <option value="linear">Linear Stairs</option>
                  <option value="ramp">Smooth Ramp</option>
                </select>
              </label>

              {(shape.heightProfile?.mode === 'linear' || shape.heightProfile?.mode === 'ramp') && (
                <div className="px-ts-row">
                  <label className="px-ts-field">
                    <span>Climb Dir</span>
                    <select
                      className="ps-input"
                      aria-label="Height profile climb direction"
                      value={shape.heightProfile?.dir || 'N'}
                      onChange={e =>
                        ensureLocalAndEdit(`Set climb dir ${e.target.value}`, s => ({
                          ...s,
                          heightProfile: { ...(s.heightProfile || {}), dir: e.target.value },
                        }))
                      }
                    >
                      <option value="N">North (+Y)</option>
                      <option value="S">South (−Y)</option>
                      <option value="E">East (+X)</option>
                      <option value="W">West (−X)</option>
                    </select>
                  </label>
                  <label className="px-ts-field">
                    <span>Min Z</span>
                    <InputNumber
                      step={0.25}
                      value={shape.heightProfile?.minZ ?? 0}
                      onChange={val =>
                        ensureLocalAndEdit('Set heightProfile minZ', s => ({
                          ...s,
                          heightProfile: { ...(s.heightProfile || {}), minZ: val },
                        }))
                      }
                    />
                  </label>
                  <label className="px-ts-field">
                    <span>Max Z</span>
                    <InputNumber
                      step={0.25}
                      value={shape.heightProfile?.maxZ ?? 1}
                      onChange={val =>
                        ensureLocalAndEdit('Set heightProfile maxZ', s => ({
                          ...s,
                          heightProfile: { ...(s.heightProfile || {}), maxZ: val },
                        }))
                      }
                    />
                  </label>
                </div>
              )}

              <div className="px-ts-row px-ts-row--between">
                <span className="px-ts-studio__subtitle">Cliff Skirt Edges</span>
                <div className="px-ts-row">
                  {['auto', 'all', 'none'].map(mode => (
                    <Button
                      key={mode}
                      size="small"
                      variant={(shape.cliffEdges ?? 'auto') === mode ? 'primary' : 'ghost'}
                      onClick={() =>
                        ensureLocalAndEdit(`Set cliffEdges ${mode}`, s => ({
                          ...s,
                          cliffEdges: mode,
                        }))
                      }
                    >
                      {mode}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="px-ts-row" role="group" aria-label="Per-edge cliff skirt toggles">
                {['N', 'S', 'E', 'W'].map(side => {
                  const cfg = shape.cliffEdges;
                  const enabled =
                    cfg === 'none'
                      ? false
                      : cfg && typeof cfg === 'object'
                        ? cfg[side] !== false
                        : true;
                  return (
                    <Button
                      key={side}
                      size="small"
                      variant={enabled ? 'secondary' : 'ghost'}
                      onClick={() =>
                        ensureLocalAndEdit(`Toggle cliff edge ${side}`, s => {
                          const base =
                            s.cliffEdges && typeof s.cliffEdges === 'object'
                              ? { N: true, S: true, E: true, W: true, ...s.cliffEdges }
                              : {
                                  N: s.cliffEdges !== 'none',
                                  S: s.cliffEdges !== 'none',
                                  E: s.cliffEdges !== 'none',
                                  W: s.cliffEdges !== 'none',
                                };
                          base[side] = !enabled;
                          return { ...s, cliffEdges: base };
                        })
                      }
                    >
                      {side}: {enabled ? 'On' : 'Off'}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="px-ts-card">
              <h4 className="px-ts-card__title">Brick Identity</h4>
              <div className="px-ts-row">
                <Input
                  value={renameDraft}
                  disabled={isInheritedOnly}
                  onChange={e => setRenameDraft(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && commitRename()}
                  aria-label="Geometry brick name"
                />
                <Button
                  size="small"
                  variant="secondary"
                  disabled={
                    isInheritedOnly || normalizeIdentifier(renameDraft) === selectedGeometry
                  }
                  onClick={commitRename}
                >
                  Rename
                </Button>
              </div>
              {!isInheritedOnly && (
                <div className="px-ts-row">
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => {
                      let next = `${selectedGeometry}_COPY`;
                      let i = 2;
                      while (next in resolvedGeometry) next = `${selectedGeometry}_COPY_${i++}`;
                      bundle.updateGeometry(
                        `Duplicate geometry "${selectedGeometry}"`,
                        current => ({
                          ...current,
                          [next]: structuredClone(shape),
                        })
                      );
                      onSelectGeometry(next);
                    }}
                  >
                    Duplicate
                  </Button>
                  <Button
                    size="small"
                    variant="danger"
                    onClick={() => {
                      bundle.updateGeometry(`Delete geometry "${selectedGeometry}"`, current => {
                        const copy = { ...current };
                        delete copy[selectedGeometry];
                        return copy;
                      });
                      const remaining = shapeNames.filter(n => n !== selectedGeometry);
                      onSelectGeometry(remaining[0] || '');
                    }}
                  >
                    Delete
                  </Button>
                </div>
              )}
            </div>

            <details className="px-ts-card">
              <summary className="px-ts-card__title">
                Advanced: Triangle Vertices ({shape.vertices?.length || 0})
              </summary>
              <div className="px-ts-row">
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() =>
                    ensureLocalAndEdit(`Add triangle to ${selectedGeometry}`, s => ({
                      ...s,
                      vertices: [...(s.vertices || []), DEFAULT_TRIANGLE.map(pt => [...pt])],
                      surfaces: [
                        ...(s.surfaces || []),
                        [
                          [0, 0],
                          [1, 0],
                          [0, 1],
                        ],
                      ],
                    }))
                  }
                >
                  + Add Triangle
                </Button>
              </div>
              {shape.vertices?.[selectedTriangle]?.map((pt, vi) => (
                <div key={vi} className="px-ts-row">
                  <span>V{vi + 1}</span>
                  {['X', 'Y', 'Z'].map((axis, ai) => (
                    <InputNumber
                      key={axis}
                      step={0.05}
                      aria-label={`Vertex ${vi + 1} ${axis}`}
                      value={pt[ai] ?? 0}
                      onChange={val =>
                        ensureLocalAndEdit(`Edit vertex ${vi + 1} ${axis}`, s => {
                          const verts = structuredClone(s.vertices || []);
                          if (verts[selectedTriangle]?.[vi]) verts[selectedTriangle][vi][ai] = val;
                          return { ...s, vertices: verts };
                        })
                      }
                    />
                  ))}
                </div>
              ))}
            </details>
          </>
        ) : null}
      </aside>
    </section>
  );
}
