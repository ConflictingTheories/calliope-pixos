/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, CollapsibleSection, Input, InputNumber } from '@pixospritz/ui';
import { CellSwatch, Tile3DPreview, paintChecker } from './lib/TilesetPreviews.jsx';
import { EMITTER_PRESETS, TERRAIN_FLAGS, clamp } from './lib/tilesetModel.js';
import { autoSliceFullSheet, importThirdPartyTileset } from './lib/tilesetImporters.js';

function isCellOpaque(img, col, row, tileSize) {
  if (!img || typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    c.width = tileSize;
    c.height = tileSize;
    const ctx = c.getContext('2d');
    if (!ctx) return true;
    ctx.drawImage(
      img,
      col * tileSize,
      row * tileSize,
      tileSize,
      tileSize,
      0,
      0,
      tileSize,
      tileSize
    );
    const data = ctx.getImageData(0, 0, tileSize, tileSize).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 8) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Stage 3 — Atlas & Materials Workbench.
 * Dominant interactive pixel-snapped atlas canvas with visual material overlays
 * (`All`, `Emissive`, `Cliffs`, `Unused`) and 1-click handoff to Tile Composer.
 * @param {{
 *   bundle: import('./tilesetBundle.js').TilesetBundle,
 *   selectedTexture: string,
 *   onSelectTexture: (name: string) => void,
 *   atlasImage: HTMLImageElement | null,
 *   onCreateTileForTexture: (texName: string) => void,
 *   onError: (msg: string) => void,
 * }} props
 * @returns {JSX.Element}
 */
export function AtlasMaterialsTab({
  bundle,
  selectedTexture,
  onSelectTexture,
  atlasImage,
  onCreateTileForTexture,
  onError,
}) {
  const [filter, setFilter] = useState('');
  const [overlayMode, setOverlayMode] = useState('all'); // 'all' | 'emissive' | 'cliffs' | 'unused'
  const [renameDraft, setRenameDraft] = useState(selectedTexture || '');
  const [zoom, setZoom] = useState(3);
  const [assignMode, setAssignMode] = useState(false);
  const canvasRef = useRef(null);
  const importInputRef = useRef(null);

  const ts = bundle.resolvedTileset;
  const textures = useMemo(() => ts?.textures || {}, [ts]);
  const textureNames = useMemo(() => Object.keys(textures), [textures]);
  const filteredNames = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? textureNames.filter(n => n.toLowerCase().includes(q)) : textureNames;
  }, [textureNames, filter]);

  const tileSize = Math.max(1, Math.trunc(Number(ts?.tileSize)) || 16);
  const sheetW = Math.max(1, Number(ts?.sheetSize?.[0]) || atlasImage?.naturalWidth || tileSize);
  const sheetH = Math.max(1, Number(ts?.sheetSize?.[1]) || atlasImage?.naturalHeight || tileSize);
  const cols = Math.max(1, Math.floor(sheetW / tileSize));
  const rows = Math.max(1, Math.floor(sheetH / tileSize));

  const pos = selectedTexture ? textures[selectedTexture] || [0, 0] : [0, 0];
  const impactTiles = useMemo(
    () => (selectedTexture ? bundle.getImpactReport('texture', selectedTexture) : []),
    [bundle, selectedTexture]
  );

  useEffect(() => {
    setRenameDraft(selectedTexture || '');
  }, [selectedTexture]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pxW = Math.max(1, Math.round(sheetW * zoom));
    const pxH = Math.max(1, Math.round(sheetH * zoom));
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    paintChecker(ctx, pxW, pxH);
    if (atlasImage) ctx.drawImage(atlasImage, 0, 0, pxW, pxH);

    const step = tileSize * zoom;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * step + 0.5, 0);
      ctx.lineTo(c * step + 0.5, pxH);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * step + 0.5);
      ctx.lineTo(pxW, r * step + 0.5);
      ctx.stroke();
    }

    for (const [name, coord] of Object.entries(textures)) {
      if (!Array.isArray(coord)) continue;
      const isSel = name === selectedTexture;
      const hasEmissive = Number(ts?.emissive?.[name] || 0) > 0;
      const hasCliff = Boolean(ts?.sideTextures?.[name]);
      const isUnused = bundle.getImpactReport('texture', name).length === 0;

      if (overlayMode === 'emissive' && !hasEmissive && !isSel) continue;
      if (overlayMode === 'cliffs' && !hasCliff && !isSel) continue;
      if (overlayMode === 'unused' && !isUnused && !isSel) continue;

      if (isSel) {
        ctx.fillStyle = 'rgba(54, 206, 240, 0.22)';
        ctx.fillRect(coord[0] * step + 1, coord[1] * step + 1, step - 2, step - 2);
        ctx.strokeStyle = '#36cef0';
        ctx.lineWidth = 2;
      } else if (overlayMode === 'emissive' && hasEmissive) {
        ctx.strokeStyle = '#ffb82e';
        ctx.lineWidth = 2;
      } else if (overlayMode === 'cliffs' && hasCliff) {
        ctx.strokeStyle = '#d946ef';
        ctx.lineWidth = 2;
      } else if (overlayMode === 'unused' && isUnused) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
      } else {
        ctx.strokeStyle = 'rgba(82,214,141,0.75)';
        ctx.lineWidth = 1;
      }
      ctx.strokeRect(coord[0] * step + 1, coord[1] * step + 1, step - 2, step - 2);
    }
  }, [
    atlasImage,
    cols,
    rows,
    sheetW,
    sheetH,
    tileSize,
    zoom,
    textures,
    selectedTexture,
    overlayMode,
    ts,
    bundle,
  ]);

  const cellFromClick = e => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * canvas.height) / rect.height;
    const c = Math.floor(x / (tileSize * zoom));
    const r = Math.floor(y / (tileSize * zoom));
    if (c < 0 || r < 0 || c >= cols || r >= rows) return null;
    return [c, r];
  };

  const handleCanvasClick = e => {
    const cell = cellFromClick(e);
    if (!cell) return;
    if (assignMode && selectedTexture) {
      bundle.updateTileset(`Assign ${selectedTexture} to (${cell[0]}, ${cell[1]})`, cur => ({
        ...cur,
        textures: { ...(cur.textures || {}), [selectedTexture]: cell },
      }));
      setAssignMode(false);
      return;
    }
    const existing = Object.entries(textures).find(
      ([, p]) => Array.isArray(p) && p[0] === cell[0] && p[1] === cell[1]
    );
    if (existing) {
      onSelectTexture(existing[0]);
    } else {
      const base = `TEX_${cell[0]}_${cell[1]}`;
      let name = base;
      let idx = 2;
      while (name in textures) name = `${base}_${idx++}`;
      bundle.updateTileset(`Add texture "${name}"`, cur => ({
        ...cur,
        textures: { ...(cur.textures || {}), [name]: cell },
      }));
      onSelectTexture(name);
    }
  };

  const smartAutoSlice = () => {
    const used = new Set(
      Object.values(textures).map(p => (Array.isArray(p) ? `${p[0]},${p[1]}` : ''))
    );
    const added = {};
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (used.has(`${c},${r}`)) continue;
        if (!isCellOpaque(atlasImage, c, r, tileSize)) continue;
        let name = `TILE_${r}_${c}`;
        let idx = 2;
        while (name in textures || name in added) name = `TILE_${r}_${c}_${idx++}`;
        added[name] = [c, r];
      }
    }
    const count = Object.keys(added).length;
    if (count > 0) {
      bundle.updateTileset(`Smart auto-slice ${count} textures`, cur => ({
        ...cur,
        textures: { ...(cur.textures || {}), ...added },
      }));
      onSelectTexture(Object.keys(added)[0]);
    }
  };

  const flags = ts?.tileMetadata?.[selectedTexture]?.flags || {};
  const sideTex = ts?.sideTextures?.[selectedTexture] || '';
  const emissiveVal = Number(ts?.emissive?.[selectedTexture] || 0);
  const wetnessVal = Number(ts?.wetness?.[selectedTexture] || 0);
  const reflectivenessVal = Number(ts?.reflectiveness?.[selectedTexture] || 0);
  const emitterPreset = ts?.tileEmitters?.[selectedTexture]?.preset || '';
  const isLocalTexture = Boolean(selectedTexture && bundle.tileset?.textures?.[selectedTexture]);

  const handleAutoSliceFullGrid = () => {
    const res = autoSliceFullSheet({
      sheetWidth: sheetW,
      sheetHeight: sheetH,
      tileSize,
      existingTextures: textures,
      skipOccupied: true,
    });
    if (res.added > 0) {
      bundle.updateTileset(`Auto-slice full grid (${res.added} textures)`, cur => ({
        ...cur,
        textures: res.textures,
      }));
      const firstNew = Object.keys(res.textures).find(k => !(k in textures));
      if (firstNew) onSelectTexture(firstNew);
    }
  };

  const handleImportFile = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importThirdPartyTileset(text);
      bundle.updateTileset(`Import tileset from ${file.name}`, cur => ({
        ...cur,
        ...(imported.tileSize ? { tileSize: imported.tileSize } : {}),
        ...(imported.sheetSize ? { sheetSize: imported.sheetSize } : {}),
        textures: { ...(cur.textures || {}), ...(imported.textures || {}) },
        ...(imported.animations
          ? { animations: { ...(cur.animations || {}), ...imported.animations } }
          : {}),
      }));
      const firstImported = Object.keys(imported.textures || {})[0];
      if (firstImported) onSelectTexture(firstImported);
      onError('');
    } catch (err) {
      onError(`Failed to import tileset: ${err?.message || err}`);
    }
  };

  const handleDeleteTexture = () => {
    if (!selectedTexture || !isLocalTexture) return;
    const remaining = Object.keys(bundle.tileset?.textures || {}).filter(
      n => n !== selectedTexture
    );
    bundle.updateTileset(`Delete texture "${selectedTexture}"`, cur => {
      const nextTextures = { ...(cur.textures || {}) };
      delete nextTextures[selectedTexture];
      const nextSide = { ...(cur.sideTextures || {}) };
      delete nextSide[selectedTexture];
      for (const [k, v] of Object.entries(nextSide)) {
        if (v === selectedTexture) delete nextSide[k];
      }
      const nextEmissive = { ...(cur.emissive || {}) };
      delete nextEmissive[selectedTexture];
      const nextWetness = { ...(cur.wetness || {}) };
      delete nextWetness[selectedTexture];
      const nextReflectiveness = { ...(cur.reflectiveness || {}) };
      delete nextReflectiveness[selectedTexture];
      const nextLights = { ...(cur.tileLights || {}) };
      delete nextLights[selectedTexture];
      const nextEmitters = { ...(cur.tileEmitters || {}) };
      delete nextEmitters[selectedTexture];
      const nextMeta = { ...(cur.tileMetadata || {}) };
      delete nextMeta[selectedTexture];
      return {
        ...cur,
        textures: nextTextures,
        sideTextures: nextSide,
        emissive: nextEmissive,
        wetness: nextWetness,
        reflectiveness: nextReflectiveness,
        tileLights: nextLights,
        tileEmitters: nextEmitters,
        tileMetadata: nextMeta,
      };
    });
    onSelectTexture(remaining[0] || '');
  };

  return (
    <section className="px-ts-pane px-ts-pane--atlas" aria-label="Atlas and materials workbench">
      {/* Left Sidebar: Texture Palette */}
      <aside className="px-ts-sidebar">
        <div className="px-ts-row">
          <Input
            placeholder="Filter textures…"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            aria-label="Filter atlas textures"
          />
          <Button
            size="small"
            variant="primary"
            onClick={() => {
              let name = `TEXTURE_${textureNames.length + 1}`;
              let i = 2;
              while (name in textures) name = `TEXTURE_${textureNames.length + i++}`;
              bundle.updateTileset(`Add texture "${name}"`, cur => ({
                ...cur,
                textures: { ...(cur.textures || {}), [name]: [0, 0] },
              }));
              onSelectTexture(name);
            }}
          >
            + Add
          </Button>
        </div>

        <Button size="small" variant="secondary" onClick={smartAutoSlice}>
          Smart Auto-Slice Atlas
        </Button>

        <CollapsibleSection title="Atlas Settings & Import" defaultOpen={false}>
          <div className="px-ts-list">
            <label className="px-ts-field">
              <span>Tile Size (px)</span>
              <InputNumber
                size="sm"
                min={1}
                max={256}
                value={tileSize}
                onChange={val =>
                  bundle.updateTileset('Change atlas tileSize', cur => ({
                    ...cur,
                    tileSize: clamp(Math.trunc(Number(val) || 16), 1, 256),
                  }))
                }
              />
            </label>
            <div className="px-ts-row">
              <label className="px-ts-field">
                <span>Sheet W</span>
                <InputNumber
                  size="sm"
                  min={tileSize}
                  max={4096}
                  value={sheetW}
                  onChange={val =>
                    bundle.updateTileset('Change atlas sheet width', cur => ({
                      ...cur,
                      sheetSize: [clamp(Math.trunc(Number(val) || sheetW), tileSize, 4096), sheetH],
                    }))
                  }
                />
              </label>
              <label className="px-ts-field">
                <span>Sheet H</span>
                <InputNumber
                  size="sm"
                  min={tileSize}
                  max={4096}
                  value={sheetH}
                  onChange={val =>
                    bundle.updateTileset('Change atlas sheet height', cur => ({
                      ...cur,
                      sheetSize: [sheetW, clamp(Math.trunc(Number(val) || sheetH), tileSize, 4096)],
                    }))
                  }
                />
              </label>
            </div>
            <Button size="small" variant="secondary" onClick={handleAutoSliceFullGrid}>
              Auto-Slice Full Grid
            </Button>
            <input
              ref={importInputRef}
              type="file"
              accept=".tsj,.tsx,.json"
              style={{ display: 'none' }}
              aria-label="Import external tileset file"
              onChange={handleImportFile}
            />
            <Button size="small" variant="ghost" onClick={() => importInputRef.current?.click()}>
              Import .tsj / .tsx / Aseprite / TP…
            </Button>
          </div>
        </CollapsibleSection>

        <div className="px-ts-list">
          {filteredNames.map(name => (
            <button
              key={name}
              type="button"
              className={`px-ts-list-item${name === selectedTexture ? ' is-selected' : ''}`}
              onClick={() => onSelectTexture(name)}
            >
              <span className="px-ts-row">
                <CellSwatch
                  image={atlasImage}
                  tileSize={tileSize}
                  pos={textures[name]}
                  cols={cols}
                  rows={rows}
                />
                <span>{name}</span>
              </span>
              <span className="px-ts-list-item__meta">
                {textures[name]?.[0]},{textures[name]?.[1]}
              </span>
            </button>
          ))}
        </div>
      </aside>

      {/* Center Stage: Dominant Interactive Atlas Sheet with Overlay Modes */}
      <div className="px-ts-stage px-ts-stage--fill">
        <div className="px-ts-row px-ts-row--between">
          <div className="px-ts-row">
            <Button
              size="small"
              variant={assignMode ? 'primary' : 'secondary'}
              disabled={!selectedTexture}
              onClick={() => setAssignMode(v => !v)}
            >
              {assignMode ? `Click cell for ${selectedTexture}` : 'Reassign Cell'}
            </Button>
            {['all', 'emissive', 'cliffs', 'unused'].map(mode => (
              <Button
                key={mode}
                size="small"
                variant={overlayMode === mode ? 'primary' : 'ghost'}
                onClick={() => setOverlayMode(mode)}
              >
                {mode[0].toUpperCase() + mode.slice(1)}
              </Button>
            ))}
          </div>
          <div className="px-ts-row">
            <span className="px-ts-studio__subtitle">
              {cols}×{rows} · {tileSize}px
            </span>
            <Button size="small" variant="ghost" onClick={() => setZoom(z => clamp(z - 1, 1, 8))}>
              −
            </Button>
            <span>{zoom}×</span>
            <Button size="small" variant="ghost" onClick={() => setZoom(z => clamp(z + 1, 1, 8))}>
              +
            </Button>
          </div>
        </div>

        <div className="px-ts-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="px-ts-atlas-canvas"
            aria-label="Interactive tileset atlas"
            onClick={handleCanvasClick}
          />
        </div>
      </div>

      {/* Right Inspector: Live Material Preview + Mapping + 2.5HD Material Properties */}
      <aside className="px-ts-inspector">
        {selectedTexture ? (
          <>
            <div className="px-ts-card">
              <div className="px-ts-row px-ts-row--between">
                <h4 className="px-ts-card__title">Live Texture &amp; 3D Preview</h4>
                <span className="px-ts-pill">
                  ({pos[0] ?? 0}, {pos[1] ?? 0})
                </span>
              </div>
              <div className="px-ts-material-preview">
                <div className="px-ts-material-preview__swatches">
                  <div className="px-ts-material-preview__swatch-box">
                    <CellSwatch
                      image={atlasImage}
                      tileSize={tileSize}
                      pos={pos}
                      cols={cols}
                      rows={rows}
                      large
                    />
                    <span className="px-ts-studio__subtitle">Top</span>
                  </div>
                  {sideTex && textures[sideTex] && (
                    <div className="px-ts-material-preview__swatch-box">
                      <CellSwatch
                        image={atlasImage}
                        tileSize={tileSize}
                        pos={textures[sideTex]}
                        cols={cols}
                        rows={rows}
                      />
                      <span className="px-ts-studio__subtitle">Cliff</span>
                    </div>
                  )}
                  {emissiveVal > 0 && (
                    <span className="px-ts-pill px-ts-pill--override">
                      Glow {emissiveVal.toFixed(1)}
                    </span>
                  )}
                  {wetnessVal > 0 && (
                    <span className="px-ts-pill px-ts-pill--override">
                      Wet {wetnessVal.toFixed(2)}
                    </span>
                  )}
                  {reflectivenessVal > 0 && (
                    <span className="px-ts-pill px-ts-pill--override">
                      Refl {reflectivenessVal.toFixed(2)}
                    </span>
                  )}
                </div>
                <Tile3DPreview
                  image={atlasImage}
                  tileset={ts}
                  geometry={bundle.resolvedGeometry}
                  tileDef={
                    impactTiles[0] && Array.isArray(bundle.resolvedTiles[impactTiles[0]])
                      ? bundle.resolvedTiles[impactTiles[0]]
                      : [Object.keys(bundle.resolvedGeometry)[0] || 'FLAT', selectedTexture, 0]
                  }
                  size={156}
                />
              </div>
            </div>

            <div className="px-ts-card">
              <h4 className="px-ts-card__title">Texture Identity</h4>
              <div className="px-ts-row">
                <Input
                  value={renameDraft}
                  onChange={e => setRenameDraft(e.target.value)}
                  aria-label="Texture name"
                />
                <Button
                  size="small"
                  variant="secondary"
                  disabled={!renameDraft.trim() || renameDraft.trim() === selectedTexture}
                  onClick={() => {
                    const res = bundle.renameTexture(selectedTexture, renameDraft);
                    if (res.ok) {
                      onSelectTexture(renameDraft.trim());
                      onError('');
                    } else {
                      onError(res.error || 'Could not rename texture.');
                    }
                  }}
                >
                  Rename
                </Button>
              </div>
              <div className="px-ts-row px-ts-row--between">
                <span className="px-ts-studio__subtitle">
                  Used by {impactTiles.length} tile{impactTiles.length === 1 ? '' : 's'}
                </span>
                <Button
                  size="small"
                  variant="primary"
                  onClick={() => onCreateTileForTexture(selectedTexture)}
                >
                  Send to Tile Composer →
                </Button>
              </div>
              {isLocalTexture && (
                <div className="px-ts-row px-ts-row--between">
                  <span className="px-ts-studio__subtitle">Remove from local atlas</span>
                  <Button size="small" variant="danger" onClick={handleDeleteTexture}>
                    Delete Texture
                  </Button>
                </div>
              )}
              <div className="px-ts-row">
                <label className="px-ts-field">
                  <span>Col (X)</span>
                  <InputNumber
                    value={pos[0] ?? 0}
                    onChange={val =>
                      bundle.updateTileset(`Move ${selectedTexture} X`, cur => ({
                        ...cur,
                        textures: {
                          ...(cur.textures || {}),
                          [selectedTexture]: [clamp(val, 0, cols - 1), pos[1] ?? 0],
                        },
                      }))
                    }
                  />
                </label>
                <label className="px-ts-field">
                  <span>Row (Y)</span>
                  <InputNumber
                    value={pos[1] ?? 0}
                    onChange={val =>
                      bundle.updateTileset(`Move ${selectedTexture} Y`, cur => ({
                        ...cur,
                        textures: {
                          ...(cur.textures || {}),
                          [selectedTexture]: [pos[0] ?? 0, clamp(val, 0, rows - 1)],
                        },
                      }))
                    }
                  />
                </label>
              </div>
            </div>

            <div className="px-ts-card">
              <h4 className="px-ts-card__title">2.5HD Cliff, Glow &amp; VFX</h4>
              <label className="px-ts-field">
                <span>Cliff Auto-Skirt (sideTexture)</span>
                <select
                  className="ps-input"
                  value={sideTex}
                  onChange={e =>
                    bundle.updateTileset(`Set sideTexture for ${selectedTexture}`, cur => {
                      const next = { ...(cur.sideTextures || {}) };
                      if (e.target.value) next[selectedTexture] = e.target.value;
                      else delete next[selectedTexture];
                      return { ...cur, sideTextures: next };
                    })
                  }
                >
                  <option value="">(auto fallback)</option>
                  {textureNames.map(n => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>

              <label className="px-ts-field">
                <span>Emissive Glow: {emissiveVal.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={emissiveVal}
                  onChange={e => {
                    const v = Number(e.target.value);
                    bundle.updateTileset(`Set emissive for ${selectedTexture}`, cur => {
                      const next = { ...(cur.emissive || {}) };
                      if (v > 0) next[selectedTexture] = v;
                      else delete next[selectedTexture];
                      return { ...cur, emissive: next };
                    });
                  }}
                />
              </label>

              <label className="px-ts-field">
                <span>Wetness: {wetnessVal.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={wetnessVal}
                  onChange={e => {
                    const v = Number(e.target.value);
                    bundle.updateTileset(`Set wetness for ${selectedTexture}`, cur => {
                      const next = { ...(cur.wetness || {}) };
                      if (v > 0) next[selectedTexture] = v;
                      else delete next[selectedTexture];
                      return { ...cur, wetness: next };
                    });
                  }}
                />
              </label>

              <label className="px-ts-field">
                <span>Reflectiveness: {reflectivenessVal.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={reflectivenessVal}
                  onChange={e => {
                    const v = Number(e.target.value);
                    bundle.updateTileset(`Set reflectiveness for ${selectedTexture}`, cur => {
                      const next = { ...(cur.reflectiveness || {}) };
                      if (v > 0) next[selectedTexture] = v;
                      else delete next[selectedTexture];
                      return { ...cur, reflectiveness: next };
                    });
                  }}
                />
              </label>

              <label className="px-ts-field">
                <span>Particle Emitter</span>
                <select
                  className="ps-input"
                  value={emitterPreset}
                  onChange={e =>
                    bundle.updateTileset(`Set emitter for ${selectedTexture}`, cur => {
                      const next = { ...(cur.tileEmitters || {}) };
                      if (e.target.value)
                        next[selectedTexture] = { preset: e.target.value, rate: 4 };
                      else delete next[selectedTexture];
                      return { ...cur, tileEmitters: next };
                    })
                  }
                >
                  <option value="">(none)</option>
                  {EMITTER_PRESETS.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <div className="px-ts-row">
                {TERRAIN_FLAGS.map(flag => (
                  <label key={flag} className="px-ts-row">
                    <input
                      type="checkbox"
                      checked={Boolean(flags[flag])}
                      onChange={e =>
                        bundle.updateTileset(`Toggle ${flag} on ${selectedTexture}`, cur => {
                          const meta = { ...(cur.tileMetadata || {}) };
                          const entry = { ...(meta[selectedTexture] || {}) };
                          entry.flags = { ...(entry.flags || {}), [flag]: e.target.checked };
                          meta[selectedTexture] = entry;
                          return { ...cur, tileMetadata: meta };
                        })
                      }
                    />
                    <span>{flag}</span>
                  </label>
                ))}
              </div>
            </div>
          </>
        ) : (
          <p className="px-ts-empty">Select a texture from the atlas to inspect materials.</p>
        )}
      </aside>
    </section>
  );
}
