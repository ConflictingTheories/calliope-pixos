import { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  buildTileTriangles,
  trianglesBounds,
  makeIsoCamera,
  paintTileTriangles,
} from '../tileset-editor/tileGeometry.js';

/**
 * Parses a flat tile definition array into structured layer components
 * (`[geometry, texture, zOffset]` triplets with an optional numeric flag).
 * @param {Array<string|number>} arr - Flat tile layer array from `tiles.json`.
 * @returns {Array<{ geometry: string, texture: string, zOffset: number, flags: number|null }>} Parsed tile layers.
 */
export function parseTileComponents(arr) {
  const components = [];
  let i = 0;
  while (i < arr.length) {
    const geometry = arr[i];
    const texture = arr[i + 1];
    const zOffset = arr[i + 2] ?? 0;
    i += 3;
    let flags = null;
    if (
      i < arr.length &&
      typeof arr[i] === 'number' &&
      (i + 1 >= arr.length || typeof arr[i + 1] !== 'string')
    ) {
      flags = arr[i];
      i++;
    }
    components.push({ geometry, texture, zOffset, flags });
  }
  return components;
}

/**
 * Serializes structured tile layer components back into the flat `tiles.json` array format.
 * @param {Array<{ geometry: string, texture: string, zOffset: number, flags?: number|null }>} components - Structured tile layers.
 * @returns {Array<string|number>} Flat tile definition array.
 */
export function componentsToArray(components) {
  const arr = [];
  for (const comp of components) {
    arr.push(comp.geometry, comp.texture, comp.zOffset);
    if (comp.flags !== null && comp.flags !== undefined) {
      arr.push(comp.flags);
    }
  }
  return arr;
}

export const LAYER_FLAG_PRESETS = [
  { value: '', label: 'Default (none)' },
  { value: '1', label: '1 — Solid / Blocking' },
  { value: '2', label: '2 — Water / Liquid' },
  { value: '4', label: '4 — Hazard / Damage' },
  { value: '8', label: '8 — Stairs / Climbable' },
];

/**
 * Interactive Z-up isometric tile preview canvas with orbit/zoom controls.
 * Renders atlas-textured triangles when `geometryData` and `tilesetData` are provided,
 * falling back to color-coded wireframe layers otherwise.
 * @param {{
 *   components: Array<{ geometry: string, texture: string, zOffset: number, flags?: number|null }>,
 *   geometryData: Record<string, { vertices?: number[][][] }> | null,
 *   tilesetData?: { tileSize?: number, textures?: Record<string, number[]|{ x: number, y: number }> } | null,
 *   atlasImage?: HTMLImageElement | null,
 *   activeLayerIndex?: number | null,
 *   size?: number
 * }} props - Preview configuration props.
 * @returns {JSX.Element}
 */
