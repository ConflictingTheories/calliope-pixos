import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, InputNumber } from '../ui';
import TilesetSiblingSwitcher from '../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../shell/commands/keymap.js';
import { useToolUndoRegistration } from '../shared/hooks/useToolUndoRegistration.js';
import './GeometryEditor3D.css';

const DEFAULT_TRIANGLE = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];

const CAMERA_PRESETS = [
  { id: 'iso', label: 'Iso', angleY: 0.72, angleX: 0.55, zoom: 1 },
  { id: 'top', label: 'Top', angleY: 0, angleX: 1.4, zoom: 1.05 },
  { id: 'front', label: 'Front', angleY: 0, angleX: 0.15, zoom: 1.05 },
  { id: 'side', label: 'Side', angleY: Math.PI / 2, angleX: 0.15, zoom: 1.05 },
];

const SHAPE_PRESETS = {
  FLAT_ALL: {
    label: 'Flat Floor',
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
    type: 15,
  },
  BLOCK: {
    label: 'Full Cube',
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
        [0, 1, 0],
        [1, 1, 0],
        [1, 1, 1],
      ],
      [
        [0, 1, 0],
        [1, 1, 1],
        [0, 1, 1],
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
      [
        [0, 0, 0],
        [0, 0, 1],
        [0, 1, 1],
      ],
      [
        [0, 0, 0],
        [0, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 0, 1],
        [1, 0, 0],
      ],
      [
        [0, 0, 0],
        [0, 0, 1],
        [1, 0, 1],
      ],
    ],
    surfaces: Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0
        ? [
            [0, 0],
            [1, 0],
            [1, 1],
          ]
        : [
            [0, 0],
            [1, 1],
            [0, 1],
          ]
    ),
    type: 0,
  },
  RAMP_N: {
    label: 'Slope / Ramp',
    vertices: [
      [
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 0],
      ],
      [
        [0, 0, 1],
        [1, 1, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [0, 0, 1],
        [0, 1, 0],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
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
        [0, 1],
        [1, 0],
      ],
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    ],
    type: 2,
  },
  WALL_N: {
    label: 'North Wall',
    vertices: [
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
    type: 0,
  },
};

const roundCoord = v => Math.round(v * 1000) / 1000;

function formatTriSummary(tri) {
  if (!Array.isArray(tri)) return '';
  return tri
    .slice(0, 3)
    .map(p => `(${p[0] ?? 0},${p[1] ?? 0},${p[2] ?? 0})`)
    .join(' ');
}

