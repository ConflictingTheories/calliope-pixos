import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Editor, { loader } from '@monaco-editor/react';
import { Badge, Button, Field, Input, Modal } from '@pixospritz/ui';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { useToast } from '../../shared/components/Toast.jsx';
import { SelectPicker } from '@pixospritz/ui';
import { monaco } from '../../monacoSetup.js';
import {
  getMonacoTheme,
  registerAllEditorLanguages,
  resolveMonacoLanguage,
} from '../../shared/monacoLanguages.js';
import { createPxslPreview } from './shaderPreview.js';
import './ShaderEditor.css';

loader.config({ monaco });
registerAllEditorLanguages(monaco);

const DEFAULT_SOURCE = `@shader "new_shader"

@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2

main {
  vUV = uv
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}

@fragment
input vUV: vec2
uniform time: float
output fragColor: vec4

main {
  let wave = 0.5 + 0.5 * sin(time + vUV.x * 8.0)
  fragColor = vec4(vUV.x, vUV.y, wave, 1.0)
}`;

/**
 * Curated PXSL starter templates that showcase the pixel-art and atmosphere
 * built-ins. Selecting one replaces the editor source (undoable via the
 * browser's native textarea history).
 */
const SHADER_TEMPLATES = [
  {
    id: 'blank',
    label: 'Blank',
    source: DEFAULT_SOURCE,
  },
  {
    id: 'pixel_sprite',
    label: 'Pixel-Art Sprite',
    description: 'Crisp nearest-neighbor sprite with palette quantization and 1px outline.',
    source: `@shader "pixel_sprite"

@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2

main {
  vUV = uv
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}

@fragment
input vUV: vec2
uniform texture: sampler2D
uniform time: float
uniform resolution: vec2
output fragColor: vec4

main {
  let texel = vec2(1.0, 1.0) / max(resolution, vec2(1.0))
  let pxUV = snapPixel(vUV, vec2(320.0, 180.0))
  let base = sample(texture, pxUV)
  let outlined = pixelOutline(texture, pxUV, texel * 2.0, 1.0, vec4(0.02, 0.03, 0.06, 1.0))
  let retro = quantize(outlined.rgb, 8.0)
  fragColor = vec4(retro, outlined.a)
}`,
  },
  {
    id: 'dither_glow',
    label: 'Bayer Dither Glow',
    description: 'Ordered-dithered emissive glow bands for authentic retro bloom.',
    source: `@shader "dither_glow"

@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2

main {
  vUV = uv
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}

@fragment
input vUV: vec2
uniform texture: sampler2D
uniform time: float
uniform resolution: vec2
output fragColor: vec4

main {
  let base = sample(texture, vUV)
  let glow = pulse(time, 1.5) * 0.8
  let pixel = vUV * resolution
  let band = dither(glow * (1.0 - length(vUV - 0.5)), pixel)
  let lit = base.rgb + vec3(1.0, 0.72, 0.32) * band * 0.5
  fragColor = vec4(quantize(lit, 16.0), base.a)
}`,
  },
  {
    id: 'skybox_gradient',
    label: 'Sky Gradient',
    description: 'Vertical horizon/zenith gradient with procedural stars and a sun disc.',
    source: `@shader "sky_gradient"

@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2

main {
  vUV = uv
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}

@fragment
input vUV: vec2
uniform time: float
uniform sunDir: vec3
output fragColor: vec4

main {
  let dir = normalize(vec3(vUV.x * 2.0 - 1.0, vUV.y * 2.0 - 1.0, 1.0))
  let horizon = vec3(0.95, 0.55, 0.35)
  let zenith = vec3(0.12, 0.18, 0.42)
  let sky = skyGradient(horizon, zenith, vUV.y)
  let stars = vec3(stars(dir, 90.0)) * (1.0 - vUV.y)
  let sun = sunDisc(dir, sunDir, 0.05, 0.2)
  fragColor = vec4(sky + stars + vec3(1.0, 0.9, 0.6) * sun, 1.0)
}`,
  },
  {
    id: 'atmos_fog',
    label: 'Atmosphere Height Fog',
    description: 'Height-based volumetric fog that thins with elevation.',
    source: `@shader "atmos_fog"

@vertex
input position: vec3
input uv: vec2
uniform modelMatrix: mat4
uniform viewMatrix: mat4
uniform projectionMatrix: mat4
output vUV: vec2
output worldY: float

main {
  vUV = uv
  worldY = position.y
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0)
}

@fragment
input vUV: vec2
input worldY: float
uniform texture: sampler2D
uniform time: float
output fragColor: vec4

main {
  let base = sample(texture, vUV)
  let fogAmt = heightFog(worldY, 0.0, 0.15, 0.9)
  let fogColor = vec3(0.55, 0.6, 0.72)
  let fogged = fog(base.rgb, 1.0 - fogAmt, fogColor, 0.05)
  fragColor = vec4(fogged, base.a)
}`,
  },
];

