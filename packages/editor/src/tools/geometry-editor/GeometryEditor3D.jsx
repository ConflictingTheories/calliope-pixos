import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, InputNumber, ShellInspectorPortal } from '@pixospritz/ui';
import TilesetSiblingSwitcher from '../../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useToast } from '../../shared/components/Toast.jsx';
import {
  ARCH_PRESET_KEYS,
  DEFAULT_TRIANGLE,
  GEOMETRY_TYPE_OPTIONS,
  PRIMITIVE_PRESET_KEYS,
  SHAPE_PRESETS,
  WALKABILITY_BITS,
  buildParametricShape,
  deriveWalkPolyFromVertices,
  formatTriSummary,
  roundCoord,
} from './geometryPresets.js';
import { GeometryPreview, UvMapPreview } from './GeometryPreviews.jsx';
import { ParametricShapeBuilder } from './ParametricShapeBuilder.jsx';
import './GeometryEditor3D.css';

export { buildParametricShape, deriveWalkPolyFromVertices };

/**
 * Edit the package geometry JSON while previewing its triangles in 3D.
 * @param {{ content: string, documentPath?: string, tilesetData?: Record<string, any>, atlasSrc?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function GeometryEditor3D({
  content,
  documentPath = null,
  tilesetData = null,
  atlasSrc = null,
  onSave,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
}) {
  const toast = useToast();
  const [atlasImage, setAtlasImage] = useState(null);
  useEffect(() => {
    if (!atlasSrc) {
      setAtlasImage(null);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setAtlasImage(img);
    };
    img.src = atlasSrc;
    return () => {
      cancelled = true;
    };
  }, [atlasSrc]);
  const [geometry, setGeometry] = useState({});
  const [wrapperMeta, setWrapperMeta] = useState(null);
  const [historyState, setHistoryState] = useState({ entries: [], index: -1 });
  const history = historyState.entries;
  const historyIndex = historyState.index;
  const [selectedName, setSelectedName] = useState('');
  const [selectedTriangle, setSelectedTriangle] = useState(0);
  const [shapeFilter, setShapeFilter] = useState('');
  const [newShapeName, setNewShapeName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [surfacesText, setSurfacesText] = useState('[]');
  const [walkPolyText, setWalkPolyText] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const rootRef = useRef(null);
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;

  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      const isWrapped =
        parsed &&
        typeof parsed === 'object' &&
        parsed.geometry &&
        typeof parsed.geometry === 'object' &&
        !Array.isArray(parsed.geometry);
      const source = isWrapped ? parsed.geometry : parsed;
      if (isWrapped) {
        const rest = { ...parsed };
        delete rest.geometry;
        setWrapperMeta(rest);
      } else {
        setWrapperMeta(null);
      }
      geometryRef.current = source;
      setGeometry(source);
      setHistoryState({ entries: [structuredClone(source)], index: 0 });
      setSelectedName(Object.keys(source)[0] || '');
      setSelectedTriangle(0);
      setError('');
      setDirty(false);
    } catch (cause) {
      setError(`Invalid geometry JSON: ${cause.message}`);
      geometryRef.current = {};
      setGeometry({});
      setWrapperMeta(null);
      setHistoryState({ entries: [], index: -1 });
      setSelectedName('');
    }
  }, [content]);

  const commitGeometry = useCallback(updater => {
    const next = typeof updater === 'function' ? updater(geometryRef.current) : updater;
    geometryRef.current = next;
    setGeometry(next);
    setHistoryState(prev => {
      const trimmed = prev.entries.slice(0, prev.index + 1);
      const updated = [...trimmed, structuredClone(next)].slice(-40);
      return { entries: updated, index: updated.length - 1 };
    });
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    const snapshot = structuredClone(history[nextIdx]);
    geometryRef.current = snapshot;
    setGeometry(snapshot);
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    const snapshot = structuredClone(history[nextIdx]);
    geometryRef.current = snapshot;
    setGeometry(snapshot);
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  const undoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, historyIndex) }, (_, i) => ({
        id: `geo_u_${historyIndex - i}`,
        label: `Geometry edit #${historyIndex - i}`,
      })),
    [historyIndex]
  );
  const redoEntries = useMemo(
    () =>
      Array.from({ length: Math.max(0, history.length - 1 - historyIndex) }, (_, i) => ({
        id: `geo_r_${historyIndex + 1 + i}`,
        label: `Geometry edit #${historyIndex + 1 + i}`,
      })),
    [history.length, historyIndex]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: '3D Geometry',
    canUndo: historyIndex > 0,
    canRedo: historyIndex < history.length - 1,
    undoLabel: historyIndex > 0 ? 'Geometry edit' : null,
    redoLabel: historyIndex < history.length - 1 ? 'Geometry edit' : null,
    undoEntries,
    redoEntries,
    undo,
    redo,
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('geometry.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('geometry.redo', 'ctrl+shift+z', () => redoRef.current?.(), {
        when: isActive,
      }),
      keymap.register('geometry.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  const names = Object.keys(geometry);
  const filteredNames = useMemo(() => {
    const q = shapeFilter.trim().toLowerCase();
    if (!q) return names;
    return names.filter(n => n.toLowerCase().includes(q));
  }, [names, shapeFilter]);

  const shape = geometry[selectedName];

  useEffect(() => {
    setSurfacesText(JSON.stringify(shape?.surfaces || [], null, 2));
    setWalkPolyText(shape?.walkPoly ? JSON.stringify(shape.walkPoly, null, 2) : '');
    setRenameDraft(selectedName || '');
    setSelectedTriangle(prev =>
      shape?.vertices?.length ? Math.min(prev, shape.vertices.length - 1) : 0
    );
  }, [selectedName, shape?.surfaces, shape?.walkPoly, shape?.vertices?.length]);

  const renameShape = () => {
    const clean = renameDraft.trim().toUpperCase().replace(/\s+/g, '_');
    if (!clean || clean === selectedName || !shape) {
      setRenameDraft(selectedName || '');
      return;
    }
    if (clean in geometry) {
      setError(`Geometry shape "${clean}" already exists.`);
      return;
    }
    setError('');
    commitGeometry(current => {
      const next = {};
      for (const [k, v] of Object.entries(current)) {
        next[k === selectedName ? clean : k] = v;
      }
      return next;
    });
    setSelectedName(clean);
  };

  const updateShape = (nextShape, name = selectedName) => {
    commitGeometry(current => ({ ...current, [name]: nextShape }));
  };

  const updateVertex = (triangleIndex, vertexIndex, axis, value) => {
    const vertices = (shape.vertices || []).map((triangle, ti) =>
      ti === triangleIndex
        ? triangle.map((point, vi) =>
            vi === vertexIndex
              ? point.map((coordinate, ai) => (ai === axis ? value : coordinate))
              : point
          )
        : triangle
    );
    updateShape({ ...shape, vertices });
  };

  const transformShape = mode => {
    if (!shape?.vertices) return;
    const vertices = shape.vertices.map(tri => {
      const mapped = tri.map(([x, y, z]) => {
        if (mode === 'rot90') return [roundCoord(1 - y), roundCoord(x), roundCoord(z)];
        if (mode === 'mirrorX') return [roundCoord(1 - x), roundCoord(y), roundCoord(z)];
        if (mode === 'mirrorY') return [roundCoord(x), roundCoord(1 - y), roundCoord(z)];
        if (mode === 'scaleZHalf') return [x, y, roundCoord(z * 0.5)];
        if (mode === 'shiftZUp') return [x, y, roundCoord(z + 0.25)];
        if (mode === 'shiftZDown') return [x, y, roundCoord(z - 0.25)];
        return [x, y, z];
      });
      if (mode === 'mirrorX' || mode === 'mirrorY' || mode === 'flip') {
        return [mapped[0], mapped[2], mapped[1]];
      }
      return mapped;
    });
    updateShape({ ...shape, vertices });
  };

  const projectUVs = mode => {
    if (!shape?.vertices) return;
    if (mode === 'rot90' || mode === 'flipU') {
      const current = Array.isArray(shape.surfaces) ? shape.surfaces : [];
      const next = current.map(tri =>
        (Array.isArray(tri) ? tri : []).map(([u, v]) =>
          mode === 'rot90' ? [roundCoord(1 - v), roundCoord(u)] : [roundCoord(1 - u), roundCoord(v)]
        )
      );
      updateShape({ ...shape, surfaces: next });
      return;
    }
    const surfaces = shape.vertices.map(tri => {
      if (!Array.isArray(tri) || tri.length < 3)
        return [
          [0, 0],
          [1, 0],
          [0, 1],
        ];
      if (mode === 'planarTop') {
        return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
      }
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
      if (nz >= nx && nz >= ny) {
        return tri.map(([x, y]) => [roundCoord(x), roundCoord(y)]);
      }
      if (nx >= ny) {
        return tri.map(([, y, z]) => [roundCoord(y), roundCoord(1 - z)]);
      }
      return tri.map(([x, , z]) => [roundCoord(x), roundCoord(1 - z)]);
    });
    updateShape({ ...shape, surfaces });
  };

  const duplicateShape = () => {
    if (!shape || !selectedName) return;
    let suffix = 2;
    let nextName = `${selectedName}_COPY`;
    while (nextName in geometry) nextName = `${selectedName}_COPY_${suffix++}`;
    commitGeometry(current => ({
      ...current,
      [nextName]: structuredClone(shape),
    }));
    setSelectedName(nextName);
  };

  const handleSave = useCallback(async () => {
    if (!names.length) {
      setError('Add at least one geometry shape before saving.');
      return;
    }
    if (error) return;
    const payload = wrapperMeta ? { ...wrapperMeta, geometry } : geometry;
    try {
      await onSave?.(payload);
      setDirty(false);
      toast.success(documentPath ? `Saved ${documentPath}` : 'Saved geometry');
    } catch (err) {
      setError(`Failed to save geometry: ${err?.message || err}`);
    }
  }, [names.length, error, wrapperMeta, geometry, onSave, documentPath, toast]);

  useShellSave(documentPath, () => (dirty ? handleSave() : undefined), { dirty });

  const addShape = (presetKey = null) => {
    let suffix = names.length + 1;
    const raw = newShapeName.trim().toUpperCase().replace(/\s+/g, '_');
    let name = raw || (presetKey ? presetKey : `SHAPE_${suffix}`);
    while (name in geometry) name = `${raw || presetKey || 'SHAPE'}_${++suffix}`;
    const preset = presetKey ? SHAPE_PRESETS[presetKey] : null;
    const nextShape = preset
      ? {
          vertices: structuredClone(preset.vertices),
          surfaces: structuredClone(preset.surfaces),
          type: preset.type,
        }
      : {
          vertices: [DEFAULT_TRIANGLE.map(point => [...point])],
          surfaces: [
            [
              [0, 0],
              [1, 0],
              [0, 1],
            ],
          ],
          type: 0,
        };
    commitGeometry({ ...geometry, [name]: nextShape });
    setSelectedName(name);
    setSelectedTriangle(0);
    setNewShapeName('');
  };

  return (
    <main ref={rootRef} className="geo-editor" aria-label="Geometry editor">
      <header className="geo-editor__header">
        <div>
          <h2 className="geo-editor__title">Tile Geometry ({names.length} shapes)</h2>
          <p className="geo-editor__subtitle">
            Build 3D block meshes from presets or custom triangles with Z-up coordinates.
          </p>
        </div>
        <div className="geo-editor__header-actions">
          <TilesetSiblingSwitcher
            active="geometry"
            siblingLinks={siblingLinks}
            onOpenSibling={onOpenSibling}
          />
          <Button size="xs" appearance="ghost" disabled={historyIndex <= 0} onClick={undo}>
            Undo
          </Button>
          <Button
            size="xs"
            appearance="ghost"
            disabled={historyIndex >= history.length - 1}
            onClick={redo}
          >
            Redo
          </Button>
          <span className={`geo-editor__status${dirty ? ' is-dirty' : ''}`}>
            {dirty ? '● Unsaved' : '✓ Saved'}
          </span>
          <Button
            appearance="primary"
            size="sm"
            disabled={!names.length || !!error}
            onClick={handleSave}
          >
            Save geometry
          </Button>
        </div>
      </header>

      {error && (
        <p role="alert" className="geo-editor__error">
          {error}
        </p>
      )}

      <div className="geo-editor__body">
        <aside className="geo-editor__sidebar">
          <div className="geo-editor__create-row">
            <Input
              size="xs"
              value={newShapeName}
              onChange={e => setNewShapeName(e.target.value)}
              placeholder="NEW_SHAPE"
              onKeyDown={e => e.key === 'Enter' && addShape()}
            />
            <Button size="xs" appearance="primary" onClick={() => addShape()}>
              +
            </Button>
          </div>

          <div className="geo-editor__preset-group">
            <span className="geo-editor__bar-label">Primitives</span>
            <div className="geo-editor__presets">
              {PRIMITIVE_PRESET_KEYS.map(key => (
                <Button key={key} size="xs" appearance="ghost" onClick={() => addShape(key)}>
                  + {SHAPE_PRESETS[key].label}
                </Button>
              ))}
            </div>
          </div>

          <div className="geo-editor__preset-group">
            <span className="geo-editor__bar-label">Multi-Level &amp; Architecture</span>
            <div className="geo-editor__presets">
              {ARCH_PRESET_KEYS.map(key => (
                <Button key={key} size="xs" appearance="ghost" onClick={() => addShape(key)}>
                  + {SHAPE_PRESETS[key].label}
                </Button>
              ))}
            </div>
          </div>

          <input
            type="search"
            className="ps-input geo-editor__filter"
            value={shapeFilter}
            onChange={e => setShapeFilter(e.target.value)}
            placeholder="Filter shapes…"
            aria-label="Filter geometry shapes"
          />

          <div className="geo-editor__shape-list">
            {filteredNames.map(name => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setSelectedName(name);
                  setSelectedTriangle(0);
                }}
                className={`geo-editor__shape-btn${name === selectedName ? ' is-selected' : ''}`}
              >
                <span>{name}</span>
                <span className="geo-editor__shape-count">
                  {geometry[name]?.vertices?.length || 0} tri
                </span>
              </button>
            ))}
          </div>
        </aside>

        {shape ? (
          <div className="geo-editor__workspace">
            <div className="geo-editor__stage-col">
              <GeometryPreview
                shape={shape}
                highlightedTriangle={selectedTriangle}
                onSelectTriangle={setSelectedTriangle}
                tilesetData={tilesetData}
                atlasImage={atlasImage}
              />

              <ParametricShapeBuilder
                onApply={built => {
                  updateShape({ ...shape, ...built });
                  setSelectedTriangle(0);
                }}
              />

              <div className="geo-editor__meta-card">
                <div className="geo-editor__transform-bar">
                  <span className="geo-editor__bar-label">Transform</span>
                  <Button
                    size="xs"
                    appearance="default"
                    onClick={() => transformShape('rot90')}
                    title="Rotate 90° clockwise around Z axis"
                  >
                    Rotate 90° Z
                  </Button>
                  <Button size="xs" appearance="default" onClick={() => transformShape('mirrorX')}>
                    Mirror X
                  </Button>
                  <Button size="xs" appearance="default" onClick={() => transformShape('mirrorY')}>
                    Mirror Y
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('flip')}>
                    Flip winding
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('scaleZHalf')}>
                    Z ×0.5
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('shiftZUp')}>
                    Z +0.25
                  </Button>
                  <Button size="xs" appearance="ghost" onClick={() => transformShape('shiftZDown')}>
                    Z -0.25
                  </Button>
                </div>

                <div className="geo-editor__meta-row geo-editor__meta-row--wrap">
                  <div className="ps-row-sm">
                    <Input
                      size="xs"
                      aria-label="Shape name"
                      value={renameDraft}
                      onChange={e => setRenameDraft(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && renameShape()}
                      className="geo-editor__rename-input"
                    />
                    <Button
                      size="xs"
                      appearance="subtle"
                      disabled={
                        !renameDraft.trim() ||
                        renameDraft.trim().toUpperCase().replace(/\s+/g, '_') === selectedName
                      }
                      onClick={renameShape}
                    >
                      Rename
                    </Button>
                  </div>
                  <div className="geo-editor__row-actions">
                    <Button
                      size="sm"
                      appearance="subtle"
                      aria-label="Duplicate shape"
                      onClick={duplicateShape}
                    >
                      Duplicate
                    </Button>
                    <Button
                      size="sm"
                      appearance="primary"
                      color="red"
                      aria-label={`Remove ${selectedName}`}
                      onClick={() => {
                        const next = { ...geometry };
                        delete next[selectedName];
                        commitGeometry(next);
                        setSelectedName(Object.keys(next)[0] || '');
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>

                <div className="geo-editor__meta-row geo-editor__meta-row--wrap">
                  <label className="geo-editor__type-field">
                    <span>Walkability Mask</span>
                    <select
                      aria-label="Collision type preset"
                      className="ps-input geo-editor__type-select"
                      value={
                        GEOMETRY_TYPE_OPTIONS.some(o => o.value === (shape.type ?? 0))
                          ? String(shape.type ?? 0)
                          : 'custom'
                      }
                      onChange={e => {
                        if (e.target.value !== 'custom') {
                          updateShape({ ...shape, type: Number(e.target.value) });
                        }
                      }}
                    >
                      {GEOMETRY_TYPE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      {!GEOMETRY_TYPE_OPTIONS.some(o => o.value === (shape.type ?? 0)) && (
                        <option value="custom">Custom ({shape.type})</option>
                      )}
                    </select>
                    <InputNumber
                      aria-label="Type"
                      value={shape.type ?? 0}
                      onChange={type => updateShape({ ...shape, type })}
                    />
                  </label>
                  <div
                    role="group"
                    aria-label="Directional walkability flags"
                    className="geo-editor__walk-flags"
                  >
                    {WALKABILITY_BITS.map(({ bit, label }) => {
                      const mask = Number(shape.type ?? 0) | 0;
                      const checked = (mask & bit) !== 0;
                      return (
                        <label key={bit} className="geo-editor__walk-flag-item">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              const nextMask = e.target.checked ? mask | bit : mask & ~bit;
                              updateShape({ ...shape, type: nextMask });
                            }}
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="geo-editor__walkpoly-box">
                  <div className="geo-editor__transform-bar">
                    <span className="geo-editor__bar-label">
                      Walk Surface (walkPoly){' '}
                      {Array.isArray(shape.walkPoly)
                        ? `· ${shape.walkPoly.length} tri`
                        : '· default'}
                    </span>
                    <Button
                      size="xs"
                      appearance="default"
                      onClick={() => {
                        const derived = deriveWalkPolyFromVertices(shape.vertices || []);
                        if (derived.length > 0) updateShape({ ...shape, walkPoly: derived });
                      }}
                      title="Generate walkPoly from upward-facing mesh triangles"
                    >
                      Auto from Top Faces
                    </Button>
                    <Button
                      size="xs"
                      appearance="ghost"
                      onClick={() =>
                        updateShape({
                          ...shape,
                          walkPoly: [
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
                        })
                      }
                    >
                      Flat 0..1
                    </Button>
                    {shape.walkPoly && (
                      <Button
                        size="xs"
                        appearance="ghost"
                        onClick={() => {
                          const next = { ...shape };
                          delete next.walkPoly;
                          updateShape(next);
                        }}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                  <details className="geo-editor__advanced">
                    <summary>Edit walkPoly JSON (height interpolation triangles)</summary>
                    <textarea
                      aria-label="walkPoly JSON"
                      value={walkPolyText}
                      placeholder="[[[0,0,0],[1,0,0],[1,1,0]], [[0,0,0],[1,1,0],[0,1,0]]]"
                      onChange={event => {
                        const raw = event.target.value;
                        setWalkPolyText(raw);
                        if (!raw.trim()) {
                          const next = { ...shape };
                          delete next.walkPoly;
                          updateShape(next);
                          setError('');
                          return;
                        }
                        try {
                          const parsed = JSON.parse(raw);
                          if (Array.isArray(parsed)) {
                            updateShape({ ...shape, walkPoly: parsed });
                            setError('');
                          }
                        } catch {
                          // validated onBlur
                        }
                      }}
                      onBlur={() => {
                        if (!walkPolyText.trim()) return;
                        try {
                          const parsed = JSON.parse(walkPolyText);
                          if (!Array.isArray(parsed)) throw new Error('walkPoly must be an array');
                          updateShape({ ...shape, walkPoly: parsed });
                          setError('');
                        } catch (cause) {
                          setError(`Invalid walkPoly JSON: ${cause.message}`);
                        }
                      }}
                      rows={4}
                      spellCheck="false"
                      className="geo-editor__uv-textarea"
                    />
                  </details>
                </div>

                <div className="geo-editor__uv-panel">
                  <UvMapPreview
                    surfaces={shape.surfaces || []}
                    highlightedTriangle={selectedTriangle}
                  />
                  <div className="geo-editor__uv-controls">
                    <span className="geo-editor__bar-label">UV Projection</span>
                    <div className="geo-editor__transform-bar">
                      <Button
                        size="xs"
                        appearance="default"
                        onClick={() => projectUVs('box')}
                        title="Auto-project box UVs based on each triangle normal"
                      >
                        Auto Box UV
                      </Button>
                      <Button
                        size="xs"
                        appearance="default"
                        onClick={() => projectUVs('planarTop')}
                      >
                        Planar Top
                      </Button>
                      <Button size="xs" appearance="ghost" onClick={() => projectUVs('rot90')}>
                        Rotate 90°
                      </Button>
                      <Button size="xs" appearance="ghost" onClick={() => projectUVs('flipU')}>
                        Flip U
                      </Button>
                    </div>
                    <span className="geo-editor__subtitle">
                      Selected triangle is highlighted in yellow on the 0..1 UV grid.
                    </span>
                  </div>
                </div>

                <details className="geo-editor__advanced">
                  <summary>Advanced: Raw Surface UV JSON</summary>
                  <textarea
                    value={surfacesText}
                    onChange={event => {
                      const raw = event.target.value;
                      setSurfacesText(raw);
                      try {
                        const parsed = JSON.parse(raw);
                        if (Array.isArray(parsed)) {
                          updateShape({ ...shape, surfaces: parsed });
                          setError('');
                        }
                      } catch {
                        // Allow intermediate typing; validated onBlur
                      }
                    }}
                    onBlur={() => {
                      try {
                        updateShape({ ...shape, surfaces: JSON.parse(surfacesText) });
                        setError('');
                      } catch (cause) {
                        setError(`Invalid surface UV JSON: ${cause.message}`);
                      }
                    }}
                    rows={5}
                    spellCheck="false"
                    className="geo-editor__uv-textarea"
                  />
                </details>
              </div>
            </div>

            <ShellInspectorPortal title="Vertices & Triangles">
              <section className="geo-editor__triangles-panel" aria-label="Geometry vertices">
                <div className="geo-editor__triangles-head">
                  <strong>Triangles ({shape.vertices?.length || 0})</strong>
                  <Button
                    size="sm"
                    onClick={() => {
                      const nextVerts = [
                        ...(shape.vertices || []),
                        DEFAULT_TRIANGLE.map(point => [...point]),
                      ];
                      updateShape({ ...shape, vertices: nextVerts });
                      setSelectedTriangle(nextVerts.length - 1);
                    }}
                  >
                    + Add triangle
                  </Button>
                </div>
                {(shape.vertices || []).map((triangle, triangleIndex) => {
                  const isOpen = selectedTriangle === triangleIndex;
                  return (
                    <div
                      key={triangleIndex}
                      className={`geo-editor__tri-card${isOpen ? ' is-selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="geo-editor__tri-summary"
                        aria-expanded={isOpen}
                        onClick={() => setSelectedTriangle(isOpen ? -1 : triangleIndex)}
                      >
                        <span className="geo-editor__tri-title">
                          {isOpen ? '▾' : '▸'} Triangle {triangleIndex + 1}
                        </span>
                        <span className="geo-editor__tri-coords">{formatTriSummary(triangle)}</span>
                      </button>
                      {isOpen && (
                        <div className="geo-editor__tri-body">
                          {triangle.map((point, vertexIndex) => (
                            <div key={vertexIndex} className="geo-editor__vertex-row">
                              <span className="geo-editor__vertex-label">
                                Vertex {vertexIndex + 1}
                              </span>
                              {['X', 'Y', 'Z'].map((axis, axisIndex) => (
                                <label key={axis} className="geo-editor__axis-field">
                                  {axis}
                                  <InputNumber
                                    step={0.05}
                                    value={point[axisIndex] ?? 0}
                                    onChange={value =>
                                      updateVertex(triangleIndex, vertexIndex, axisIndex, value)
                                    }
                                  />
                                </label>
                              ))}
                            </div>
                          ))}
                          <div className="geo-editor__tri-actions">
                            <Button
                              appearance="subtle"
                              size="xs"
                              onClick={() => {
                                const copy = structuredClone(triangle);
                                const nextVerts = [...shape.vertices];
                                nextVerts.splice(triangleIndex + 1, 0, copy);
                                updateShape({ ...shape, vertices: nextVerts });
                                setSelectedTriangle(triangleIndex + 1);
                              }}
                            >
                              Duplicate triangle
                            </Button>
                            <Button
                              appearance="danger"
                              size="xs"
                              onClick={() => {
                                const nextVerts = shape.vertices.filter(
                                  (_, index) => index !== triangleIndex
                                );
                                updateShape({ ...shape, vertices: nextVerts });
                                setSelectedTriangle(Math.max(0, triangleIndex - 1));
                              }}
                            >
                              Remove triangle
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            </ShellInspectorPortal>
          </div>
        ) : (
          <div className="geo-editor__empty">Select or create a geometry shape to begin.</div>
        )}
      </div>
    </main>
  );
}

GeometryEditor3D.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  tilesetData: PropTypes.object,
  atlasSrc: PropTypes.string,
  onSave: PropTypes.func,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
