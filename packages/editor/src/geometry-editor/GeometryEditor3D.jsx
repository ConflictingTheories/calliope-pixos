import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, InputNumber, SelectPicker } from '../ui';

const DEFAULT_TRIANGLE = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
];

function GeometryPreview({ shape }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#29364a';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    const points = (shape?.vertices || [])
      .flat()
      .filter(point => Array.isArray(point) && point.length >= 3);
    if (!points.length) return;
    const project = ([x, y, z]) => [width / 2 + (x - y) * 92, height / 2 + (x + y) * 42 - z * 92];
    (shape.vertices || []).forEach((triangle, index) => {
      if (!Array.isArray(triangle) || triangle.length < 3) return;
      ctx.beginPath();
      triangle.slice(0, 3).forEach((point, vertexIndex) => {
        const [x, y] = project(point);
        if (vertexIndex === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = `hsla(${(index * 47 + 185) % 360}, 75%, 58%, .3)`;
      ctx.strokeStyle = '#60a5fa';
      ctx.fill();
      ctx.stroke();
    });
  }, [shape]);
  return (
    <canvas
      ref={canvasRef}
      width={460}
      height={300}
      aria-label="Projected geometry preview"
      style={{ width: '100%', maxWidth: 460, border: '1px solid #475569', borderRadius: 6 }}
    />
  );
}

/** Edit the package geometry JSON while previewing its triangles. */
export default function GeometryEditor3D({ content, onSave }) {
  const [geometry, setGeometry] = useState({});
  const [selectedName, setSelectedName] = useState('');
  const [error, setError] = useState('');
  const [surfacesText, setSurfacesText] = useState('[]');

  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      const source =
        parsed.geometry && typeof parsed.geometry === 'object' && !Array.isArray(parsed.geometry)
          ? parsed.geometry
          : parsed;
      setGeometry(source);
      setSelectedName(Object.keys(source)[0] || '');
      setError('');
    } catch (cause) {
      setError(`Invalid geometry JSON: ${cause.message}`);
      setGeometry({});
      setSelectedName('');
    }
  }, [content]);

  const names = Object.keys(geometry);
  const shape = geometry[selectedName];
  const shapeChoices = useMemo(
    () => names.map(name => ({ label: name, value: name })),
    [names.join('|')]
  );
  useEffect(
    () => setSurfacesText(JSON.stringify(shape?.surfaces || [], null, 2)),
    [selectedName, shape?.surfaces]
  );

  const updateShape = (nextShape, name = selectedName) =>
    setGeometry(current => ({ ...current, [name]: nextShape }));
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

  return (
    <main
      style={{
        height: '100%',
        minHeight: 0,
        overflow: 'auto',
        padding: 16,
        color: 'var(--color-text-primary)',
      }}
      aria-label="Geometry editor"
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Tile geometry</h2>
          <p style={{ color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
            Edit named triangle meshes and inspect their projected shape.
          </p>
        </div>
        <Button
          appearance="primary"
          disabled={!names.length || !!error}
          onClick={() => onSave?.(geometry)}
        >
          Save geometry
        </Button>
      </header>
      {error && <p role="alert">{error}</p>}
      <section
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end', marginBottom: 12 }}
      >
        <label style={{ display: 'grid', gap: 4, minWidth: 220 }}>
          Geometry shape
          <SelectPicker
            data={shapeChoices}
            value={selectedName}
            cleanable={false}
            onChange={setSelectedName}
            block
          />
        </label>
        <Button
          onClick={() => {
            let suffix = names.length + 1;
            let name = `SHAPE_${suffix}`;
            while (name in geometry) name = `SHAPE_${++suffix}`;
            setGeometry({
              ...geometry,
              [name]: {
                vertices: [[...DEFAULT_TRIANGLE.map(point => [...point])]],
                surfaces: [
                  [
                    [0, 0],
                    [1, 0],
                    [0, 1],
                  ],
                ],
                type: 0,
              },
            });
            setSelectedName(name);
          }}
        >
          Add shape
        </Button>
        {selectedName && (
          <Button
            appearance="danger"
            onClick={() => {
              const next = { ...geometry };
              delete next[selectedName];
              setGeometry(next);
              setSelectedName(Object.keys(next)[0] || '');
            }}
          >
            Remove shape
          </Button>
        )}
      </section>
      {shape && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(280px, 1fr) minmax(330px, 1fr)',
            gap: 16,
          }}
        >
          <div>
            <GeometryPreview shape={shape} />
            <div style={{ marginTop: 12 }}>
              <label style={{ display: 'grid', gap: 4 }}>
                Geometry type
                <InputNumber
                  value={shape.type ?? 0}
                  onChange={type => updateShape({ ...shape, type })}
                />
              </label>
            </div>
            <label style={{ display: 'grid', gap: 4, marginTop: 12 }}>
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
                rows={8}
                spellCheck="false"
                style={{
                  width: '100%',
                  fontFamily: 'monospace',
                  background: 'var(--color-bg-primary)',
                  color: 'var(--color-text-primary)',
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
                Add triangle
              </Button>
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {(shape.vertices || []).map((triangle, triangleIndex) => (
                <fieldset
                  key={triangleIndex}
                  style={{
                    border: '1px solid var(--color-border-default)',
                    borderRadius: 6,
                    padding: 8,
                  }}
                >
                  <legend>Triangle {triangleIndex + 1}</legend>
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
                      <span>Vertex {vertexIndex + 1}</span>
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
                    size="sm"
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
      )}
    </main>
  );
}

GeometryPreview.propTypes = {
  shape: PropTypes.object,
};

GeometryEditor3D.propTypes = {
  content: PropTypes.string,
  onSave: PropTypes.func,
};
