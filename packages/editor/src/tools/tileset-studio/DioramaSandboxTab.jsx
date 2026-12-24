/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input } from '@pixospritz/ui';
import {
  buildViewportCameraMatrices,
  createViewportState,
  createViewportTextureFromImage,
  disposeViewportState,
  initViewportProgram,
  loadViewportAtlasTexture,
  renderViewportFrame,
} from 'pixospritz-core/engine/core/render/viewport/UnifiedViewportRenderer.js';
import { TileRowThumb } from './lib/TileEditorPreviews.jsx';

const SANDBOX_SIZE = 5;

const ATMOSPHERE_PRESETS = {
  day: {
    label: 'Sunlit Day',
    sunDirection: [0.45, -0.55, 0.72],
    sunColor: [1.0, 0.96, 0.88],
    sunIntensity: 0.78,
    skyAmbient: [0.7, 0.8, 0.94],
    groundAmbient: [0.38, 0.36, 0.44],
    fogEnabled: false,
  },
  twilight: {
    label: 'Twilight',
    sunDirection: [0.65, -0.35, 0.42],
    sunColor: [1.0, 0.72, 0.48],
    sunIntensity: 0.68,
    skyAmbient: [0.42, 0.44, 0.68],
    groundAmbient: [0.22, 0.18, 0.3],
    fogEnabled: true,
    fogColor: [0.16, 0.14, 0.28],
    fogNear: 9,
    fogFar: 30,
  },
  lantern: {
    label: 'Lantern Night',
    sunDirection: [0.2, -0.4, 0.85],
    sunColor: [0.45, 0.56, 0.85],
    sunIntensity: 0.38,
    skyAmbient: [0.2, 0.24, 0.38],
    groundAmbient: [0.12, 0.12, 0.18],
    fogEnabled: true,
    fogColor: [0.06, 0.08, 0.16],
    fogNear: 7,
    fogFar: 24,
  },
};

function makeInitialHeights(terraced) {
  const out = [];
  for (let y = 0; y < SANDBOX_SIZE; y++) {
    const row = [];
    for (let x = 0; x < SANDBOX_SIZE; x++) {
      if (!terraced) {
        row.push(0);
      } else if (x === 2 && y === 2) {
        row.push(2);
      } else if (x >= 1 && x <= 3 && y >= 1 && y <= 3) {
        row.push(1);
      } else {
        row.push(0);
      }
    }
    out.push(row);
  }
  return out;
}

/**
 * Tab 4 — Live 2.5HD Diorama Sandbox (powered by canonical `UnifiedViewportRenderer`)
 * + Interactive 5×5 Tile Painter & Height Sculptor + Unified Cross-File Diagnostics.
 *
 * @param {{
 *   bundle: import('./tilesetBundle.js').TilesetBundle,
 *   selectedTile: string,
 *   atlasSrc: string | null,
 *   atlasImage: HTMLImageElement | null,
 *   diagnostics: Array<Record<string, any>>,
 *   onJumpToIssue: (issue: Record<string, any>) => void,
 * }} props
 * @returns {JSX.Element}
 */
