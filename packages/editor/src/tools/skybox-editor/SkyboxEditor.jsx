import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Field, Modal, SelectPicker } from '@pixospritz/ui';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { SKYBOX_PRESETS } from '../map-editor/render/mapWebGLRenderer.js';
import { createBuiltinSkyboxPreview, createCustomSkyboxPreview } from './skyboxPreview.js';
import { buildSkyboxPresetPxsl } from './skyboxPresetPxsl.js';
import './SkyboxEditor.css';

const PRESETS = SKYBOX_PRESETS.map(p => ({
  id: p.id,
  value: p.id,
  label: p.label,
  description: p.description,
  bg: p.bg,
}));

const PREVIEW_BG = Object.fromEntries(SKYBOX_PRESETS.map(p => [p.id, p.bg]));

const CUSTOM_SKYBOX_STARTER = (name = 'custom_skybox', presetId = 'cosmic') =>
  buildSkyboxPresetPxsl(presetId, name);

/**
 * @param {*} rgb - RGB.
 * @returns {string}
 */
function normRgbToHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return '#ffffff';
  return `#${rgb
    .slice(0, 3)
    .map(c =>
      Math.round(Math.max(0, Math.min(1, Number(c) || 0)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

/**
 * @param {*} hex - Hex.
 * @returns {number[]}
 */
function hexToNormRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

/**
 * @param {{ maps?: Array<any>, shaders?: Array<any>, textures?: Array<any>, readShader: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function SkyboxEditor({
  maps = [],
  shaders = [],
  textures = [],
  readShader,
  onSaveShader,
  onOpenShaderEditor,
  onApply,
  onClose,
  readMapSkybox,
  onRegisterUndoHandler = null,
  embedded = false,
}) {
  const toast = useToast();
  const [mapId, setMapId] = useState(maps[0] || '');
  const history = useUndoHistory(
    {
      sourceMode: 'preset',
      shader: 'cosmic',
      customShaderPath: '',
      selectedTexture: '',
      timeScale: 1,
      tintEnabled: false,
      tintHex: '#ffffff',
    },
    { debounceMs: 200 }
  );
  const { sourceMode, shader, customShaderPath, selectedTexture, timeScale, tintEnabled, tintHex } =
    history.current;
  const [dirty, setDirty] = useState(false);
  const patchSkybox = useCallback(
    patch => {
      history.commit(prev => ({ ...prev, ...patch }), { debounced: true });
      setDirty(true);
    },
    [history]
  );
  const setSourceMode = useCallback(v => patchSkybox({ sourceMode: v }), [patchSkybox]);
  const setShader = useCallback(v => patchSkybox({ shader: v }), [patchSkybox]);
  const setCustomShaderPath = useCallback(v => patchSkybox({ customShaderPath: v }), [patchSkybox]);
  const setSelectedTexture = useCallback(v => patchSkybox({ selectedTexture: v }), [patchSkybox]);
  const setTimeScale = useCallback(v => patchSkybox({ timeScale: v }), [patchSkybox]);
  const setTintEnabled = useCallback(v => patchSkybox({ tintEnabled: v }), [patchSkybox]);
  const setTintHex = useCallback(v => patchSkybox({ tintHex: v }), [patchSkybox]);
  const [customShaderSource, setCustomShaderSource] = useState('');
  const [currentSkybox, setCurrentSkybox] = useState('');

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: mapId ? `Skybox: ${mapId}` : 'Skybox Editor',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'Skybox edit' : null,
    redoLabel: history.canRedo ? 'Skybox edit' : null,
    undo: () => history.undo(),
    redo: () => history.redo(),
  });
  const [saving, setSaving] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [webglReady, setWebglReady] = useState(false);
  const [error, setError] = useState('');

  const canvasRef = useRef(null);
  const previewCtrlRef = useRef(null);
  const previewOptionsRef = useRef({ timeScale: 1, uTint: [1, 1, 1] });
  const dragRef = useRef({ active: false, x: 0, y: 0, yaw: 0, pitch: 0.14 });

  const shaderPaths = useMemo(
    () =>
      (shaders || [])
        .map(item => (typeof item === 'string' ? item : item?.path || item?.name || ''))
        .filter(Boolean),
    [shaders]
  );

  const textureItems = useMemo(
    () =>
      (textures || [])
        .filter(item => item && (item.path || item.name))
        .map(item => ({
          path: item.path || item.name,
          name: item.name || item.path.split('/').pop(),
          uri: item.uri || '',
        })),
    [textures]
  );

  useEffect(() => {
    previewOptionsRef.current = {
      timeScale,
      uTint: tintEnabled ? hexToNormRgb(tintHex) : [1, 1, 1],
    };
  }, [timeScale, tintEnabled, tintHex]);

  useEffect(() => {
    let cancelled = false;
    setCurrentSkybox('');
    setDirty(false);
    const defaultState = {
      sourceMode: 'preset',
      shader: 'cosmic',
      customShaderPath: '',
      selectedTexture: '',
      timeScale: 1,
      tintEnabled: false,
      tintHex: '#ffffff',
    };
    history.reset(defaultState);
    if (!mapId || !readMapSkybox) return undefined;
    readMapSkybox(mapId)
      .then(result => {
        if (cancelled) return;
        const value = typeof result === 'string' ? result : result?.shader || '';
        const tex = typeof result === 'object' ? result?.texture || '' : '';
        const scale =
          result && typeof result === 'object' && Number.isFinite(Number(result.timeScale))
            ? Number(result.timeScale)
            : 1;
        const tint = typeof result === 'object' && Array.isArray(result?.tint) ? result.tint : null;
        setCurrentSkybox(tex ? `texture: ${tex}` : value);
        const nextState = { ...defaultState, timeScale: scale };
        if (tex) {
          nextState.sourceMode = 'texture';
          nextState.selectedTexture = tex;
        } else if (/\.pxsl$/i.test(value)) {
          nextState.sourceMode = 'shader';
          nextState.customShaderPath = value;
        } else {
          nextState.sourceMode = 'preset';
          if (PREVIEW_BG[value]) nextState.shader = value;
        }
        if (tint) {
          nextState.tintEnabled = true;
          nextState.tintHex = normRgbToHex(tint);
        }
        history.reset(nextState);
        setDirty(false);
      })
      .catch(() => {
        if (!cancelled) {
          setCurrentSkybox('');
          history.reset(defaultState);
          setDirty(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mapId, readMapSkybox]);

  // Load selected custom PXSL shader source for live preview
  useEffect(() => {
    if (sourceMode !== 'shader') return undefined;
    const target = customShaderPath || shaderPaths[0] || '';
    if (!target) {
      setCustomShaderSource('');
      return undefined;
    }
    if (target !== customShaderPath) setCustomShaderPath(target);
    if (!readShader) return undefined;
    let cancelled = false;
    readShader(target)
      .then(text => {
        if (!cancelled) setCustomShaderSource(text || '');
      })
      .catch(() => {
        if (!cancelled) setCustomShaderSource('');
      });
    return () => {
      cancelled = true;
    };
  }, [sourceMode, customShaderPath, shaderPaths, readShader]);

  // Mount live animated WebGL skybox preview
  useEffect(() => {
    previewCtrlRef.current?.destroy?.();
    previewCtrlRef.current = null;
    setPreviewError('');
    setWebglReady(false);

    if (sourceMode === 'texture' || !canvasRef.current) return undefined;

    try {
      if (sourceMode === 'preset') {
        const ctrl = createBuiltinSkyboxPreview(canvasRef.current, shader, previewOptionsRef);
        previewCtrlRef.current = ctrl;
        if (ctrl) setWebglReady(true);
      } else if (sourceMode === 'shader' && customShaderSource.trim()) {
        const ctrl = createCustomSkyboxPreview(
          canvasRef.current,
          customShaderSource,
          previewOptionsRef
        );
        previewCtrlRef.current = ctrl;
        if (ctrl) setWebglReady(true);
      }
    } catch (err) {
      setPreviewError(err?.message || 'Could not compile skybox preview.');
    }

    return () => {
      previewCtrlRef.current?.destroy?.();
      previewCtrlRef.current = null;
    };
  }, [sourceMode, shader, customShaderSource]);

  const selectedTextureObj = useMemo(
    () => textureItems.find(t => t.path === selectedTexture) || null,
    [textureItems, selectedTexture]
  );

  const [newSkyboxName, setNewSkyboxName] = useState('');

  const handleCustomizeAsShader = async (presetIdOverride = null, customName = null) => {
    const basePreset =
      typeof presetIdOverride === 'string' && presetIdOverride
        ? presetIdOverride
        : shader || 'cosmic';
    const rawBase = (
      typeof customName === 'string' && customName.trim() ? customName : `${basePreset}_skybox`
    ).trim();
    const cleanBase = rawBase.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'custom_skybox';
    const newPath = `shaders/${cleanBase}.pxsl`;
    const starter = CUSTOM_SKYBOX_STARTER(cleanBase, basePreset);
    try {
      if (onSaveShader) {
        await onSaveShader({ name: cleanBase, path: newPath, source: starter });
      }
      setCustomShaderPath(newPath);
      setCustomShaderSource(starter);
      setSourceMode('shader');
      setNewSkyboxName('');
      toast.success(`Created editable skybox shader ${newPath}`);
      onOpenShaderEditor?.(newPath);
    } catch (err) {
      setError(err?.message || 'Could not create custom skybox shader.');
    }
  };

  const apply = async () => {
    setSaving(true);
    setError('');
    try {
      const tint = tintEnabled ? hexToNormRgb(tintHex) : null;
      if (sourceMode === 'texture') {
        if (!selectedTexture) throw new Error('Choose a texture from your package first.');
        await onApply?.({
          mapId,
          shader: 'texture',
          texture: selectedTexture,
          timeScale,
          tint,
        });
        setCurrentSkybox(`texture: ${selectedTexture}`);
      } else if (sourceMode === 'shader') {
        if (!customShaderPath) throw new Error('Choose or create a .pxsl shader first.');
        await onApply?.({
          mapId,
          shader: customShaderPath,
          texture: null,
          timeScale,
          tint,
        });
        setCurrentSkybox(customShaderPath);
      } else {
        await onApply?.({
          mapId,
          shader,
          texture: null,
          timeScale,
          tint,
        });
        setCurrentSkybox(shader);
      }
      setDirty(false);
      toast.success(`Applied skybox to "${mapId}"`);
    } catch (err) {
      const msg = err.message || 'Could not apply skybox.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  useShellSave(embedded ? 'skybox-editor' : null, apply, { dirty });

  const activePreset = PRESETS.find(p => p.value === shader);

  return (
    <Modal
      title="Skybox & Sky Shaders"
      eyebrow="LIVE WEBGL PREVIEW · PRESETS · TEXTURES · PXSL"
      eyebrowClassName="ps-skybox-editor__eyebrow"
      onClose={onClose}
      embedded={embedded}
      wide
      bodyClassName="ps-skybox-editor__body"
      footer={
        <>
          {!embedded && (
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button variant="primary" disabled={!mapId || saving} onClick={apply}>
            {saving ? 'Applying…' : 'Apply to map'}
          </Button>
        </>
      }
    >
      {maps.length === 0 && (
        <p className="ps-skybox-editor__empty" role="status">
          Open or create a package with at least one map to apply a skybox.
        </p>
      )}

      <div className="ps-skybox-editor__stage-col">
        <div
          className="ps-skybox-editor__preview"
          style={{
            background:
              sourceMode === 'texture' && selectedTextureObj?.uri
                ? `url("${selectedTextureObj.uri}") center / cover no-repeat`
                : PREVIEW_BG[shader] || PREVIEW_BG.cosmic,
          }}
          role="img"
          aria-label={`${sourceMode === 'texture' ? selectedTexture || 'texture' : sourceMode === 'shader' ? customShaderPath || 'custom shader' : shader} skybox preview`}
          onContextMenu={e => e.preventDefault()}
          onPointerDown={e => {
            if (sourceMode !== 'preset') return;
            dragRef.current = {
              active: true,
              x: e.clientX,
              y: e.clientY,
              yaw: dragRef.current.yaw,
              pitch: dragRef.current.pitch,
            };
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={e => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current.x = e.clientX;
            dragRef.current.y = e.clientY;
            dragRef.current.yaw -= dx * 0.008;
            dragRef.current.pitch = Math.max(
              -1.1,
              Math.min(1.1, dragRef.current.pitch + dy * 0.006)
            );
            previewCtrlRef.current?.setCamera?.(dragRef.current.yaw, dragRef.current.pitch);
          }}
          onPointerUp={e => {
            dragRef.current.active = false;
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          onPointerCancel={() => {
            dragRef.current.active = false;
          }}
        >
          {sourceMode !== 'texture' && (
            <canvas
              ref={canvasRef}
              className={`ps-skybox-editor__canvas${webglReady ? ' is-ready' : ''}`}
              aria-label="Live WebGL skybox preview"
            />
          )}
          <div className="ps-skybox-editor__preview-badge">
            <span>
              {sourceMode === 'texture'
                ? selectedTexture || 'No texture selected'
                : sourceMode === 'shader'
                  ? customShaderPath || 'No shader selected'
                  : activePreset?.label || shader}
            </span>
            {sourceMode === 'preset' && webglReady && (
              <span className="ps-skybox-editor__preview-hint">Drag to look around</span>
            )}
          </div>
          {previewError && <pre className="ps-skybox-editor__preview-error">{previewError}</pre>}
        </div>

        {/* Source mode tabs */}
        <div className="ps-skybox-editor__tabs" role="tablist" aria-label="Skybox source mode">
          {[
            { id: 'preset', label: 'Built-in Presets' },
            { id: 'texture', label: `Package Textures (${textureItems.length})` },
            { id: 'shader', label: `Custom Shaders (${shaderPaths.length})` },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={sourceMode === tab.id}
              className={`ps-skybox-editor__tab${sourceMode === tab.id ? ' is-active' : ''}`}
              onClick={() => setSourceMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Visual Preset Gallery */}
        {sourceMode === 'preset' && (
          <div className="ps-skybox-editor__gallery" role="listbox" aria-label="Skybox presets">
            {PRESETS.map(p => (
              <div
                key={p.id}
                role="option"
                tabIndex={0}
                aria-selected={shader === p.id}
                className={`ps-skybox-editor__preset-card${shader === p.id ? ' is-active' : ''}`}
                onClick={() => setShader(p.id)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setShader(p.id);
                  }
                }}
              >
                <span
                  className="ps-skybox-editor__preset-swatch"
                  style={{ background: p.bg }}
                  aria-hidden="true"
                />
                <span className="ps-skybox-editor__preset-meta">
                  <strong>{p.label}</strong>
                  <small>{p.description}</small>
                </span>
                {onOpenShaderEditor && (
                  <Button
                    size="small"
                    variant="ghost"
                    title={`Fork ${p.label} as an editable .pxsl shader`}
                    onClick={e => {
                      e.stopPropagation();
                      handleCustomizeAsShader(p.id, `skybox_${p.id}`);
                    }}
                  >
                    Edit .pxsl ↗
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Package Texture Gallery */}
        {sourceMode === 'texture' && (
          <div className="ps-skybox-editor__texture-panel">
            {textureItems.length === 0 ? (
              <p className="ps-skybox-editor__empty">
                No image textures found in this package. Drop a panoramic PNG/JPG into{' '}
                <code>textures/</code> to use it as a skybox.
              </p>
            ) : (
              <div className="ps-skybox-editor__texture-grid">
                {textureItems.map(tex => (
                  <button
                    key={tex.path}
                    type="button"
                    className={`ps-skybox-editor__texture-card${selectedTexture === tex.path ? ' is-active' : ''}`}
                    onClick={() => setSelectedTexture(tex.path)}
                  >
                    {tex.uri ? (
                      <img src={tex.uri} alt={tex.name} />
                    ) : (
                      <span className="ps-skybox-editor__texture-fallback">IMG</span>
                    )}
                    <span title={tex.path}>{tex.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Custom PXSL Shader Picker */}
        {sourceMode === 'shader' && (
          <div className="ps-skybox-editor__shader-panel">
            {shaderPaths.length > 0 ? (
              <Field
                label="Package PXSL shader"
                htmlFor="skybox-custom-shader"
                hint="Any .pxsl shader in your package can drive the zone skybox."
              >
                <SelectPicker
                  id="skybox-custom-shader"
                  data={shaderPaths.map(p => ({ value: p, label: p }))}
                  value={customShaderPath}
                  cleanable={false}
                  block
                  onChange={setCustomShaderPath}
                />
              </Field>
            ) : (
              <p className="ps-skybox-editor__empty">
                No custom <code>.pxsl</code> shaders in this package yet. Create one below to author
                a custom animated skybox.
              </p>
            )}
            <div className="ps-skybox-editor__shader-actions">
              <input
                type="text"
                className="ps-input"
                style={{ flex: 1, minWidth: 140 }}
                placeholder="New skybox name (e.g. aurora_dusk)"
                aria-label="New skybox shader name"
                value={newSkyboxName}
                onChange={e => setNewSkyboxName(e.target.value)}
              />
              <Button
                variant="secondary"
                onClick={() => handleCustomizeAsShader(shader || 'cosmic', newSkyboxName || null)}
              >
                + New Skybox (.pxsl)
              </Button>
              {customShaderPath && onOpenShaderEditor && (
                <Button variant="secondary" onClick={() => onOpenShaderEditor(customShaderPath)}>
                  Edit in Shader Editor ↗
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="ps-skybox-editor__fields">
        <p className="ps-skybox-editor__current" aria-live="polite">
          Current map setting: <strong>{currentSkybox || 'engine default'}</strong>
        </p>
        <p className="ps-muted-xs ps-skybox-editor__note">
          Fog, HDR bloom, tone mapping, SSAO, wetness, and wind live alongside this skybox in the
          Map Editor&apos;s Atmosphere &amp; Lens inspector.
        </p>

        <Field label="Apply to map" htmlFor="skybox-map">
          <SelectPicker
            id="skybox-map"
            data={maps.map(id => ({ value: id, label: id }))}
            value={mapId}
            cleanable={false}
            block
            onChange={setMapId}
          />
        </Field>

        <Field
          label="Animation speed"
          htmlFor="skybox-timescale"
          hint="Multiplies the skybox shader time (0 = frozen, 2 = double speed)."
        >
          <div className="ps-row">
            <input
              id="skybox-timescale"
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={timeScale}
              onChange={e => setTimeScale(parseFloat(e.target.value))}
              className="ps-skybox-editor__range"
            />
            <span className="ps-skybox-editor__speed-val">{timeScale.toFixed(2)}x</span>
          </div>
        </Field>

        <Field
          label="Tint uniform (optional)"
          htmlFor="skybox-tint"
          hint="Passes a uTint vec3 uniform to custom PXSL skybox shaders."
        >
          <div className="ps-skybox-editor__tint-row">
            <label className="ps-row-sm-text">
              <input
                type="checkbox"
                checked={tintEnabled}
                onChange={e => setTintEnabled(e.target.checked)}
              />
              Enable tint
            </label>
            {tintEnabled && (
              <input
                id="skybox-tint"
                type="color"
                value={tintHex}
                onChange={e => setTintHex(e.target.value)}
              />
            )}
          </div>
        </Field>

        {sourceMode === 'preset' && onOpenShaderEditor && (
          <div className="ps-skybox-editor__customize-box">
            <p>Want to tweak colors, stars, or clouds beyond the built-in preset?</p>
            <Button variant="secondary" onClick={handleCustomizeAsShader}>
              Customize as PXSL Shader ↗
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p className="ps-skybox-editor__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
