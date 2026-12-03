/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – Tileset Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Maps texture names to cells in an atlas. The sheet is drawn at its
 * natural resolution with a pixel snapped grid; the user assigns a cell
 * by clicking (with the selected texture) or by painting a rectangle.
 *
 * UX notes:
 *  - The image is loaded for real; sheet size falls back to the image's
 *    natural size instead of a guessed 512×512.
 *  - A click assigns, a drag assigns every cell in the rectangle.
 *  - Invalid mappings (position outside the sheet, duplicate cells) are
 *    flagged inline instead of silently writing broken data.
 *  - Changes are tracked, so "Save" communicates when there is work.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, InputNumber } from '../ui';
import './tileset-editor.css';

const clampCell = (v, max) => Math.max(0, Math.min(max, Number.isFinite(Number(v)) ? Number(v) : 0));

export default function TilesetEditor({ content, images = [], onSave }) {
  const [data, setData] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [selectedTexture, setSelectedTexture] = useState('');
  const [zoom, setZoom] = useState(2);
  const [hoverCell, setHoverCell] = useState(null);
  const [dragRect, setDragRect] = useState(null); // {c0,r0,c1,r1}
  const canvasRef = useRef(null);
  const imageRef = useRef(null); // decoded HTMLImageElement
  const dragRef = useRef(null);

  // Parse the document
  useEffect(() => {
    try {
      const parsed = JSON.parse(content || '{}');
      parsed.textures ||= {};
      setData(parsed);
      setSelectedTexture(Object.keys(parsed.textures)[0] || '');
      setError('');
      setDirty(false);
    } catch (cause) {
      setError(`Invalid tileset JSON: ${cause.message}`);
    }
  }, [content]);

  // Locate and decode the atlas image
  const imageAsset = useMemo(() => {
    if (!data?.src) return null;
    const target = String(data.src).replace(/^.*\//, '');
    return (
      images.find(asset => asset.path === data.src) ||
      images.find(asset => asset.name === target) ||
      null
    );
  }, [data?.src, images]);

  useEffect(() => {
    if (!imageAsset?.uri) {
      imageRef.current = null;
      return undefined;
    }
    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      // Re-render once the image is ready with the correct natural size.
      setData(current => (current ? { ...current } : current));
    };
    img.src = imageAsset.uri;
    return () => {
      imageRef.current = null;
    };
  }, [imageAsset?.uri]);

  const tileSize = Math.max(1, Number(data?.tileSize) || 16);
  const sheetW = Math.max(
    1,
    Number(data?.sheetSize?.[0]) || imageRef.current?.naturalWidth || 0 || tileSize
  );
  const sheetH = Math.max(
    1,
    Number(data?.sheetSize?.[1]) || imageRef.current?.naturalHeight || 0 || tileSize
  );
  const cols = Math.max(0, Math.floor(sheetW / tileSize));
  const rows = Math.max(0, Math.floor(sheetH / tileSize));

  // Draw the sheet + grid + mapping overlays
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return;
    const pxW = Math.max(1, Math.round(sheetW * zoom));
    const pxH = Math.max(1, Math.round(sheetH * zoom));
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, pxW, pxH);

    // Checker background so transparency reads as transparency
    const checker = 8;
    for (let y = 0; y < pxH; y += checker) {
      for (let x = 0; x < pxW; x += checker) {
        ctx.fillStyle = (x / checker + y / checker) % 2 === 0 ? '#1b1f2a' : '#232a38';
        ctx.fillRect(x, y, checker, checker);
      }
    }

    const img = imageRef.current;
    if (img) ctx.drawImage(img, 0, 0, pxW, pxH);

    // Grid
    if (zoom >= 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      for (let c = 0; c <= cols; c++) {
        const x = Math.round(c * tileSize * zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, pxH);
        ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        const y = Math.round(r * tileSize * zoom) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(pxW, y);
        ctx.stroke();
      }
    }

    // Mappings
    const used = new Map();
    for (const [name, pos] of Object.entries(data.textures || {})) {
      if (!Array.isArray(pos)) continue;
      const key = `${pos[0]},${pos[1]}`;
      const dup = used.get(key);
      used.set(key, (dup ? dup + 1 : 1) || 1);
      const x = Number(pos[0]) * tileSize * zoom;
      const y = Number(pos[1]) * tileSize * zoom;
      const size = tileSize * zoom;
      const selected = name === selectedTexture;
      if (dup) {
        // Duplicate cell (same atlas cell reused) — amber, not an error.
        ctx.strokeStyle = '#fbbf24';
      } else {
        ctx.strokeStyle = selected ? '#5fd3f3' : 'rgba(80,220,180,0.9)';
      }
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
      ctx.fillStyle = selected ? '#5fd3f3' : 'rgba(209,250,229,0.92)';
      ctx.font = `${Math.max(9, Math.min(12, size / 3))}px system-ui, sans-serif`;
      ctx.fillText(name, x + 3, y + Math.min(size - 3, 12));
    }

    // Hovered / dragged rectangle
    const paintRect = dragRect
      ? {
          c0: Math.min(dragRect.c0, dragRect.c1),
          c1: Math.max(dragRect.c0, dragRect.c1),
          r0: Math.min(dragRect.r0, dragRect.r1),
          r1: Math.max(dragRect.r0, dragRect.r1),
        }
      : hoverCell
        ? { c0: hoverCell[0], c1: hoverCell[0], r0: hoverCell[1], r1: hoverCell[1] }
        : null;
    if (paintRect) {
      ctx.fillStyle = 'rgba(95,211,243,0.22)';
      ctx.strokeStyle = '#5fd3f3';
      ctx.lineWidth = 1;
      const x = paintRect.c0 * tileSize * zoom;
      const y = paintRect.r0 * tileSize * zoom;
      const w = (paintRect.c1 - paintRect.c0 + 1) * tileSize * zoom;
      const h = (paintRect.r1 - paintRect.r0 + 1) * tileSize * zoom;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }, [data, zoom, sheetW, sheetH, tileSize, cols, rows, selectedTexture, hoverCell, dragRect]);

  // ---- interactions -------------------------------------------------
  const cellFromEvent = event => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((event.clientY - rect.top) * canvas.height) / rect.height;
    return [Math.floor(x / (tileSize * zoom)), Math.floor(y / (tileSize * zoom))];
  };

  const assign = (c0, r0, c1, r1) => {
    if (!selectedTexture) return;
    const minC = Math.min(c0, c1);
    const minR = Math.min(r0, r1);
    // A rectangle paints extra, auto-named cells; a single cell assigns the
    // selected texture. This keeps bulk atlas setup fast without magic.
    setData(current => {
      if (!current) return current;
      const textures = { ...current.textures };
      if (minC === Math.max(c0, c1) && minR === Math.max(r0, r1)) {
        textures[selectedTexture] = [minC, minR];
      } else {
        for (let r = minR; r <= Math.max(r0, r1); r++) {
          for (let c = minC; c <= Math.max(c0, c1); c++) {
            let index = Object.keys(textures).length + 1;
            let name = `${selectedTexture}_${c}_${r}`;
            while (name in textures) name = `${selectedTexture}_${c}_${r}_${++index}`;
            textures[name] = [c, r];
          }
        }
      }
      return { ...current, textures };
    });
    setDirty(true);
  };

  const onPointerDown = event => {
    if (!selectedTexture) return;
    const cell = cellFromEvent(event);
    if (!cell) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { c0: cell[0], r0: cell[1], c1: cell[0], r1: cell[1] };
    setDragRect(dragRef.current);
  };

  const onPointerMove = event => {
    const cell = cellFromEvent(event);
    setHoverCell(cell);
    if (!dragRef.current || !cell) return;
    dragRef.current = { ...dragRef.current, c1: cell[0], r1: cell[1] };
    setDragRect(dragRef.current);
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragRect(null);
    if (drag) assign(drag.c0, drag.r0, drag.c1, drag.r1);
  };

  const setTextureCoordinate = (name, axis, value) => {
    setData(current => ({
      ...current,
      textures: {
        ...current.textures,
        [name]: current.textures[name].map((coordinate, index) =>
          index === axis ? clampCell(value, axis === 0 ? cols : rows) : coordinate
        ),
      },
    }));
    setDirty(true);
  };

  const patch = partial => {
    setData(current => ({ ...current, ...partial }));
    setDirty(true);
  };

  if (!data)
    return (
      <div role="alert" className="ps-tileset-editor__error">
        {error || 'Loading tileset…'}
      </div>
    );

  const coordinate = data.textures[selectedTexture] || [0, 0];
  const duplicateCells = (() => {
    const seen = new Map();
    const dup = new Set();
    for (const [name, pos] of Object.entries(data.textures)) {
      const key = Array.isArray(pos) ? pos.join(',') : '';
      if (seen.has(key)) dup.add(name);
      else seen.set(key, name);
    }
    return dup;
  })();
  const outOfRange = name => {
    const pos = data.textures[name];
    return !Array.isArray(pos) || pos[0] >= cols || pos[1] >= rows || pos[0] < 0 || pos[1] < 0;
  };

  return (
    <main className="ps-tileset-editor" aria-label="Tileset editor">
      <header className="ps-tileset-editor__header">
        <div>
          <h2>Tileset</h2>
          <p>Map texture names to sheet cells, then reference those names in tiles.</p>
        </div>
        <div className="ps-tileset-editor__header-actions">
          <span className="ps-tileset-editor__dirty">{dirty ? 'Unsaved changes' : 'Saved'}</span>
          <Button
            appearance="primary"
            disabled={!dirty}
            onClick={async () => {
              await onSave?.(data);
              setDirty(false);
            }}
          >
            Save tileset
          </Button>
        </div>
      </header>
      {error && (
        <p role="alert" className="ps-tileset-editor__error">
          {error}
        </p>
      )}

      <section className="ps-tileset-editor__properties" aria-label="Tileset properties">
        <label>
          <span>Name</span>
          <Input value={data.name || ''} onChange={name => patch({ name })} placeholder="tileset" />
        </label>
        <label>
          <span>Atlas image</span>
          <Input value={data.src || ''} onChange={src => patch({ src })} placeholder="tilesets/x.png" />
        </label>
        <label>
          <span>Tile size</span>
          <InputNumber
            min={1}
            value={tileSize}
            onChange={tileSize => patch({ tileSize })}
            aria-label="Tile size in pixels"
          />
        </label>
        <label>
          <span>Sheet width</span>
          <InputNumber
            min={1}
            value={sheetW}
            onChange={value => patch({ sheetSize: [value, sheetH] })}
            aria-label="Sheet width in pixels"
          />
        </label>
        <label>
          <span>Sheet height</span>
          <InputNumber
            min={1}
            value={sheetH}
            onChange={value => patch({ sheetSize: [sheetW, value] })}
            aria-label="Sheet height in pixels"
          />
        </label>
      </section>

      {!imageAsset && (
        <div className="ps-tileset-editor__notice" role="status">
          No atlas image resolved for <code>{data.src || '(no src)'}</code>. The grid still works —
          fix the image path above to preview swatches, or check the file exists in the package.
        </div>
      )}

      <section className="ps-tileset-editor__workspace">
        <div className="ps-tileset-editor__sheet-panel">
          <div className="ps-tileset-editor__sheet-toolbar">
            <span className="ps-tileset-editor__sheet-info">
              {cols} × {rows} cells · {tileSize}px · {sheetW}×{sheetH}px
            </span>
            <div className="ps-tileset-editor__zoom" role="group" aria-label="Zoom">
              <Button size="sm" appearance="ghost" onClick={() => setZoom(z => Math.max(1, z - 1))} aria-label="Zoom out">
                −
              </Button>
              <span className="ps-tileset-editor__zoom-level">{zoom}×</span>
              <Button size="sm" appearance="ghost" onClick={() => setZoom(z => Math.min(8, z + 1))} aria-label="Zoom in">
                +
              </Button>
              <Button size="sm" appearance="ghost" onClick={() => setZoom(2)}>
                Fit
              </Button>
            </div>
          </div>
          <div className="ps-tileset-editor__sheet-wrap">
            <canvas
              ref={canvasRef}
              className="ps-tileset-editor__sheet-canvas"
              aria-label="Tileset sheet. Click a cell to assign the selected texture, drag to paint a rectangle."
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerLeave={() => setHoverCell(null)}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            />
          </div>
          <p className="ps-tileset-editor__hint">
            {selectedTexture ? (
              <>
                Painting <strong>{selectedTexture}</strong> ·{' '}
                {hoverCell ? `cell ${hoverCell[0]}, ${hoverCell[1]}` : 'hover a cell'} · click to
                assign, drag to bulk-add
              </>
            ) : (
              'Select or add a texture below to start painting the atlas.'
            )}
          </p>
        </div>

        <aside className="ps-tileset-editor__textures" aria-label="Texture mappings">
          <div className="ps-tileset-editor__texture-toolbar">
            <strong>Textures ({Object.keys(data.textures).length})</strong>
            <Button
              size="sm"
              onClick={() => {
                let index = Object.keys(data.textures).length + 1;
                let name = `TEXTURE_${index}`;
                while (name in data.textures) name = `TEXTURE_${++index}`;
                patch({ textures: { ...data.textures, [name]: [0, 0] } });
                setSelectedTexture(name);
              }}
            >
              Add
            </Button>
          </div>
          <div className="ps-tileset-editor__texture-list">
            {Object.entries(data.textures).map(([name, position]) => (
              <button
                key={name}
                type="button"
                className={`${name === selectedTexture ? 'is-selected' : ''}${outOfRange(name) ? ' is-invalid' : ''}`}
                onClick={() => setSelectedTexture(name)}
              >
                <span className="ps-tileset-editor__texture-name">
                  {name}
                  {duplicateCells.has(name) && (
                    <span className="ps-tileset-editor__badge" title="This cell is also used by another texture">
                      shared
                    </span>
                  )}
                  {outOfRange(name) && (
                    <span
                      className="ps-tileset-editor__badge ps-tileset-editor__badge--warn"
                      title="Position is outside the sheet"
                    >
                      ! out of range
                    </span>
                  )}
                </span>
                <small>
                  col {position?.[0]}, row {position?.[1]}
                </small>
              </button>
            ))}
            {Object.keys(data.textures).length === 0 && (
              <p className="ps-tileset-editor__empty">No textures yet — add one to begin.</p>
            )}
          </div>
          {selectedTexture && (
            <div className="ps-tileset-editor__coordinate-fields">
              <label>
                <span>Texture name</span>
                <Input
                  value={selectedTexture}
                  onChange={name => {
                    const clean = String(name || '').trim();
                    if (!clean || clean === selectedTexture) return;
                    const next = { ...data.textures };
                    // Rename in place; refuse to clobber an existing key.
                    if (clean in next) return;
                    delete next[selectedTexture];
                    next[clean] = coordinate;
                    patch({ textures: next });
                    setSelectedTexture(clean);
                  }}
                />
              </label>
              <label>
                <span>Column</span>
                <InputNumber
                  min={0}
                  max={cols}
                  value={coordinate[0]}
                  onChange={value => setTextureCoordinate(selectedTexture, 0, value)}
                />
              </label>
              <label>
                <span>Row</span>
                <InputNumber
                  min={0}
                  max={rows}
                  value={coordinate[1]}
                  onChange={value => setTextureCoordinate(selectedTexture, 1, value)}
                />
              </label>
              <Button
                appearance="danger"
                size="sm"
                onClick={() => {
                  const textures = { ...data.textures };
                  delete textures[selectedTexture];
                  patch({ textures });
                  setSelectedTexture(Object.keys(textures)[0] || '');
                }}
              >
                Remove mapping
              </Button>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}