export function TilePreview({
  components,
  geometryData,
  tilesetData = null,
  atlasImage = null,
  activeLayerIndex = null,
  size = 180,
}) {
  const canvasRef = useRef(null);
  const [camera, setCamera] = useState({ angleY: 0.72, angleX: 0.62, distance: 6 });
  const lastPointer = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#293241';
    ctx.lineWidth = 1;
    const gridSize = size / 8;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(i * gridSize, 0);
      ctx.lineTo(i * gridSize, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * gridSize);
      ctx.lineTo(size, i * gridSize);
      ctx.stroke();
    }

    if (!components || components.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No layers', size / 2, size / 2);
      return;
    }

    const previewComponents =
      activeLayerIndex !== null && components[activeLayerIndex]
        ? [components[activeLayerIndex]]
        : components;

    if (geometryData && tilesetData) {
      const flatTile = componentsToArray(previewComponents);
      const all = buildTileTriangles(flatTile, geometryData, tilesetData, {
        imageSize: atlasImage ? [atlasImage.naturalWidth, atlasImage.naturalHeight] : undefined,
      });
      if (all.length > 0) {
        const b = trianglesBounds(all);
        const center = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2];
        const { project } = makeIsoCamera({ ...camera });
        const centered = p => project([p[0] - center[0], p[1] - center[1], p[2] - center[2]]);
        let pMinX = Infinity;
        let pMinY = Infinity;
        let pMaxX = -Infinity;
        let pMaxY = -Infinity;
        for (const { tri } of all) {
          for (const v of tri) {
            const [sx, sy] = centered(v);
            if (sx < pMinX) pMinX = sx;
            if (sx > pMaxX) pMaxX = sx;
            if (sy < pMinY) pMinY = sy;
            if (sy > pMaxY) pMaxY = sy;
          }
        }
        const projW = Math.max(1e-3, pMaxX - pMinX);
        const projH = Math.max(1e-3, pMaxY - pMinY);
        const scale = (size * 0.72) / Math.max(projW, projH);
        const midX = (pMinX + pMaxX) / 2;
        const midY = (pMinY + pMaxY) / 2;

        paintTileTriangles(ctx, all, {
          image: atlasImage,
          project: p => centered(p),
          cx: size / 2 - midX * scale,
          cy: size / 2 + midY * scale,
          scale,
        });

        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = '9px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${components.length} layer(s) · ${all.length} tri`, 6, size - 6);
        ctx.textAlign = 'right';
        ctx.fillText(atlasImage ? 'Textured' : 'Untextured', size - 6, size - 6);
        return;
      }
    }

    const cos = Math.cos(camera.angleY);
    const sin = Math.sin(camera.angleY);
    const zoom = Math.max(0.65, Math.min(2, 6 / camera.distance));
    const scale = size * 0.28 * zoom;
    const cx = size / 2;
    const cy = size / 2 + 15;

    const project = (x, y, z) => {
      const rx = x * cos - y * sin;
      const ry = x * sin + y * cos;
      const px = cx + (rx - ry) * scale * 0.7;
      const py = cy - z * scale * 0.8 + (rx + ry) * scale * 0.25;
      return [px, py, rx + ry];
    };

    ctx.strokeStyle = '#596579';
    ctx.lineWidth = 1;
    ctx.beginPath();
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ].forEach((c, i) => {
      const [px, py] = project(c[0], c[1], c[2]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();

    const layerColors = [
      'rgba(125, 211, 252, 0.4)',
      'rgba(167, 139, 250, 0.4)',
      'rgba(74, 222, 128, 0.4)',
      'rgba(251, 191, 36, 0.4)',
      'rgba(244, 114, 182, 0.4)',
    ];

    previewComponents.forEach((comp, idx) => {
      const zOff = (comp.zOffset || 0) * 0.1;
      const color = layerColors[idx % layerColors.length];
      const strokeColor = color.replace('0.4)', '0.8)');
      const vertices = geometryData && comp.geometry && geometryData[comp.geometry]?.vertices;

      ctx.fillStyle = color;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      if (vertices && vertices.length > 0) {
        vertices.forEach(tri => {
          if (!tri || tri.length < 3) return;
          ctx.beginPath();
          const [p0x, p0y] = project(tri[0][0], tri[0][1], tri[0][2] + zOff);
          ctx.moveTo(p0x, p0y);
          for (let i = 1; i < 3; i++) {
            const [px, py] = project(tri[i][0], tri[i][1], tri[i][2] + zOff);
            ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
      } else {
        ctx.beginPath();
        const [p1x, p1y] = project(0, 0, zOff);
        const [p2x, p2y] = project(1, 0, zOff);
        const [p3x, p3y] = project(1, 1, zOff);
        const [p4x, p4y] = project(0, 1, zOff);
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.lineTo(p3x, p3y);
        ctx.lineTo(p4x, p4y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    });

    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '9px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(`${components.length} layer(s)`, 6, size - 6);
    ctx.textAlign = 'right';
    ctx.fillText('Z-up', size - 6, size - 6);
  }, [components, geometryData, tilesetData, atlasImage, activeLayerIndex, camera, size]);

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <canvas
        ref={canvasRef}
        aria-label="Tile preview. Drag to rotate and scroll to zoom."
        title="Drag to orbit · Scroll to zoom"
        onPointerDown={event => {
          lastPointer.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={event => {
          if (!lastPointer.current || lastPointer.current.pointerId !== event.pointerId) return;
          const dx = event.clientX - lastPointer.current.x;
          const dy = event.clientY - lastPointer.current.y;
          lastPointer.current.x = event.clientX;
          lastPointer.current.y = event.clientY;
          setCamera(c => ({
            ...c,
            angleY: c.angleY - dx * 0.01,
            angleX: Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, c.angleX + dy * 0.01)),
          }));
        }}
        onPointerUp={event => {
          lastPointer.current = null;
          if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => {
          lastPointer.current = null;
        }}
        onWheel={event => {
          event.preventDefault();
          setCamera(c => ({
            ...c,
            distance: Math.max(1.8, Math.min(14, c.distance * (event.deltaY > 0 ? 1.1 : 0.9))),
          }));
        }}
        className="tile-editor__preview-canvas"
        style={{ width: size, height: size }}
      />
      <button
        type="button"
        onClick={() => setCamera({ angleY: 0.72, angleX: 0.62, distance: 6 })}
        title="Reset isometric camera"
        aria-label="Reset tile camera"
        className="tile-editor__preview-reset"
      >
        Reset
      </button>
    </div>
  );
}

/**
 * Renders a clickable 20x20 pixelated swatch button cropped from a tileset atlas.
 * @param {{
 *   atlasImage: HTMLImageElement | null,
 *   tilesetData: { tileSize?: number, textures?: Record<string, number[]|{ x: number, y: number }> } | null,
 *   textureName: string,
 *   selected: boolean,
 *   onClick: () => void
 * }} props - Swatch props.
 * @returns {JSX.Element}
 */
export function AtlasTextureThumb({ atlasImage, tilesetData, textureName, selected, onClick }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlasImage || !tilesetData?.textures?.[textureName]) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const tileSize = tilesetData.tileSize || 16;
    const coords = tilesetData.textures[textureName];
    const col = Array.isArray(coords) ? coords[0] : (coords?.x ?? 0);
    const row = Array.isArray(coords) ? coords[1] : (coords?.y ?? 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 28, 28);
    ctx.drawImage(atlasImage, col * tileSize, row * tileSize, tileSize, tileSize, 0, 0, 28, 28);
  }, [atlasImage, tilesetData, textureName]);

  return (
    <button
      type="button"
      onClick={onClick}
      title={textureName}
      aria-label={`Texture swatch ${textureName}`}
      className={`tile-editor__swatch-btn ${selected ? 'tile-editor__swatch-btn--selected' : ''}`}
    >
      <canvas
        ref={canvasRef}
        width={28}
        height={28}
        aria-hidden="true"
        className="tile-editor__swatch-canvas"
      />
      <span>{textureName}</span>
    </button>
  );
}

/**
 * Renders a compact isometric wireframe thumbnail for a named tile geometry shape.
 * @param {{ geometryData: Record<string, { vertices?: number[][][] }> | null, geometryName: string }} props - Geometry thumbnail props.
 * @returns {JSX.Element}
 */
export function GeometryShapeThumb({ geometryData, geometryName }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 40;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, size, size);
    const verts = geometryData?.[geometryName]?.vertices;
    const cx = size / 2;
    const cy = size * 0.65;
    const scale = 15;
    const project = ([x, y, z]) => [
      cx + (x - y) * scale * 0.85,
      cy - z * scale * 0.9 + (x + y - 1) * scale * 0.35,
    ];
    ctx.strokeStyle = 'rgba(148,163,184,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ].forEach((p, idx) => {
      const [sx, sy] = project(p);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.closePath();
    ctx.stroke();
    if (!Array.isArray(verts) || verts.length === 0) return;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    for (const tri of verts) {
      if (!Array.isArray(tri) || tri.length < 3) continue;
      ctx.beginPath();
      tri.slice(0, 3).forEach((p, idx) => {
        const [sx, sy] = project(p);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }, [geometryData, geometryName]);

  return (
    <canvas
      ref={canvasRef}
      width={40}
      height={40}
      aria-hidden="true"
      title={geometryName || 'No geometry'}
      className="tile-editor__geom-thumb"
    />
  );
}

/**
 * Renders a 22x22 pixelated texture preview thumbnail for a tile list row.
 * @param {{
 *   atlasImage: HTMLImageElement | null,
 *   tilesetData: { tileSize?: number, textures?: Record<string, number[]|{ x: number, y: number }> } | null,
 *   textureName: string
 * }} props - Row thumbnail props.
 * @returns {JSX.Element | null}
 */
export function TileRowThumb({ atlasImage, tilesetData, textureName }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlasImage || !tilesetData?.textures?.[textureName]) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const tileSize = tilesetData.tileSize || 16;
    const coords = tilesetData.textures[textureName];
    const col = Array.isArray(coords) ? coords[0] : (coords?.x ?? 0);
    const row = Array.isArray(coords) ? coords[1] : (coords?.y ?? 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 24, 24);
    ctx.drawImage(atlasImage, col * tileSize, row * tileSize, tileSize, tileSize, 0, 0, 24, 24);
  }, [atlasImage, tilesetData, textureName]);

  if (!atlasImage || !tilesetData?.textures?.[textureName]) return null;
  return (
    <canvas
      ref={canvasRef}
      width={24}
      height={24}
      aria-hidden="true"
      className="tile-editor__row-thumb"
    />
  );
}

const tilesetDataPropType = PropTypes.shape({
  tileSize: PropTypes.number,
  textures: PropTypes.objectOf(
    PropTypes.oneOfType([
      PropTypes.arrayOf(PropTypes.number),
      PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
    ])
  ),
});

TilePreview.propTypes = {
  components: PropTypes.arrayOf(PropTypes.object),
  geometryData: PropTypes.object,
  tilesetData: tilesetDataPropType,
  atlasImage: PropTypes.object,
  activeLayerIndex: PropTypes.number,
  size: PropTypes.number,
};

AtlasTextureThumb.propTypes = {
  atlasImage: PropTypes.object,
  tilesetData: tilesetDataPropType,
  textureName: PropTypes.string,
  selected: PropTypes.bool,
  onClick: PropTypes.func,
};

GeometryShapeThumb.propTypes = {
  geometryData: PropTypes.object,
  geometryName: PropTypes.string,
};

TileRowThumb.propTypes = {
  atlasImage: PropTypes.object,
  tilesetData: tilesetDataPropType,
  textureName: PropTypes.string,
};