/**
 * Normalizes shader.
 * @param {string} shader - Shader.
 * @returns {Object|null}
 */
function normalizeShader(shader) {
  if (typeof shader === 'string') {
    const path = shader;
    return {
      path,
      name: path
        .split('/')
        .pop()
        .replace(/\.pxsl$/i, ''),
    };
  }
  if (!shader) return null;
  const path = shader.path || shader.file || null;
  return {
    ...shader,
    path,
    name:
      shader.name ||
      path
        ?.split('/')
        .pop()
        .replace(/\.pxsl$/i, '') ||
      'custom-shader',
  };
}

/**
 * @param {{ shader: any, shaders?: Array<any>, maps?: Array<any>, readShader: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function ShaderEditor({
  shader,
  shaders = [],
  maps = [],
  readShader,
  onSave,
  onApplyToMap,
  onClose,
  onDelete,
  onRegisterUndoHandler = null,
  embedded = false,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const toast = useToast();
  const [editing, setEditing] = useState(() => normalizeShader(shader));
  const [selectedPath, setSelectedPath] = useState(() => normalizeShader(shader)?.path || '');
  const history = useUndoHistory(
    {
      name: normalizeShader(shader)?.name || 'custom-shader',
      source: shader?.source || DEFAULT_SOURCE,
    },
    { debounceMs: 350 }
  );
  const name = history.current.name;
  const source = history.current.source;
  const setName = useCallback(
    v => history.commit(prev => ({ ...prev, name: v }), { debounced: true }),
    [history]
  );
  const setSource = useCallback(
    v => history.commit(prev => ({ ...prev, source: v }), { debounced: true }),
    [history]
  );

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: name ? `Shader: ${name}` : 'Shader Editor',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'Shader edit' : null,
    redoLabel: history.canRedo ? 'Shader edit' : null,
    undo: () => {
      if (history.undo()) setDirty(true);
    },
    redo: () => {
      if (history.redo()) setDirty(true);
    },
  });
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [targetMapId, setTargetMapId] = useState(maps[0] || '');
  const [applyRole, setApplyRole] = useState('skybox');
  const [applying, setApplying] = useState(false);
  const [applyMessage, setApplyMessage] = useState('');
  const [previewStatus, setPreviewStatus] = useState({
    state: 'pending',
    message: 'Preparing preview…',
  });
  const [timing, setTiming] = useState(null);
  const [previewUniforms, setPreviewUniforms] = useState([]);
  const [uniformValues, setUniformValues] = useState({});
  const [viewMode, setViewMode] = useState('split'); // 'split' | 'code' | 'preview'
  const [editorThemeMode, setEditorThemeMode] = useState(() =>
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'light'
      ? 'light'
      : 'dark'
  );
  const uniformOverridesRef = useRef({});
  const canvasRef = useRef(null);
  const previewRef = useRef(null);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
      return undefined;
    const root = document.documentElement;
    const syncTheme = () =>
      setEditorThemeMode(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  const loadShader = useCallback(
    async candidate => {
      const normalized = normalizeShader(candidate);
      setEditing(normalized);
      setSelectedPath(normalized?.path || '');
      setName(normalized?.name || 'custom-shader');
      setDirty(false);
      if (!normalized?.path || !readShader) {
        setSource(normalized?.source || DEFAULT_SOURCE);
        return;
      }

      setLoading(true);
      try {
        const contents = await readShader(normalized.path);
        setSource(contents || DEFAULT_SOURCE);
      } catch (error) {
        setSource('');
        setPreviewStatus({
          state: 'error',
          message: `Could not open ${normalized.path}: ${error.message}`,
        });
      } finally {
        setLoading(false);
      }
    },
    [readShader]
  );

  useEffect(() => {
    loadShader(shader);
  }, [loadShader, shader]);

  useEffect(() => {
    const timer = setTimeout(() => {
      previewRef.current?.destroy();
      previewRef.current = null;
      setPreviewStatus({ state: 'compiling', message: 'Transpiling and compiling…' });

      try {
        previewRef.current = createPxslPreview(canvasRef.current, source, uniformOverridesRef);
        setTiming(previewRef.current);
        const nextUniforms = previewRef.current.uniforms || [];
        setPreviewUniforms(nextUniforms);
        setUniformValues(prev => {
          const next = {};
          for (const u of nextUniforms) {
            next[u.name] = u.name in prev ? prev[u.name] : u.defaultValue;
          }
          uniformOverridesRef.current = next;
          return next;
        });
        setPreviewStatus({ state: 'ready', message: 'Live preview running' });
      } catch (error) {
        setTiming(null);
        setPreviewUniforms([]);
        setPreviewStatus({ state: 'error', message: error.message });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [source]);

  useEffect(
    () => () => {
      previewRef.current?.destroy();
      previewRef.current = null;
    },
    []
  );

  const saveRef = useRef(null);

  const resolveShaderPath = () => {
    const cleanName = name.trim();
    const currentPath = editing?.path || selectedPath;
    const folder = currentPath?.includes('/')
      ? currentPath.slice(0, currentPath.lastIndexOf('/'))
      : 'shaders';
    return { cleanName, currentPath, path: `${folder || 'shaders'}/${cleanName}.pxsl` };
  };

  const handleSave = async () => {
    const { cleanName, currentPath, path } = resolveShaderPath();
    if (!/^[a-z0-9_-]+$/.test(cleanName)) {
      setPreviewStatus({
        state: 'error',
        message: 'Shader name must use lowercase letters, numbers, hyphens, or underscores.',
      });
      return null;
    }
    await onSave?.({ name: cleanName, path, previousPath: currentPath || null, source });
    setEditing({ name: cleanName, path });
    setSelectedPath(path);
    setDirty(false);
    toast.success(`Saved shader ${path}`);
    return path;
  };

  const handleApplyShader = async () => {
    if (!targetMapId || !onApplyToMap) return;
    setApplying(true);
    setApplyMessage('');
    try {
      const savedPath = await handleSave();
      if (!savedPath) return;
      await onApplyToMap({ mapId: targetMapId, shaderPath: savedPath, role: applyRole });
      const msg =
        applyRole === 'skybox'
          ? `Applied ${savedPath} as Skybox on map "${targetMapId}"`
          : `Applied ${savedPath} as Custom Post-FX on map "${targetMapId}"`;
      setApplyMessage(msg);
      toast.success(msg);
    } catch (err) {
      const msg = `Apply failed: ${err?.message || err}`;
      setApplyMessage(msg);
      toast.error(msg);
    } finally {
      setApplying(false);
    }
  };

  saveRef.current = handleSave;

  useEffect(() => {
    if (!embedded) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: 'shader-editor', dirty } })
    );
  }, [embedded, dirty]);

  useEffect(() => {
    if (!embedded) return undefined;
    const onShellSave = event => {
      const targetTabId = event.detail?.tabId;
      if (targetTabId && targetTabId !== 'shader-editor') return;
      const p = Promise.resolve(saveRef.current?.());
      if (Array.isArray(event?.detail?.promises)) event.detail.promises.push(p);
    };
    document.addEventListener('px:shell-save', onShellSave);
    return () => document.removeEventListener('px:shell-save', onShellSave);
  }, [embedded]);

  const shaderOptions = shaders.map(item => {
    const normalized = normalizeShader(item);
    return { value: normalized.path || normalized.name, label: normalized.path || normalized.name };
  });

  return (
    <>
      <ConfirmDialog />
      <Modal
        title={editing ? 'Edit shader asset' : 'New shader asset'}
        eyebrow="PXSL SHADERS · WEBGL2"
        eyebrowClassName="ps-shader-editor__eyebrow"
        closeLabel="Close shader editor"
        onClose={onClose}
        wide
        embedded={embedded}
        modalClassName="ps-shader-editor"
        bodyClassName="ps-shader-editor__body"
        footer={
          <>
            <div>
              {editing && onDelete && (
                <Button
                  variant="danger"
                  onClick={async () => {
                    if (await confirm(`Delete shader "${name}"? This cannot be undone.`))
                      onDelete(editing);
                  }}
                >
                  Delete shader
                </Button>
              )}
            </div>
            <div>
              {!embedded && (
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
              )}
              <Button
                variant="primary"
                onClick={handleSave}
                disabled={loading}
                title={
                  previewStatus.state !== 'ready'
                    ? 'Save WIP shader (preview has errors)'
                    : 'Save shader'
                }
              >
                {editing ? 'Save shader' : 'Create shader'}
              </Button>
            </div>
          </>
        }
      >
        <div className="ps-shader-editor__controls">
          {shaderOptions.length > 0 && (
            <Field label="Package shaders" htmlFor="shader-asset-select">
              <div className="ps-row-sm">
                <div className="ps-flex-1">
                  <SelectPicker
                    value={selectedPath}
                    onChange={value => {
                      const selected = shaders.find(item => {
                        const normalized = normalizeShader(item);
                        return (normalized.path || normalized.name) === value;
                      });
                      if (selected) loadShader(selected);
                    }}
                    data={shaderOptions}
                    placeholder="Choose a .pxsl asset…"
                    aria-label="Choose a shader asset"
                    block
                  />
                </div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setEditing(null);
                    setSelectedPath('');
                    setName('custom-shader');
                    setSource(DEFAULT_SOURCE);
                    setDirty(true);
                    setApplyMessage('');
                  }}
                >
                  + New
                </Button>
              </div>
            </Field>
          )}

          <Field
            label="Shader name"
            htmlFor="shader-name"
            hint={
              <>
                Saved as <code>shaders/{name || 'name'}.pxsl</code>
              </>
            }
          >
            <Input
              id="shader-name"
              value={name}
              onChange={event => {
                setName(event.target.value);
                setDirty(true);
              }}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>

          <Field
            label="Template"
            htmlFor="shader-template"
            hint="Start from a curated PXSL pixel-art or atmosphere shader."
          >
            <select
              id="shader-template"
              className="ps-input"
              defaultValue=""
              onChange={event => {
                const tpl = SHADER_TEMPLATES.find(t => t.id === event.target.value);
                if (tpl) {
                  setSource(tpl.source);
                  setDirty(true);
                }
                event.target.value = '';
              }}
            >
              <option value="">Apply template…</option>
              {SHADER_TEMPLATES.map(tpl => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {maps.length > 0 && onApplyToMap && (
          <div className="ps-shader-editor__apply-bar" aria-label="Apply shader to map">
            <div className="ps-shader-editor__apply-title">
              <strong>Apply to Map</strong>
              <span>
                Bind this <code>.pxsl</code> shader directly to a map as its Skybox or Custom
                Post-FX.
              </span>
            </div>
            <div className="ps-shader-editor__apply-controls">
              <select
                aria-label="Target map"
                className="ps-input"
                value={targetMapId}
                onChange={e => setTargetMapId(e.target.value)}
              >
                {maps.map(m => (
                  <option key={m} value={m}>
                    Map: {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Shader usage slot"
                className="ps-input"
                value={applyRole}
                onChange={e => setApplyRole(e.target.value)}
              >
                <option value="skybox">Slot: Zone Skybox</option>
                <option value="postfx">Slot: Custom Post-FX</option>
              </select>
              <Button
                variant="primary"
                onClick={handleApplyShader}
                disabled={!targetMapId || applying || loading}
              >
                {applying ? 'Applying…' : 'Save & Apply'}
              </Button>
            </div>
            {applyMessage && (
              <div className="ps-shader-editor__apply-status" role="status">
                {applyMessage}
              </div>
            )}
          </div>
        )}

        <div
          className="ps-shader-editor__mode-bar"
          role="group"
          aria-label="Shader editor view mode"
        >
          {[
            { id: 'split', label: 'Split View' },
            { id: 'code', label: 'Code Only' },
            { id: 'preview', label: 'Preview Only' },
          ].map(m => (
            <Button
              key={m.id}
              variant={viewMode === m.id ? 'primary' : 'secondary'}
              onClick={() => setViewMode(m.id)}
            >
              {m.label}
            </Button>
          ))}
        </div>

        <div className={`ps-shader-editor__workspace ps-shader-editor__workspace--${viewMode}`}>
          {viewMode !== 'preview' && (
            <section className="ps-shader-editor__source">
              <div className="ps-shader-editor__section-heading">
                <div>
                  <h3>
                    Shader source (
                    {(selectedPath || name || 'shader').endsWith('.glsl') ? 'GLSL' : 'PXSL'})
                  </h3>
                  <p>
                    Syntax-highlighted vertex &amp; fragment code rendered live in PixoSpritz’s
                    WebGL2 loop.
                  </p>
                </div>
                {loading && <Badge>Loading asset…</Badge>}
              </div>
              <div className="ps-shader-editor__monaco">
                <Editor
                  height="100%"
                  theme={getMonacoTheme(editorThemeMode)}
                  language={resolveMonacoLanguage(
                    '',
                    selectedPath || `${name || 'custom-shader'}.pxsl`
                  )}
                  value={source}
                  onChange={nextVal => {
                    setSource(nextVal ?? '');
                    setDirty(true);
                  }}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 13,
                    lineNumbers: 'on',
                    scrollBeyondLastLine: false,
                    wordWrap: 'on',
                    automaticLayout: true,
                    readOnly: loading,
                  }}
                  loading={
                    <textarea
                      aria-label="PXSL shader source"
                      className="ps-input ps-code ps-shader-editor__textarea"
                      value={source}
                      onChange={event => {
                        setSource(event.target.value);
                        setDirty(true);
                      }}
                      spellCheck={false}
                      autoCapitalize="off"
                      autoCorrect="off"
                      disabled={loading}
                    />
                  }
                />
              </div>
            </section>
          )}

          {viewMode !== 'code' && (
            <section className="ps-shader-editor__preview" aria-label="Shader preview">
              <div className="ps-shader-editor__section-heading">
                <div>
                  <h3>Live preview</h3>
                  <p>Animated preview texture, standard mesh attributes, and engine uniforms.</p>
                </div>
                <span
                  className={`ps-shader-editor__status is-${previewStatus.state}`}
                  role="status"
                  aria-live="polite"
                >
                  <i aria-hidden="true" />
                  {previewStatus.state === 'ready'
                    ? 'Running'
                    : previewStatus.state === 'error'
                      ? 'Needs repair'
                      : 'Compiling'}
                </span>
              </div>
              <div className="ps-shader-editor__canvas-wrap">
                <canvas
                  ref={canvasRef}
                  className="ps-shader-editor__canvas"
                  aria-label="Animated shader output"
                />
                {previewStatus.state === 'error' && (
                  <pre className="ps-shader-editor__error">{previewStatus.message}</pre>
                )}
              </div>
              <div className="ps-shader-editor__metrics">
                <span>{previewStatus.message}</span>
                {timing && previewStatus.state === 'ready' && (
                  <span>
                    PXSL {timing.transpileMs.toFixed(2)} ms · GLSL compile{' '}
                    {timing.compileMs.toFixed(2)} ms
                  </span>
                )}
              </div>
              {previewUniforms.length > 0 && (
                <div
                  className="ps-shader-editor__uniforms"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  {previewUniforms.map(u => {
                    const val = uniformValues[u.name] ?? u.defaultValue;
                    if (u.type === 'float') {
                      return (
                        <label key={u.name} style={{ display: 'grid', gap: 2, fontSize: 11 }}>
                          <span>
                            {u.name}: {Number(val).toFixed(2)}
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={4}
                            step={0.05}
                            value={Number(val) || 0}
                            onChange={e => {
                              const nextVal = parseFloat(e.target.value);
                              setUniformValues(prev => {
                                const next = { ...prev, [u.name]: nextVal };
                                uniformOverridesRef.current = next;
                                return next;
                              });
                            }}
                          />
                        </label>
                      );
                    }
                    if (u.type === 'vec3' && Array.isArray(val)) {
                      const hex = `#${val
                        .map(c =>
                          Math.round(Math.max(0, Math.min(1, Number(c) || 0)) * 255)
                            .toString(16)
                            .padStart(2, '0')
                        )
                        .join('')}`;
                      return (
                        <label
                          key={u.name}
                          style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}
                        >
                          <input
                            type="color"
                            value={hex}
                            onChange={e => {
                              const h = e.target.value.replace('#', '');
                              const rgb = [
                                parseInt(h.slice(0, 2), 16) / 255,
                                parseInt(h.slice(2, 4), 16) / 255,
                                parseInt(h.slice(4, 6), 16) / 255,
                              ];
                              setUniformValues(prev => {
                                const next = { ...prev, [u.name]: rgb };
                                uniformOverridesRef.current = next;
                                return next;
                              });
                            }}
                          />
                          <span>{u.name}</span>
                        </label>
                      );
                    }
                    return null;
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </Modal>
    </>
  );
}

ShaderEditor.propTypes = {
  shader: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  shaders: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.object])),
  maps: PropTypes.arrayOf(PropTypes.string),
  readShader: PropTypes.func,
  onSave: PropTypes.func,
  onApplyToMap: PropTypes.func,
  onClose: PropTypes.func,
  onDelete: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
  embedded: PropTypes.bool,
};