function GeometryPreview({ shape, highlightedTriangle = null }) {
  const canvasRef = useRef(null);
  const [angleY, setAngleY] = useState(0.72);
  const [angleX, setAngleX] = useState(0.55);
  const [zoom, setZoom] = useState(1);
  const dragRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const scale = 115 * zoom;
    const cx = width / 2;
    const cy = height * 0.58;
    const cosY = Math.cos(angleY);
    const sinY = Math.sin(angleY);
    const sinX = Math.sin(angleX);
    const cosX = Math.cos(angleX);

    const project = ([x, y, z]) => {
      const px = x - 0.5;
      const py = y - 0.5;
      const pz = z - 0.35;
      const rx = px * cosY - py * sinY;
      const ry = px * sinY + py * cosY;
      const rz = pz * cosX - ry * sinX;
      const depth = pz * sinX + ry * cosX;
      return [cx + rx * scale, cy - rz * scale, depth];
    };

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ].forEach((pt, idx) => {
      const [sx, sy] = project(pt);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();

    const tris = (shape?.vertices || [])
      .map((tri, index) => {
        if (!Array.isArray(tri) || tri.length < 3) return null;
        const projected = tri.slice(0, 3).map(project);
        const depth = (projected[0][2] + projected[1][2] + projected[2][2]) / 3;
        return { projected, depth, index };
      })
      .filter(Boolean)
      .sort((a, b) => a.depth - b.depth);

    for (const { projected, index } of tris) {
      const isHighlighted = highlightedTriangle === index;
      ctx.beginPath();
      projected.forEach(([sx, sy], vi) => {
        if (vi === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = isHighlighted
        ? 'rgba(78, 205, 196, 0.55)'
        : `hsla(${(index * 47 + 190) % 360}, 65%, 56%, 0.34)`;
      ctx.strokeStyle = isHighlighted ? '#fde047' : '#60a5fa';
      ctx.lineWidth = isHighlighted ? 2.5 : 1.4;
      ctx.fill();
      ctx.stroke();
    }

    const [ox, oy] = project([0, 0, 0]);
    const axes = [
      { pt: [0.35, 0, 0], color: '#f87171', label: 'X' },
      { pt: [0, 0.35, 0], color: '#4ade80', label: 'Y' },
      { pt: [0, 0, 0.35], color: '#60a5fa', label: 'Z' },
    ];
    for (const ax of axes) {
      const [ex, ey] = project(ax.pt);
      ctx.strokeStyle = ax.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = ax.color;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(ax.label, ex + 3, ey);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText('Drag to orbit · Scroll to zoom · Z-up', 10, height - 10);
  }, [shape, angleX, angleY, zoom, highlightedTriangle]);

  return (
    <div className="geo-editor__preview-card">
      <canvas
        ref={canvasRef}
        width={460}
        height={300}
        className="geo-editor__canvas"
        aria-label="Projected geometry preview"
        onPointerDown={e => {
          dragRef.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={e => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          setAngleY(a => a - dx * 0.01);
          setAngleX(a => Math.max(-1.4, Math.min(1.4, a + dy * 0.01)));
        }}
        onPointerUp={e => {
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onWheel={e => {
          e.preventDefault();
          setZoom(z => Math.max(0.5, Math.min(2.4, z * (e.deltaY > 0 ? 0.9 : 1.1))));
        }}
      />
      <div className="geo-editor__cam-bar">
        <span className="geo-editor__bar-label">Camera</span>
        {CAMERA_PRESETS.map(cam => (
          <Button
            key={cam.id}
            size="xs"
            appearance="ghost"
            onClick={() => {
              setAngleY(cam.angleY);
              setAngleX(cam.angleX);
              setZoom(cam.zoom);
            }}
          >
            {cam.label}
          </Button>
        ))}
        <Button
          size="xs"
          appearance="subtle"
          onClick={() => {
            setAngleY(0.72);
            setAngleX(0.55);
            setZoom(1);
          }}
        >
          Reset view
        </Button>
      </div>
    </div>
  );
}

/** Edit the package geometry JSON while previewing its triangles in 3D. */
export default function GeometryEditor3D({
  content,
  documentPath = null,
  onSave,
  siblingLinks = null,
  onOpenSibling = null,
  onRegisterUndoHandler = null,
}) {
  const [geometry, setGeometry] = useState({});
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
  const rootRef = useRef(null);
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;

  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      const source =
        parsed.geometry && typeof parsed.geometry === 'object' && !Array.isArray(parsed.geometry)
          ? parsed.geometry
          : parsed;
      setGeometry(source);
      setHistoryState({ entries: [JSON.parse(JSON.stringify(source))], index: 0 });
      setSelectedName(Object.keys(source)[0] || '');
      setSelectedTriangle(0);
      setError('');
      setDirty(false);
    } catch (cause) {
      setError(`Invalid geometry JSON: ${cause.message}`);
      setGeometry({});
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
      const updated = [...trimmed, JSON.parse(JSON.stringify(next))].slice(-40);
      return { entries: updated, index: updated.length - 1 };
    });
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setGeometry(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryState(prev => ({ ...prev, index: nextIdx }));
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setGeometry(JSON.parse(JSON.stringify(history[nextIdx])));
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
    setSelectedTriangle(prev =>
      shape?.vertices?.length ? Math.min(prev, shape.vertices.length - 1) : 0
    );
  }, [selectedName, shape?.surfaces, shape?.vertices?.length]);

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
        return [x, y, z];
      });
      if (mode === 'mirrorX' || mode === 'mirrorY' || mode === 'flip') {
        return [mapped[0], mapped[2], mapped[1]];
      }
      return mapped;
    });
    updateShape({ ...shape, vertices });
  };

  const duplicateShape = () => {
    if (!shape || !selectedName) return;
    let suffix = 2;
    let nextName = `${selectedName}_COPY`;
    while (nextName in geometry) nextName = `${selectedName}_COPY_${suffix++}`;
    commitGeometry(current => ({
      ...current,
      [nextName]: JSON.parse(JSON.stringify(shape)),
    }));
    setSelectedName(nextName);
  };

  const handleSave = useCallback(async () => {
    if (!names.length || error) return;
    await onSave?.(geometry);
    setDirty(false);
  }, [names.length, error, geometry, onSave]);

  useEffect(() => {
    if (!documentPath) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty } })
    );
  }, [documentPath, dirty]);

  useEffect(() => {
    const onShellSave = e => {
      const tabId = e?.detail?.tabId;
      if (tabId && documentPath && tabId !== documentPath) return;
      if (dirty) handleSave();
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [dirty, documentPath, handleSave]);

  const addShape = (presetKey = null) => {
    let suffix = names.length + 1;
    const raw = newShapeName.trim().toUpperCase().replace(/\s+/g, '_');
    let name = raw || (presetKey ? presetKey : `SHAPE_${suffix}`);
    while (name in geometry) name = `${raw || presetKey || 'SHAPE'}_${++suffix}`;
    const preset = presetKey ? SHAPE_PRESETS[presetKey] : null;
    const nextShape = preset
      ? {
          vertices: JSON.parse(JSON.stringify(preset.vertices)),
          surfaces: JSON.parse(JSON.stringify(preset.surfaces)),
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
              onChange={setNewShapeName}
              placeholder="NEW_SHAPE"
              onKeyDown={e => e.key === 'Enter' && addShape()}
            />
            <Button size="xs" appearance="primary" onClick={() => addShape()}>
              +
            </Button>
          </div>

          <div className="geo-editor__presets">
            {Object.entries(SHAPE_PRESETS).map(([key, p]) => (
              <Button key={key} size="xs" appearance="ghost" onClick={() => addShape(key)}>
                + {p.label}
              </Button>
            ))}
          </div>

          <input
            type="search"
            className="ps-input"
            value={shapeFilter}
            onChange={e => setShapeFilter(e.target.value)}
            placeholder="Filter shapes…"
            aria-label="Filter geometry shapes"
            style={{ padding: '4px 8px', fontSize: 12 }}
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
              <GeometryPreview shape={shape} highlightedTriangle={selectedTriangle} />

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
                </div>

                <div className="geo-editor__meta-row">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    Type
                    <InputNumber
                      value={shape.type ?? 0}
                      onChange={type => updateShape({ ...shape, type })}
                      style={{ width: 80 }}
                    />
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="sm" appearance="subtle" onClick={duplicateShape}>
                      Duplicate shape
                    </Button>
                    <Button
                      size="sm"
                      appearance="primary"
                      color="red"
                      onClick={() => {
                        const next = { ...geometry };
                        delete next[selectedName];
                        commitGeometry(next);
                        setSelectedName(Object.keys(next)[0] || '');
                      }}
                    >
                      Remove {selectedName}
                    </Button>
                  </div>
                </div>

                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  Surface UVs (JSON)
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
                </label>
              </div>
            </div>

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
                              const copy = JSON.parse(JSON.stringify(triangle));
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
          </div>
        ) : (
          <div className="geo-editor__empty">Select or create a geometry shape to begin.</div>
        )}
      </div>
    </main>
  );
}

GeometryPreview.propTypes = {
  shape: PropTypes.object,
  highlightedTriangle: PropTypes.number,
};

GeometryEditor3D.propTypes = {
  content: PropTypes.string,
  documentPath: PropTypes.string,
  onSave: PropTypes.func,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
};
