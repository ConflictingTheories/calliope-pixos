/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – Unified 3D Object Viewer
 * ---------------------------------------------------------------
 * Copyright (c) 2022‑2025  Kyle Derby MacInnis
 *
 * Offline WebGL2 3D model viewer supporting Wavefront .obj (+ .mtl
 * + textures) AND binary .glb / .gltf 2.0 assets consistently
 * across the PixoSpritz Editor IDE.
 */

import { useRef, useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import { Panel, Message } from '@pixospritz/ui/studio';
import { createGltfWebGLViewer, parse3DModelAsset } from './gltfWebGLRenderer.js';

const EMPTY_TEXTURES = {};
const DEFAULT_EXPOSURE = 1.05;
const DEFAULT_ORBIT_PITCH_DEG = 20;
const AUTO_ROTATE_DEG_PER_SEC = 36;
const MAX_FRAME_DT_SEC = 0.1;
const MIN_CANVAS_DIM = 240;
const FALLBACK_CANVAS_WIDTH = 640;
const FALLBACK_CANVAS_HEIGHT = 420;

/**
 * ObjModelViewer — Unified offline WebGL2 viewer for .obj/.mtl/.glb/.gltf
 * @param {{ objContent: string, modelContent: string, mtlContent?: string, textures?: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function ObjModelViewer({
  objContent,
  modelContent,
  mtlContent = '',
  textures: textureDataUris = EMPTY_TEXTURES,
  fileName = '',
  onBakeToSprite = null,
}) {
  const rawContent = modelContent || objContent || '';
  const canvasRef = useRef(null);
  const viewerRef = useRef(null);

  const [error, setError] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [exposure, setExposure] = useState(DEFAULT_EXPOSURE);
  const [activeClip, setActiveClip] = useState('');
  const [playing, setPlaying] = useState(true);

  const { parsedAsset, parseError } = useMemo(() => {
    if (!rawContent) return { parsedAsset: null, parseError: null };
    try {
      return {
        parsedAsset: parse3DModelAsset(rawContent, {
          fileName,
          mtlText: mtlContent || '',
          textures: textureDataUris || EMPTY_TEXTURES,
        }),
        parseError: null,
      };
    } catch (err) {
      return {
        parsedAsset: null,
        parseError: `Failed to parse model: ${err?.message || err}`,
      };
    }
  }, [rawContent, fileName, mtlContent, textureDataUris]);

  useEffect(() => {
    setError(parseError);
  }, [parseError]);

  const clips = useMemo(() => (parsedAsset?.animations || []).map(a => a.name), [parsedAsset]);

  useEffect(() => {
    if (clips.length > 0) setActiveClip(prev => (prev && clips.includes(prev) ? prev : clips[0]));
    else setActiveClip('');
  }, [clips]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !parsedAsset) return undefined;

    const resize = () => {
      const w = Math.max(MIN_CANVAS_DIM, canvas.clientWidth || FALLBACK_CANVAS_WIDTH);
      const h = Math.max(MIN_CANVAS_DIM, canvas.clientHeight || FALLBACK_CANVAS_HEIGHT);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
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
      setError(null);
      viewer.renderFrame({ transparent: false });
      if (textureDataUris && Object.keys(textureDataUris).length > 0) {
        for (const [texName, uri] of Object.entries(textureDataUris)) {
          viewer.attachExternalTexture(uri, texName).catch(() => {});
        }
      }
    } catch (err) {
      setError(err?.message || 'WebGL 2.0 not supported in this browser.');
      return undefined;
    }

    const onResize = () => {
      resize();
      viewer.renderFrame({ transparent: false });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      viewer.dispose();
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
  }, [parsedAsset, textureDataUris]);

  useEffect(() => {
    const v = viewerRef.current;
    if (!v) return;
    v.setClip(activeClip);
    v.setExposure(exposure);
    v.renderFrame({ transparent: false });
  }, [activeClip, exposure]);

  useEffect(() => {
    const v = viewerRef.current;
    if (!v || (!autoRotate && !(playing && clips.length > 0))) return undefined;
    let rafId = 0;
    let last = performance.now();
    let t = 0;
    const tick = now => {
      const dt = Math.min(MAX_FRAME_DT_SEC, (now - last) / 1000);
      last = now;
      if (playing && clips.length > 0) {
        const dur = v.getDuration(activeClip) || 1;
        t = (t + dt) % dur;
        v.setTime(t);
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
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [autoRotate, playing, clips.length, activeClip]);

  const triCount = useMemo(() => {
    if (!parsedAsset) return 0;
    let total = 0;
    for (const mesh of parsedAsset.meshes || []) {
      for (const p of mesh.primitives || []) {
        total += p.indices ? p.indices.length / 3 : p.vertCount / 3;
      }
    }
    return Math.round(total);
  }, [parsedAsset]);

  return (
    <div
      className="editor-tool-container"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      <Panel
        bordered
        header={
          <strong>
            3D Object Viewer {parsedAsset?.format ? `(${parsedAsset.format.toUpperCase()})` : ''}
          </strong>
        }
        style={{
          margin: '1rem',
          flex: '1 1 auto',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '0.5rem',
            background: 'var(--color-bg-surface, #1a1d24)',
            border: '1px solid var(--color-border-subtle, #2a2d35)',
            borderRadius: 'var(--radius-sm, 4px)',
            marginBottom: '0.5rem',
            flexShrink: 0,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 12, color: 'var(--color-text-secondary, #b8bcc8)' }}>
            {parsedAsset
              ? `${parsedAsset.meshes.length} mesh(es) · ${triCount} tris · ${clips.length} clip(s)`
              : 'No model loaded'}
          </span>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              fontSize: 11,
            }}
          >
            {clips.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setPlaying(p => !p)}
                  style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    border: '1px solid var(--color-border-default, #3a3f4b)',
                    background: 'transparent',
                    color: '#d1d5db',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  {playing ? 'Pause' : 'Play'}
                </button>
                <select
                  aria-label="Animation clip"
                  value={activeClip}
                  onChange={e => setActiveClip(e.target.value)}
                  className="ps-input"
                  style={{ padding: '2px 6px', fontSize: 11 }}
                >
                  {clips.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={e => setAutoRotate(e.target.checked)}
              />
              Auto-rotate
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              Exposure
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.1}
                value={exposure}
                onChange={e => setExposure(Number(e.target.value))}
                style={{ width: 60 }}
              />
            </label>
            {onBakeToSprite && rawContent && (
              <button
                type="button"
                onClick={() =>
                  onBakeToSprite({
                    url: rawContent,
                    name: fileName || 'model.obj',
                    mtlContent,
                    textures: textureDataUris,
                  })
                }
                style={{
                  padding: '2px 8px',
                  borderRadius: 4,
                  border: '1px solid var(--color-brand-primary, #6366f1)',
                  background: 'var(--color-brand-primary-muted, rgba(99,102,241,0.18))',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                Bake to Sprite
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const v = viewerRef.current;
                if (!v) return;
                v.setOrbit(0, 20, 1.0);
                v.renderFrame({ transparent: false });
              }}
              style={{
                padding: '2px 8px',
                borderRadius: 4,
                border: '1px solid var(--color-border-default, #3a3f4b)',
                background: 'transparent',
                color: '#d1d5db',
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              Reset view
            </button>
          </div>
        </div>
        <canvas
          ref={canvasRef}
          style={{
            flex: '1 1 auto',
            width: '100%',
            minHeight: 0,
            border: '1px solid var(--color-border-default, #333)',
            background: 'var(--color-bg-base, #141418)',
            touchAction: 'none',
            userSelect: 'none',
            borderRadius: 'var(--radius-sm, 4px)',
            cursor: 'grab',
          }}
          width={800}
          height={600}
        />
        {error && (
          <Message type="error" showIcon style={{ marginTop: '0.5rem' }}>
            {error}
          </Message>
        )}
        {!error && !rawContent && (
          <Message type="info" showIcon style={{ marginTop: '0.5rem' }}>
            Select a .obj, .glb, or .gltf file from the package to preview.
          </Message>
        )}
      </Panel>
    </div>
  );
}

ObjModelViewer.propTypes = {
  objContent: PropTypes.string,
  modelContent: PropTypes.string,
  mtlContent: PropTypes.string,
  textures: PropTypes.object,
  fileName: PropTypes.string,
  onBakeToSprite: PropTypes.func,
};

export default ObjModelViewer;
