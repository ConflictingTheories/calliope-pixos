import { useEffect, useRef, useState, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, InputNumber } from '../ui';
import TilesetSiblingSwitcher from '../shared/components/TilesetSiblingSwitcher.jsx';
import { keymap } from '../shell/commands/keymap.js';

const DEFAULT_TRIANGLE = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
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
    type: 0,
  },
  BLOCK: {
    label: 'Full Cube',
    vertices: [
      // Top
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
      // Front (y=1)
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
      // Right (x=1)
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
      // Left (x=0)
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
      // Back (y=0)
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
    type: 1,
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
    type: 1,
  },
};

function GeometryPreview({ shape }) {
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

    // Ground cell outline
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

    // Painter's sort triangles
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
      ctx.beginPath();
      projected.forEach(([sx, sy], vi) => {
        if (vi === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fillStyle = `hsla(${(index * 47 + 190) % 360}, 75%, 58%, 0.38)`;
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    }

    // Z-up axes gizmo at origin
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
  }, [shape, angleX, angleY, zoom]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <canvas
        ref={canvasRef}
        width={480}
        height={320}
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
        style={{
          width: '100%',
          maxWidth: 480,
          border: '1px solid var(--color-border-default, #475569)',
          borderRadius: 6,
          cursor: 'grab',
          touchAction: 'none',
        }}
      />
      <div style={{ display: 'flex', gap: 6 }}>
        <Button
          size="xs"
          appearance="ghost"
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
}) {
  const [geometry, setGeometry] = useState({});
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [selectedName, setSelectedName] = useState('');
  const [newShapeName, setNewShapeName] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [surfacesText, setSurfacesText] = useState('[]');
  const rootRef = useRef(null);

  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      const source =
        parsed.geometry && typeof parsed.geometry === 'object' && !Array.isArray(parsed.geometry)
          ? parsed.geometry
          : parsed;
      setGeometry(source);
      setHistory([JSON.parse(JSON.stringify(source))]);
      setHistoryIndex(0);
      setSelectedName(Object.keys(source)[0] || '');
      setError('');
      setDirty(false);
    } catch (cause) {
      setError(`Invalid geometry JSON: ${cause.message}`);
      setGeometry({});
      setHistory([]);
      setHistoryIndex(-1);
      setSelectedName('');
    }
  }, [content]);

  const commitGeometry = useCallback(
    updater => {
      setGeometry(current => {
        const next = typeof updater === 'function' ? updater(current) : updater;
        setHistory(prev => {
          const trimmed = prev.slice(0, historyIndex + 1);
          const updated = [...trimmed, JSON.parse(JSON.stringify(next))].slice(-40);
          setHistoryIndex(updated.length - 1);
          return updated;
        });
        return next;
      });
      setDirty(true);
    },
    [historyIndex]
  );

  const undo = useCallback(() => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setGeometry(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setGeometry(JSON.parse(JSON.stringify(history[nextIdx])));
    setHistoryIndex(nextIdx);
    setDirty(true);
  }, [history, historyIndex]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const isActive = () => Boolean(rootRef.current?.offsetParent);
    const offs = [
      keymap.register('geometry.undo', 'ctrl+z', () => undoRef.current?.(), { when: isActive }),
      keymap.register('geometry.redo', 'ctrl+shift+z', () => redoRef.current?.(), { when: isActive }),
      keymap.register('geometry.redo-alt', 'ctrl+y', () => redoRef.current?.(), { when: isActive }),
    ];
    return () => offs.forEach(off => off());
  }, []);

  const names = Object.keys(geometry);
  const shape = geometry[selectedName];

  useEffect(
    () => setSurfacesText(JSON.stringify(shape?.surfaces || [], null, 2)),
    [selectedName, shape?.surfaces]
  );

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

  const handleSave = useCallback(() => {
    if (!names.length || error) return;
    onSave?.(geometry);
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
    setNewShapeName('');
  };

  return (
    <main
      ref={rootRef}
      style={{
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        color: 'var(--color-text-primary)',
        background: 'var(--color-bg-base)',
      }}
      aria-label="Geometry editor"
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '10px 16px',
          borderBottom: '1px solid var(--color-border-default)',
          background: 'var(--color-bg-surface)',
          flexShrink: 0,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Tile Geometry ({names.length} shapes)</h2>
          <p style={{ color: 'var(--color-text-secondary)', margin: '2px 0 0', fontSize: 12 }}>
            Build 3D block meshes from presets or custom triangles with Z-up coordinates.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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
          <span
            style={{
              fontSize: 12,
              color: dirty ? 'var(--color-brand-warm)' : 'var(--color-text-tertiary)',
            }}
          >
            {dirty ? '● Unsaved' : '✓ Saved'}
          </span>
          <Button appearance="primary" size="sm" disabled={!names.length || !!error} onClick={handleSave}>
            Save geometry
          </Button>
        </div>
      </header>

      {error && (
        <p role="alert" style={{ padding: '8px 16px', margin: 0, color: 'var(--color-error)' }}>
          {error}
        </p>
      )}

      <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Left: Shape list + 1-click presets */}
        <aside
          style={{
            width: 240,
            borderRight: '1px solid var(--color-border-default)',
            background: 'var(--color-bg-surface)',
            display: 'flex',
            flexDirection: 'column',
            padding: 10,
            gap: 10,
            overflowY: 'auto',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {Object.entries(SHAPE_PRESETS).map(([key, p]) => (
              <Button key={key} size="xs" appearance="ghost" onClick={() => addShape(key)}>
                + {p.label}
              </Button>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, overflowY: 'auto' }}>
            {names.map(name => (
              <button
                key={name}
                type="button"
                onClick={() => setSelectedName(name)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '7px 10px',
                  borderRadius: 6,
                  border:
                    name === selectedName
                      ? '1px solid var(--color-brand-secondary)'
                      : '1px solid var(--color-border-subtle)',
                  background:
                    name === selectedName ? 'var(--color-brand-secondary-muted)' : 'var(--color-bg-base)',
                  color: 'var(--color-text-primary)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span>{name}</span>
                <span style={{ fontSize: 10, opacity: 0.7 }}>
                  {geometry[name]?.vertices?.length || 0} tri
                </span>
              </button>
            ))}
          </div>
        </aside>

        {/* Main: 3D Orbit Preview + Vertex/UV Inspector */}
        {shape ? (
          <div
            style={{
              flex: 1,
              overflow: 'auto',
              padding: 16,
              display: 'grid',
              gridTemplateColumns: 'minmax(300px, 480px) minmax(300px, 1fr)',
              gap: 16,
              alignItems: 'start',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <GeometryPreview shape={shape} />
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                  Type
                  <InputNumber
                    value={shape.type ?? 0}
                    onChange={type => updateShape({ ...shape, type })}
                    style={{ width: 80 }}
                  />
                </label>
                <Button
                  size="sm"
                  appearance="danger"
                  onClick={() => {
                    const next = { ...geometry };
                    delete next[selectedName];
                    setGeometry(next);
                    setSelectedName(Object.keys(next)[0] || '');
                    setDirty(true);
                  }}
                >
                  Remove {selectedName}
                </Button>
              </div>
              <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                Surface UVs (JSON)
                <textarea
                  value={surfacesText}
                  onChange={event => setSurfacesText(event.target.value)}
                  onBlur={() => {
                    try {
                      updateShape({ ...shape, surfaces: JSON.parse(surfacesText) });
                      setError('');
                    } catch (cause) {
                      setError(`Invalid surface UV JSON: ${cause.message}`);
                    }
                  }}
                  rows={6}
                  spellCheck="false"
                  style={{
                    width: '100%',
                    fontFamily: 'monospace',
                    fontSize: 11,
                    background: 'var(--color-bg-surface)',
                    color: 'var(--color-text-primary)',
                    border: '1px solid var(--color-border-default)',
                    borderRadius: 6,
                    padding: 8,
                  }}
                />
              </label>
            </div>

            <section aria-label="Geometry vertices">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <strong>Triangles ({shape.vertices?.length || 0})</strong>
                <Button
                  size="sm"
                  onClick={() =>
                    updateShape({
                      ...shape,
                      vertices: [
                        ...(shape.vertices || []),
                        DEFAULT_TRIANGLE.map(point => [...point]),
                      ],
                    })
                  }
                >
                  + Add triangle
                </Button>
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                {(shape.vertices || []).map((triangle, triangleIndex) => (
                  <fieldset
                    key={triangleIndex}
                    style={{
                      border: '1px solid var(--color-border-default)',
                      borderRadius: 6,
                      padding: 10,
                      background: 'var(--color-bg-surface)',
                    }}
                  >
                    <legend style={{ fontSize: 11, fontWeight: 600 }}>
                      Triangle {triangleIndex + 1}
                    </legend>
                    {triangle.map((point, vertexIndex) => (
                      <div
                        key={vertexIndex}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '65px repeat(3, minmax(60px, 1fr))',
                          gap: 6,
                          alignItems: 'center',
                          marginBottom: 6,
                        }}
                      >
                        <span style={{ fontSize: 11 }}>Vertex {vertexIndex + 1}</span>
                        {['X', 'Y', 'Z'].map((axis, axisIndex) => (
                          <label key={axis} style={{ display: 'grid', gap: 2, fontSize: 11 }}>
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
                    <Button
                      appearance="danger"
                      size="xs"
                      onClick={() =>
                        updateShape({
                          ...shape,
                          vertices: shape.vertices.filter((_, index) => index !== triangleIndex),
                        })
                      }
                    >
                      Remove triangle
                    </Button>
                  </fieldset>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.6 }}>
            Select or create a geometry shape to begin.
          </div>
        )}
      </div>
    </main>
  );
}

GeometryPreview.propTypes = {
  shape: PropTypes.object,
};

GeometryEditor3D.propTypes = {
  content: PropTypes.string,
  onSave: PropTypes.func,
  siblingLinks: PropTypes.array,
  onOpenSibling: PropTypes.func,
};
