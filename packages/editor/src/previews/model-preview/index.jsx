/*
 * ---------------------------------------------------------------
 *                 PixoSpritz – Editor – Model Preview
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * This component previews 3D models packaged within a PixoSpritz
 * zip archive using our self-contained offline WebGL2 renderer for
 * OBJ, GLTF, and GLB files, with skeletal animation playback
 * controls and a GLTF
 * rigging/skeleton & scene inspector.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { createGltfWebGLViewer, parse3DModelAsset } from './gltfWebGLRenderer.js';

const EMPTY_TEXTURES = {};
const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 1.5, 2];
const FORMAT_SNIFF_BYTE_LIMIT = 8192;
const GLB_HEADER_BYTES = 20;
const GLB_JSON_CHUNK_TYPE = 0x4e4f534a;
const MAX_SKELETON_DEPTH = 24;
const DEFAULT_ORBIT_PITCH_DEG = 20;
const AUTO_ROTATE_DEG_PER_SEC = 36;
const MAX_FRAME_DT_SEC = 0.1;
const UI_TIMELINE_SYNC_MS = 80;

/**
 * Checks whether text content resembles Wavefront OBJ syntax.
 * @param {unknown} content - Candidate file content.
 * @returns {boolean}
 */
function isOBJContent(content) {
  if (typeof content !== 'string') return false;
  if (content.startsWith('data:') || /^[a-zA-Z]+:\/\//.test(content)) return false;
  const sample = content.slice(0, FORMAT_SNIFF_BYTE_LIMIT);
  if (/(^|\n)\s*(#|mtllib|newmtl|o\s|g\s|v\s|vt\s|vn\s|f\s|usemtl)/i.test(sample)) {
    return true;
  }
  return false;
}

/**
 * Checks whether content is an MTL material file rather than renderable geometry.
 * @param {unknown} content - Candidate file content.
 * @param {string} [fileName] - Optional filename hint.
 * @returns {boolean}
 */
function isMTLOnly(content, fileName) {
  if (fileName && /\.mtl$/i.test(fileName.trim())) return true;
  if (typeof content !== 'string') return false;
  if (content.startsWith('data:') || /^[a-zA-Z]+:\/\//.test(content)) return false;
  const sample = content.slice(0, FORMAT_SNIFF_BYTE_LIMIT);
  const hasNewmtl = /(^|\n)\s*newmtl\s+\S/i.test(sample);
  const hasGeometry = /(^|\n)\s*(v\s|vt\s|vn\s|f\s)/i.test(sample);
  return hasNewmtl && !hasGeometry;
}

/**
 * Decode GLTF JSON or GLB binary JSON chunk from a data URI so we can
 * inspect animations, skins, bone/joint hierarchies, meshes, and materials.
 * @param {React.ReactNode} content - Content.
 * @returns {Object|null}
 */
function decodeGltfMetadata(content) {
  if (typeof content !== 'string' || !content.startsWith('data:')) return null;
  try {
    const commaIdx = content.indexOf(',');
    if (commaIdx < 0) return null;
    const header = content.slice(0, commaIdx);
    const payload = content.slice(commaIdx + 1);
    if (!header.includes(';base64')) return null;

    const binaryStr = atob(payload);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

    let jsonObj = null;
    if (
      header.includes('model/gltf-binary') ||
      (bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46)
    ) {
      if (bytes.length >= GLB_HEADER_BYTES) {
        const view = new DataView(bytes.buffer);
        const chunk0Len = view.getUint32(12, true);
        const chunk0Type = view.getUint32(16, true);
        if (chunk0Type === GLB_JSON_CHUNK_TYPE && GLB_HEADER_BYTES + chunk0Len <= bytes.length) {
          const jsonText = new TextDecoder().decode(
            bytes.subarray(GLB_HEADER_BYTES, GLB_HEADER_BYTES + chunk0Len)
          );
          jsonObj = JSON.parse(jsonText);
        }
      }
    } else {
      const jsonText = new TextDecoder().decode(bytes);
      jsonObj = JSON.parse(jsonText);
    }

    if (!jsonObj || typeof jsonObj !== 'object') return null;

    const nodes = Array.isArray(jsonObj.nodes) ? jsonObj.nodes : [];
    const animations = (Array.isArray(jsonObj.animations) ? jsonObj.animations : []).map(
      (anim, i) => ({
        index: i,
        name: anim.name || `Clip ${i + 1}`,
        channels: anim.channels?.length || 0,
        samplers: anim.samplers?.length || 0,
      })
    );

    const skins = (Array.isArray(jsonObj.skins) ? jsonObj.skins : []).map((skin, i) => {
      const jointIndices = Array.isArray(skin.joints) ? skin.joints : [];
      const jointSet = new Set(jointIndices);
      const childSet = new Set();
      for (const jIdx of jointIndices) {
        const children = nodes[jIdx]?.children || [];
        for (const c of children) {
          if (jointSet.has(c)) childSet.add(c);
        }
      }
      const roots = jointIndices.filter(jIdx => !childSet.has(jIdx));
      const tree = [];
      const visit = (idx, depth, visited = new Set()) => {
        if (visited.has(idx) || depth > MAX_SKELETON_DEPTH) return;
        visited.add(idx);
        const node = nodes[idx] || {};
        tree.push({
          index: idx,
          name: node.name || `Joint_${idx}`,
          depth,
        });
        for (const c of node.children || []) {
          if (jointSet.has(c)) visit(c, depth + 1, visited);
        }
      };
      for (const r of roots.length ? roots : jointIndices.slice(0, 1)) {
        visit(r, 0);
      }
      return {
        index: i,
        name: skin.name || `Skin ${i + 1}`,
        jointCount: jointIndices.length,
        tree,
      };
    });

    const meshes = (Array.isArray(jsonObj.meshes) ? jsonObj.meshes : []).map((m, i) => ({
      name: m.name || `Mesh ${i + 1}`,
      primitives: m.primitives?.length || 0,
    }));
    const materials = (Array.isArray(jsonObj.materials) ? jsonObj.materials : []).map((m, i) => ({
      name: m.name || `Material ${i + 1}`,
    }));

    return { animations, skins, meshes, materials, nodeCount: nodes.length };
  } catch {
    return null;
  }
}

/**
 * Renders the GltfPreview component.
 * @param {{ content: string, mtlContent: string, textures: Record<string, any>, fileName: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function GltfPreview({ content, mtlContent, textures, fileName, missingBanner, onBakeToSprite }) {
  const canvasRef = useRef(null);
  const viewerRef = useRef(null);
  const meta = useMemo(() => decodeGltfMetadata(content), [content]);
  const parsedAsset = useMemo(() => {
    try {
      return content
        ? parse3DModelAsset(content, {
            fileName,
            mtlText: mtlContent || '',
            textures: textures || EMPTY_TEXTURES,
          })
        : null;
    } catch {
      return null;
    }
  }, [content, fileName, mtlContent, textures]);

  const [clips, setClips] = useState([]);
  const [activeClip, setActiveClip] = useState('');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [autoRotate, setAutoRotate] = useState(false);
  const [exposure, setExposure] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  currentTimeRef.current = currentTime;
  const [duration, setDuration] = useState(0);
  const [webglError, setWebglError] = useState('');
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    Boolean(meta?.skins?.length || meta?.animations?.length)
  );

  useEffect(() => {
    if (parsedAsset?.animations?.length) {
      const names = parsedAsset.animations.map(a => a.name);
      setClips(names);
      setActiveClip(prev => (prev && names.includes(prev) ? prev : names[0]));
      setDuration(parsedAsset.animations[0].duration || 0);
    } else if (meta?.animations?.length) {
      setClips(meta.animations.map(a => a.name));
      setActiveClip(prev => prev || meta.animations[0].name);
      setDuration(0);
    } else {
      setClips([]);
      setActiveClip('');
      setDuration(0);
    }
  }, [parsedAsset, meta]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !parsedAsset) return undefined;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(240, Math.round((rect.width || 480) * dpr));
      canvas.height = Math.max(240, Math.round((rect.height || 360) * dpr));
    };
    resize();
    let viewer;
    try {
      viewer = createGltfWebGLViewer(canvas, parsedAsset, {
        yawDeg: 0,
        pitchDeg: DEFAULT_ORBIT_PITCH_DEG,
        exposure,
        initialClip: activeClip,
      });
      viewerRef.current = viewer;
      setWebglError('');
      viewer.renderFrame({ transparent: false });
      if (textures && Object.keys(textures).length > 0) {
        for (const [texName, uri] of Object.entries(textures)) {
          viewer.attachExternalTexture(uri, texName).catch(() => {});
        }
      }
    } catch (err) {
      setWebglError(err?.message || 'WebGL preview unavailable');
      return undefined;
    }
    const onResize = () => {
      resize();
      viewer.renderFrame({ transparent: false });
    };
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(canvas);
    window.addEventListener('resize', onResize);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      viewer.dispose();
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
  }, [parsedAsset]);

  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return;
    v.setClip(activeClip);
    v.setExposure(exposure);
    const dur = v.getDuration(activeClip) || 0;
    setDuration(dur);
    v.renderFrame({ transparent: false });
  }, [activeClip, exposure]);

  useEffect(() => {
    currentTimeRef.current = 0;
    setCurrentTime(0);
    if (viewerRef.current) {
      viewerRef.current.setTime(0);
      viewerRef.current.renderFrame({ transparent: false });
    }
  }, [activeClip, parsedAsset]);

  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return undefined;
    if (!playing && !autoRotate) return undefined;
    let rafId = 0;
    let last = performance.now();
    let lastUiSync = 0;
    let t = currentTimeRef.current;
    const shouldPause = () =>
      Boolean(
        (typeof window !== 'undefined' && window.__PIXOS_PLAYTEST_ACTIVE__) ||
          (typeof document !== 'undefined' && document.hidden) ||
          (typeof canvasRef.current?.closest === 'function' &&
            canvasRef.current.closest('[hidden]'))
      );

    const tick = now => {
      rafId = 0;
      if (shouldPause()) return;
      const dt = Math.min(MAX_FRAME_DT_SEC, (now - last) / 1000);
      last = now;
      if (playing && clips.length > 0) {
        const dur = v.getDuration(activeClip) || 1;
        t = (t + dt * speed) % dur;
        v.setTime(t);
        currentTimeRef.current = t;
        if (now - lastUiSync >= UI_TIMELINE_SYNC_MS) {
          lastUiSync = now;
          setCurrentTime(t);
        }
      }
      if (autoRotate) {
        const orbit = v.getOrbit();
        v.setOrbit(
          (orbit.yawDeg + dt * AUTO_ROTATE_DEG_PER_SEC) % 360,
          orbit.pitchDeg,
          orbit.distanceScale
        );
      }
      v.renderFrame({ transparent: false });
      rafId = requestAnimationFrame(tick);
    };

    const syncPause = () => {
      if (shouldPause()) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        last = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    window.addEventListener('pixos:playtest-active', syncPause);
    document.addEventListener('visibilitychange', syncPause);
    syncPause();
    return () => {
      window.removeEventListener('pixos:playtest-active', syncPause);
      document.removeEventListener('visibilitychange', syncPause);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [playing, autoRotate, speed, activeClip, clips.length]);

  const resetCamera = () => {
    const v = viewerRef.current;
    if (!v) return;
    v.setOrbit(0, 20, 1.0);
    v.renderFrame({ transparent: false });
  };

  return (
    <div
      className="editor-tool-container"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        overflow: 'hidden',
        padding: '0.75rem',
        gap: '0.5rem',
      }}
    >
      {missingBanner}

      {/* Top Transport & Viewer Controls */}
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap',
          padding: '0.45rem 0.65rem',
          background: 'var(--color-bg-surface)',
          border: '1px solid var(--color-border-default)',
          borderRadius: 'var(--radius-md)',
          fontSize: 12,
          color: 'var(--color-text-primary)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {clips.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setPlaying(p => !p)}
                style={{
                  padding: '3px 9px',
                  borderRadius: 4,
                  border: '1px solid var(--color-border-default)',
                  background: playing ? 'var(--color-warning)' : 'var(--color-success)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                {playing ? '⏸ Pause' : '▶ Play'}
              </button>
              <select
                aria-label="Animation clip"
                value={activeClip}
                onChange={e => setActiveClip(e.target.value)}
                className="ps-input"
                style={{ padding: '3px 6px', fontSize: 11 }}
              >
                {clips.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Playback speed"
                value={speed}
                onChange={e => setSpeed(Number(e.target.value))}
                className="ps-input"
                style={{ padding: '3px 6px', fontSize: 11 }}
              >
                {PLAYBACK_SPEEDS.map(s => (
                  <option key={s} value={s}>
                    {s}x
                  </option>
                ))}
              </select>
              {duration > 0 && (
                <div className="ps-row-xs">
                  <input
                    type="range"
                    aria-label="Animation timeline"
                    min={0}
                    max={duration}
                    step={0.01}
                    value={Math.min(currentTime, duration)}
                    onChange={e => {
                      const t = Number(e.target.value);
                      setPlaying(false);
                      setCurrentTime(t);
                      if (viewerRef.current) {
                        viewerRef.current.setTime(t);
                        viewerRef.current.renderFrame({ transparent: false });
                      }
                    }}
                    style={{ width: 90 }}
                  />
                  <span
                    style={{
                      fontSize: 10,
                      color: 'var(--color-text-tertiary)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {currentTime.toFixed(2)}s / {duration.toFixed(2)}s
                  </span>
                </div>
              )}
            </>
          ) : (
            <span style={{ color: 'var(--color-text-tertiary)', fontSize: 11 }}>
              Static model (no animation clips)
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              cursor: 'pointer',
              color: 'var(--color-text-secondary)',
            }}
          >
            <input
              type="checkbox"
              checked={autoRotate}
              onChange={e => setAutoRotate(e.target.checked)}
            />
            Auto-rotate
          </label>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              color: 'var(--color-text-secondary)',
            }}
          >
            Exposure
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={exposure}
              onChange={e => setExposure(Number(e.target.value))}
              style={{ width: 64 }}
            />
          </label>
          {onBakeToSprite && (
            <button
              type="button"
              onClick={() =>
                onBakeToSprite({
                  url: content,
                  name: fileName || 'model.glb',
                  mtlContent: mtlContent || '',
                  textures: textures || {},
                })
              }
              style={{
                padding: '3px 9px',
                borderRadius: 4,
                border: '1px solid var(--color-brand-primary)',
                background: 'var(--color-brand-primary-muted)',
                color: 'var(--color-text-primary)',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 600,
              }}
              title="Bake this 3D model into a pixelated 4/8-direction PixoSpritz sprite sheet"
            >
              Bake to Sprite
            </button>
          )}
          <button
            type="button"
            onClick={resetCamera}
            style={{
              padding: '3px 8px',
              borderRadius: 4,
              border: '1px solid var(--color-border-default)',
              background: 'var(--color-bg-elevated)',
              color: 'var(--color-text-primary)',
              cursor: 'pointer',
              fontSize: 11,
            }}
          >
            Reset view
          </button>
          <button
            type="button"
            onClick={() => setInspectorOpen(v => !v)}
            style={{
              padding: '3px 8px',
              borderRadius: 4,
              border: `1px solid ${inspectorOpen ? 'var(--color-brand-secondary)' : 'var(--color-border-default)'}`,
              background: inspectorOpen
                ? 'var(--color-brand-secondary-muted)'
                : 'var(--color-bg-elevated)',
              color: inspectorOpen ? 'var(--color-brand-secondary)' : 'var(--color-text-primary)',
              cursor: 'pointer',
              fontSize: 11,
            }}
          >
            🦴 Rig & Scene
          </button>
        </div>
      </div>

      {/* Main Viewer + Rigging/Scene Drawer */}
      <div style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', gap: '0.5rem' }}>
        {parsedAsset && !webglError ? (
          <canvas
            ref={canvasRef}
            style={{
              flex: '1 1 auto',
              width: '100%',
              height: '100%',
              minHeight: 0,
              borderRadius: 'var(--radius-md)',
              background: '#14171f',
              cursor: 'grab',
            }}
            aria-label={`3D preview of ${fileName || 'GLTF model'}`}
          />
        ) : (
          <div
            style={{
              flex: '1 1 auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              padding: '1.5rem',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-bg-base)',
              border: '1px solid var(--color-border-subtle)',
              color: 'var(--color-text-secondary)',
              textAlign: 'center',
            }}
          >
            <strong style={{ color: 'var(--color-text-primary)', fontSize: 13 }}>
              GLTF / GLB Asset Inspector
            </strong>
            <span className="ps-text-sm">
              {webglError ||
                (meta
                  ? `${meta.meshes.length} mesh(es) · ${meta.materials.length} material(s) · ${meta.nodeCount} node(s) · ${meta.animations.length} animation clip(s)`
                  : 'Binary GLB / GLTF model ready for map placement.')}
            </span>
          </div>
        )}

        {inspectorOpen && (
          <aside
            aria-label="GLTF Rigging and Scene Inspector"
            style={{
              width: 240,
              minWidth: 240,
              background: 'var(--color-bg-surface)',
              border: '1px solid var(--color-border-default)',
              borderRadius: 'var(--radius-md)',
              padding: '0.65rem',
              overflowY: 'auto',
              fontSize: 11,
              color: 'var(--color-text-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--color-text-primary)' }}>
                Scene Overview
              </div>
              {meta ? (
                <div style={{ color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                  {meta.meshes.length} mesh(es) · {meta.materials.length} material(s) ·{' '}
                  {meta.nodeCount} node(s)
                </div>
              ) : (
                <div style={{ color: 'var(--color-text-tertiary)' }}>Metadata unavailable</div>
              )}
            </div>

            <div>
              <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--color-text-primary)' }}>
                Animations ({meta?.animations?.length || clips.length})
              </div>
              {meta?.animations?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {meta.animations.map(a => (
                    <button
                      key={a.name}
                      type="button"
                      onClick={() => {
                        setActiveClip(a.name);
                        setPlaying(true);
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '4px 6px',
                        borderRadius: 4,
                        border: `1px solid ${activeClip === a.name ? 'var(--color-brand-secondary)' : 'transparent'}`,
                        background:
                          activeClip === a.name
                            ? 'var(--color-brand-secondary-muted)'
                            : 'var(--color-bg-base)',
                        color:
                          activeClip === a.name
                            ? 'var(--color-brand-secondary)'
                            : 'var(--color-text-primary)',
                        cursor: 'pointer',
                        fontSize: 11,
                      }}
                    >
                      {a.name}{' '}
                      <span style={{ color: 'var(--color-text-tertiary)', fontSize: 10 }}>
                        ({a.channels} ch)
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ color: 'var(--color-text-tertiary)' }}>
                  No animation clips embedded
                </div>
              )}
            </div>

            <div>
              <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--color-text-primary)' }}>
                Rigging & Skeleton ({meta?.skins?.length || 0})
              </div>
              {meta?.skins?.length ? (
                meta.skins.map(skin => (
                  <div key={skin.name} className="ps-mb-sm">
                    <div
                      style={{ color: 'var(--color-info-text)', fontWeight: 600, marginBottom: 3 }}
                    >
                      {skin.name} ({skin.jointCount} joints)
                    </div>
                    <div
                      style={{
                        maxHeight: 220,
                        overflowY: 'auto',
                        fontFamily: 'monospace',
                        fontSize: 10,
                      }}
                    >
                      {skin.tree.map(j => (
                        <div
                          key={j.index}
                          style={{
                            paddingLeft: `${Math.min(6, j.depth) * 10}px`,
                            color:
                              j.depth === 0
                                ? 'var(--color-warning-text)'
                                : 'var(--color-text-secondary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {j.depth > 0 ? '└ ' : '🦴 '}
                          {j.name}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ color: 'var(--color-text-tertiary)' }}>
                  No skin/skeleton joints found
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/**
 * ModelPreview displays a 3D model using ObjModelViewer for OBJ files
 * or the offline WebGL2 renderer for GLTF/GLB.
 * @param {{ content: string, mtlContent: string, textureBasePath: string, textures: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function ModelPreview({
  content,
  mtlContent,
  textureBasePath,
  textures,
  fileName,
  error,
  missingRefs,
  onBakeToSprite,
  onImportModel,
  onOpenBaker,
}) {
  if (error) {
    return (
      <div
        className="editor-tool-container"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          color: '#e08080',
          padding: '2rem',
          textAlign: 'center',
        }}
      >
        {error}
      </div>
    );
  }

  if (!content) {
    return (
      <div
        className="editor-tool-container"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.75rem',
          height: '100%',
          padding: '2rem',
          textAlign: 'center',
          color: 'var(--color-text-secondary)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--color-text-primary)' }}>
          No 3D Model Open
        </h3>
        <p style={{ margin: 0, maxWidth: 400, fontSize: '0.85rem', lineHeight: 1.5 }}>
          Select any <code>.glb</code>, <code>.gltf</code>, or <code>.obj</code> model from Assets,
          import a 3D mesh into your cartridge, or open the 3D-to-2.5HD Sprite Baker.
        </p>
        {(onImportModel || onOpenBaker) && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
            {onImportModel && (
              <button
                type="button"
                onClick={onImportModel}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm, 4px)',
                  border: '1px solid var(--color-brand-secondary)',
                  background: 'var(--color-brand-secondary-muted)',
                  color: 'var(--color-text-primary)',
                  font: 'inherit',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Import .glb / .gltf / .obj…
              </button>
            )}
            {onOpenBaker && (
              <button
                type="button"
                onClick={onOpenBaker}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm, 4px)',
                  border: '1px solid var(--color-border-default)',
                  background: 'var(--color-bg-elevated)',
                  color: 'var(--color-text-primary)',
                  font: 'inherit',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                Open 3D Sprite Baker
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (isMTLOnly(content, fileName)) {
    return (
      <div
        className="editor-tool-container"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          color: '#888',
          padding: '2rem',
          textAlign: 'center',
        }}
      >
        MTL material files can&rsquo;t be previewed alone &mdash; open the accompanying .obj
        instead.
      </div>
    );
  }

  const missingList = Array.isArray(missingRefs) ? missingRefs.filter(Boolean) : [];
  const missingBanner =
    missingList.length > 0 ? (
      <div
        role="alert"
        style={{
          flex: '0 0 auto',
          padding: '0.6rem 0.8rem',
          border: '1px solid #7a5c1e',
          borderRadius: '4px',
          background: '#2a2113',
          color: '#e8c766',
          fontSize: '0.85rem',
        }}
      >
        <div style={{ fontWeight: 'bold', marginBottom: '0.25rem' }}>
          {missingList.length === 1
            ? '1 referenced file is missing from the package:'
            : `${missingList.length} referenced files are missing from the package:`}
        </div>
        <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
          {missingList.map(name => (
            <li key={name}>Missing: {name} &mdash; preview may show untextured/missing geometry</li>
          ))}
        </ul>
      </div>
    ) : null;

  return (
    <GltfPreview
      content={content}
      mtlContent={mtlContent || ''}
      textures={textures || {}}
      fileName={fileName || (isOBJContent(content) ? 'model.obj' : 'model.glb')}
      missingBanner={missingBanner}
      onBakeToSprite={onBakeToSprite}
    />
  );
}

GltfPreview.propTypes = {
  content: PropTypes.string,
  mtlContent: PropTypes.string,
  textures: PropTypes.object,
  fileName: PropTypes.string,
  missingBanner: PropTypes.node,
  onBakeToSprite: PropTypes.func,
};

ModelPreview.propTypes = {
  content: PropTypes.string,
  mtlContent: PropTypes.string,
  textureBasePath: PropTypes.string,
  textures: PropTypes.object,
  fileName: PropTypes.string,
  error: PropTypes.string,
  missingRefs: PropTypes.arrayOf(PropTypes.string),
  onBakeToSprite: PropTypes.func,
  onImportModel: PropTypes.func,
  onOpenBaker: PropTypes.func,
};

export default ModelPreview;