export function DioramaSandboxTab({
  bundle,
  selectedTile,
  atlasSrc,
  atlasImage,
  diagnostics,
  onJumpToIssue,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const glStateRef = useRef(null);
  const dragRef = useRef(null);

  const [presetKey, setPresetKey] = useState('twilight');
  const [terraced, setTerraced] = useState(true);
  const [cameraState, setCameraState] = useState({
    yaw: 45,
    pitch: 38,
    distance: 10.5,
    centerX: SANDBOX_SIZE * 0.5,
    centerY: SANDBOX_SIZE * 0.5,
  });
  const [webglReady, setWebglReady] = useState(false);
  const [atlasTick, setAtlasTick] = useState(0);
  const [viewportSize, setViewportSize] = useState({ width: 640, height: 420 });
  const [brushMode, setBrushMode] = useState('paint'); // 'paint' | 'raise' | 'lower'
  const [brushSearch, setBrushSearch] = useState('');

  const resolvedTiles = bundle.resolvedTiles;
  const resolvedGeometry = bundle.resolvedGeometry;
  const resolvedTileset = bundle.resolvedTileset;
  const tileNames = useMemo(() => Object.keys(resolvedTiles), [resolvedTiles]);
  const [brushTile, setBrushTile] = useState(() => selectedTile || tileNames[0] || '');

  useEffect(() => {
    if (selectedTile && tileNames.includes(selectedTile)) {
      setBrushTile(selectedTile);
    } else if ((!brushTile || !tileNames.includes(brushTile)) && tileNames[0]) {
      setBrushTile(tileNames[0]);
    }
  }, [selectedTile, tileNames, brushTile]);

  const primaryTile = brushTile || tileNames[0] || '';
  const secondaryTile = tileNames.find(t => t !== primaryTile) || primaryTile;

  // Editable 5x5 grid so creators can paint tiles and sculpt heights interactively
  const [customCells, setCustomCells] = useState(null);
  const [customHeights, setCustomHeights] = useState(() => makeInitialHeights(true));

  const cells = useMemo(() => {
    if (customCells) return customCells;
    const out = [];
    for (let y = 0; y < SANDBOX_SIZE; y++) {
      const row = [];
      for (let x = 0; x < SANDBOX_SIZE; x++) {
        const isCenter = x >= 1 && x <= 3 && y >= 1 && y <= 3;
        row.push(isCenter ? primaryTile : secondaryTile);
      }
      out.push(row);
    }
    return out;
  }, [customCells, primaryTile, secondaryTile]);

  // Keep canvas buffer aspect ratio locked 1:1 to its CSS box via ResizeObserver
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(240, Math.round(rect.height));
      setViewportSize(prev =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h }
      );
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  // Non-passive wheel listener so scroll-to-zoom never scrolls the parent pane or logs passive warnings
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const onWheel = e => {
      e.preventDefault();
      setCameraState(c => ({
        ...c,
        distance: Math.max(5, Math.min(20, c.distance * (e.deltaY > 0 ? 1.08 : 0.92))),
      }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  // Initialize WebGL2 program once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      setWebglReady(false);
      return undefined;
    }
    const state = createViewportState();
    glStateRef.current = state;
    initViewportProgram(state, gl, null, () => setAtlasTick(t => t + 1));
    setWebglReady(true);
    setAtlasTick(t => t + 1);

    return () => {
      disposeViewportState(state);
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // ignore if context already lost
      }
      glStateRef.current = null;
    };
  }, []);

  // Upload atlas texture immediately when atlasImage is already loaded, or fall back to async atlasSrc
  useEffect(() => {
    if (!webglReady) return undefined;
    const state = glStateRef.current;
    if (!state?.gl) return undefined;

    if (atlasImage && (atlasImage.naturalWidth || atlasImage.width) > 0) {
      if (state.texture) state.gl.deleteTexture(state.texture);
      state.texture = createViewportTextureFromImage(state.gl, atlasImage);
      state.atlasSize = [
        atlasImage.naturalWidth || atlasImage.width,
        atlasImage.naturalHeight || atlasImage.height,
      ];
      state.staticMesh.deps = null;
      setAtlasTick(t => t + 1);
      return undefined;
    }

    if (!atlasSrc) return undefined;
    return loadViewportAtlasTexture(state, atlasSrc, () => setAtlasTick(t => t + 1));
  }, [atlasImage, atlasSrc, webglReady]);

  // Render live 2.5HD frame whenever camera, atlas, layout size, lighting, or painted cells change
  useEffect(() => {
    const canvas = canvasRef.current;
    const state = glStateRef.current;
    if (!canvas || !state?.gl || !state?.program || !primaryTile) return;
    const gl = state.gl;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const drawW = Math.max(1, Math.round(viewportSize.width * dpr));
    const drawH = Math.max(1, Math.round(viewportSize.height * dpr));
    if (canvas.width !== drawW || canvas.height !== drawH) {
      canvas.width = drawW;
      canvas.height = drawH;
    }

    gl.viewport(0, 0, drawW, drawH);
    const bg =
      presetKey === 'day'
        ? [0.16, 0.28, 0.46, 1.0]
        : presetKey === 'twilight'
          ? [0.11, 0.1, 0.2, 1.0]
          : [0.05, 0.07, 0.13, 1.0];
    gl.clearColor(bg[0], bg[1], bg[2], bg[3]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const camera = {
      centerX: cameraState.centerX,
      centerY: cameraState.centerY,
      centerZ: 0.75,
      distance: cameraState.distance,
      angleX: ((cameraState.pitch ?? 38) * Math.PI) / 180,
      angleY: ((cameraState.yaw ?? 35) * Math.PI) / 180,
      fov: 38,
    };
    const { projectionMatrix, viewMatrix, cameraPos } = buildViewportCameraMatrices(
      camera,
      '3D',
      drawW,
      drawH
    );

    const atmo = ATMOSPHERE_PRESETS[presetKey] || ATMOSPHERE_PRESETS.twilight;
    const lights =
      presetKey === 'lantern'
        ? [
            {
              type: 'point',
              pos: [2.5, 2.5, 3.0],
              color: [1.0, 0.74, 0.35],
              attenuation: [1.0, 0.22, 0.06],
            },
          ]
        : [];

    renderViewportFrame(state, gl, projectionMatrix, viewMatrix, camera, true, cameraPos, {
      cells,
      heights: customHeights,
      attributes: [],
      tiles: resolvedTiles,
      geometry: resolvedGeometry,
      tileset: resolvedTileset,
      objects: [],
      lights,
      lightsEnabled: true,
      shadowsEnabled: true,
      texturesEnabled: true,
      atmosphereEnabled: true,
      atmosphere: atmo,
      viewMode: '3D',
    });
  }, [
    webglReady,
    atlasTick,
    viewportSize,
    cells,
    customHeights,
    resolvedTiles,
    resolvedGeometry,
    resolvedTileset,
    presetKey,
    cameraState,
    primaryTile,
  ]);

  const applyCellBrush = useCallback(
    (x, y) => {
      if (brushMode === 'paint' && primaryTile) {
        setCustomCells(prev => {
          const base = prev ? prev.map(r => [...r]) : cells.map(r => [...r]);
          base[y][x] = primaryTile;
          return base;
        });
      } else if (brushMode === 'raise') {
        setCustomHeights(prev => {
          const next = prev.map(r => [...r]);
          next[y][x] = Math.min(4, (next[y][x] ?? 0) + 0.5);
          return next;
        });
      } else if (brushMode === 'lower') {
        setCustomHeights(prev => {
          const next = prev.map(r => [...r]);
          next[y][x] = Math.max(0, (next[y][x] ?? 0) - 0.5);
          return next;
        });
      }
    },
    [brushMode, primaryTile, cells]
  );

  return (
    <section
      className="px-ts-pane px-ts-pane--sandbox"
      aria-label="2.5HD diorama sandbox and issues"
    >
      {/* Left/Center: Expansive Undistorted 2.5HD WebGL2 Viewport */}
      <div className="px-ts-stage px-ts-stage--fill">
        <div className="px-ts-row px-ts-row--between">
          <div className="px-ts-row">
            <strong>Live 2.5HD Diorama Sandbox</strong>
            <span className="px-ts-studio__subtitle">
              Left-drag orbit · Right/Alt-drag pan · Scroll zoom
            </span>
          </div>
          <div className="px-ts-row">
            {Object.entries(ATMOSPHERE_PRESETS).map(([key, item]) => (
              <Button
                key={key}
                size="small"
                variant={presetKey === key ? 'primary' : 'ghost'}
                onClick={() => setPresetKey(key)}
              >
                {item.label}
              </Button>
            ))}
            <Button
              size="small"
              variant="ghost"
              onClick={() =>
                setCameraState({
                  yaw: 45,
                  pitch: 38,
                  distance: 10.5,
                  centerX: SANDBOX_SIZE * 0.5,
                  centerY: SANDBOX_SIZE * 0.5,
                })
              }
            >
              Reset View
            </Button>
          </div>
        </div>

        <div ref={wrapRef} className="px-ts-sandbox-wrap">
          <canvas
            ref={canvasRef}
            className="px-ts-sandbox-canvas"
            aria-label="5 by 5 2.5HD diorama sandbox preview"
            onContextMenu={e => e.preventDefault()}
            onPointerDown={e => {
              const mode =
                e.button === 1 || e.button === 2 || e.altKey || e.shiftKey ? 'pan' : 'orbit';
              dragRef.current = { x: e.clientX, y: e.clientY, mode };
              e.currentTarget.setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={e => {
              if (!dragRef.current) return;
              const dx = e.clientX - dragRef.current.x;
              const dy = e.clientY - dragRef.current.y;
              dragRef.current.x = e.clientX;
              dragRef.current.y = e.clientY;
              if (dragRef.current.mode === 'pan') {
                setCameraState(c => {
                  const yawRad = (c.yaw * Math.PI) / 180;
                  const speed = c.distance * 0.0028;
                  const rightX = Math.cos(yawRad);
                  const rightY = -Math.sin(yawRad);
                  const downX = Math.sin(yawRad);
                  const downY = Math.cos(yawRad);
                  return {
                    ...c,
                    centerX: Math.max(
                      0,
                      Math.min(SANDBOX_SIZE, c.centerX - (rightX * dx + downX * dy) * speed)
                    ),
                    centerY: Math.max(
                      0,
                      Math.min(SANDBOX_SIZE, c.centerY - (rightY * dx + downY * dy) * speed)
                    ),
                  };
                });
              } else {
                setCameraState(c => ({
                  ...c,
                  yaw: (c.yaw - dx * 0.5 + 360) % 360,
                  pitch: Math.max(12, Math.min(80, c.pitch + dy * 0.35)),
                }));
              }
            }}
            onPointerUp={e => {
              dragRef.current = null;
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
          />
          {!primaryTile && (
            <div className="px-ts-sandbox-empty">
              Add at least one composite tile in <strong>2. Tile Composer</strong> to preview the
              5×5 diorama.
            </div>
          )}
        </div>
      </div>

      {/* Right Dock: Interactive 5x5 Sculpt/Paint Pad + Unified Diagnostics */}
      <aside className="px-ts-inspector">
        <div className="px-ts-card">
          <div className="px-ts-row px-ts-row--between">
            <h4 className="px-ts-card__title">5×5 Diorama Painter</h4>
            <Button
              size="small"
              variant="ghost"
              onClick={() => {
                const nextTerraced = !terraced;
                setTerraced(nextTerraced);
                setCustomHeights(makeInitialHeights(nextTerraced));
                setCustomCells(null);
              }}
            >
              {terraced ? 'Flatten' : 'Terrace'}
            </Button>
          </div>

          <div className="px-ts-row">
            <Button
              size="small"
              variant={brushMode === 'paint' ? 'primary' : 'ghost'}
              onClick={() => setBrushMode('paint')}
            >
              Paint Tile
            </Button>
            <Button
              size="small"
              variant={brushMode === 'raise' ? 'primary' : 'ghost'}
              onClick={() => setBrushMode('raise')}
            >
              Raise +Z
            </Button>
            <Button
              size="small"
              variant={brushMode === 'lower' ? 'primary' : 'ghost'}
              onClick={() => setBrushMode('lower')}
            >
              Lower −Z
            </Button>
          </div>

          <div className="px-ts-mini-grid" role="grid" aria-label="5 by 5 diorama cell painter">
            {cells.map((row, y) =>
              row.map((tileName, x) => {
                const firstTex = resolvedTiles[tileName]?.[1];
                return (
                  <button
                    key={`${x},${y}`}
                    type="button"
                    className={`px-ts-mini-cell${tileName === primaryTile ? ' is-primary' : ''}`}
                    title={`(${x},${y}) ${tileName || 'Empty'} · Z=${customHeights[y]?.[x] ?? 0}`}
                    aria-label={`Cell ${x},${y}: ${tileName || 'Empty'}, height ${customHeights[y]?.[x] ?? 0}`}
                    onClick={() => applyCellBrush(x, y)}
                  >
                    <TileRowThumb
                      atlasImage={atlasImage}
                      tilesetData={resolvedTileset}
                      textureName={firstTex}
                    />
                    <span className="px-ts-mini-cell__z">{customHeights[y]?.[x] ?? 0}</span>
                  </button>
                );
              })
            )}
          </div>

          {tileNames.length > 0 && (
            <>
              {tileNames.length > 16 && (
                <Input
                  size="small"
                  placeholder="Filter tile brushes…"
                  value={brushSearch}
                  onChange={e => setBrushSearch(e.target.value)}
                  aria-label="Filter sandbox tile brushes"
                />
              )}
              <div className="px-ts-swatch-strip" aria-label="Sandbox tile brush palette">
                {(brushSearch.trim()
                  ? tileNames.filter(name =>
                      name.toLowerCase().includes(brushSearch.trim().toLowerCase())
                    )
                  : tileNames
                ).map(name => {
                  const firstTex = resolvedTiles[name]?.[1];
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`px-ts-chip-swatch${name === primaryTile ? ' is-selected' : ''}`}
                      onClick={() => {
                        setBrushTile(name);
                        setBrushMode('paint');
                      }}
                    >
                      <TileRowThumb
                        atlasImage={atlasImage}
                        tilesetData={resolvedTileset}
                        textureName={firstTex}
                      />
                      <span>{name}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="px-ts-card">
          <div className="px-ts-row px-ts-row--between">
            <h4 className="px-ts-card__title">Bundle Diagnostics ({diagnostics.length})</h4>
            {diagnostics.length === 0 ? (
              <span className="px-ts-pill px-ts-pill--ok">All Clean</span>
            ) : (
              <span className="px-ts-pill px-ts-pill--error">{diagnostics.length} issues</span>
            )}
          </div>

          {diagnostics.length === 0 ? (
            <p className="px-ts-empty">
              No cross-file issues across atlas, geometry bricks, composite tiles, or extends packs.
            </p>
          ) : (
            <div className="px-ts-list">
              {diagnostics.map(issue => (
                <div key={issue.id} className="px-ts-issue-row">
                  <div>
                    <span
                      className={`px-ts-pill${issue.severity === 'error' ? ' px-ts-pill--error' : ''}`}
                    >
                      {issue.scope}
                    </span>{' '}
                    <span>{issue.message}</span>
                  </div>
                  <Button size="small" variant="ghost" onClick={() => onJumpToIssue(issue)}>
                    Inspect →
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </section>
  );
}
