import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirm } from '../shared/hooks/useConfirm.jsx';
import { SelectPicker } from '../ui';
import { createPxslPreview } from './shader-preview.js';
import './ShaderEditor.css';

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

export default function ShaderEditor({
  shader,
  shaders = [],
  readShader,
  onSave,
  onClose,
  onDelete,
  embedded = false,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const [editing, setEditing] = useState(() => normalizeShader(shader));
  const [selectedPath, setSelectedPath] = useState(() => normalizeShader(shader)?.path || '');
  const [name, setName] = useState(() => normalizeShader(shader)?.name || 'custom-shader');
  const [source, setSource] = useState(shader?.source || DEFAULT_SOURCE);
  const [loading, setLoading] = useState(false);
  const [previewStatus, setPreviewStatus] = useState({
    state: 'pending',
    message: 'Preparing preview…',
  });
  const [timing, setTiming] = useState(null);
  const canvasRef = useRef(null);
  const previewRef = useRef(null);

  const loadShader = useCallback(
    async candidate => {
      const normalized = normalizeShader(candidate);
      setEditing(normalized);
      setSelectedPath(normalized?.path || '');
      setName(normalized?.name || 'custom-shader');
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
        previewRef.current = createPxslPreview(canvasRef.current, source);
        setTiming(previewRef.current);
        setPreviewStatus({ state: 'ready', message: 'Live preview running' });
      } catch (error) {
        setTiming(null);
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

  const handleSave = () => {
    const cleanName = name.trim();
    if (!/^[a-z0-9_-]+$/.test(cleanName)) {
      setPreviewStatus({
        state: 'error',
        message: 'Shader name must use lowercase letters, numbers, hyphens, or underscores.',
      });
      return;
    }
    if (previewStatus.state !== 'ready') return;
    const currentPath = editing?.path || selectedPath;
    const folder = currentPath?.includes('/')
      ? currentPath.slice(0, currentPath.lastIndexOf('/'))
      : 'shaders';
    const path = `${folder || 'shaders'}/${cleanName}.pxsl`;
    onSave?.({ name: cleanName, path, previousPath: currentPath || null, source });
  };

  saveRef.current = handleSave;

  useEffect(() => {
    if (!embedded) return undefined;
    const onShellSave = event => {
      const targetTabId = event.detail?.tabId;
      if (targetTabId && targetTabId !== 'shader-editor') return;
      event.preventDefault?.();
      saveRef.current?.();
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
      <div className={embedded ? 'ps-tab-embed' : 'ps-modal-overlay'}>
        <section
          className="ps-modal ps-modal-wide ps-shader-editor"
          role={embedded ? undefined : 'dialog'}
          aria-modal={embedded ? undefined : 'true'}
          aria-labelledby="shader-editor-title"
        >
          <header className="ps-modal-header">
            <div>
              <span className="ps-shader-editor__eyebrow">MUSHU FLOW · WEBGL2</span>
              <h2 id="shader-editor-title">{editing ? 'Edit shader asset' : 'New shader asset'}</h2>
            </div>
            {!embedded && (
              <button className="ps-btn-icon" onClick={onClose} aria-label="Close shader editor">
                ×
              </button>
            )}
          </header>

          <div className="ps-modal-body ps-shader-editor__body">
            <div className="ps-shader-editor__controls">
              {!editing && shaderOptions.length > 0 && (
                <div className="ps-field">
                  <label className="ps-field-label" htmlFor="shader-asset-select">
                    Open package shader
                  </label>
                  <SelectPicker
                    value={selectedPath}
                    onChange={value => {
                      const selected = shaders.find(item => {
                        const normalized = normalizeShader(item);
                        return (normalized.path || normalized.name) === value;
                      });
                      loadShader(selected);
                    }}
                    data={shaderOptions}
                    placeholder="Choose a .pxsl asset…"
                    aria-label="Choose a shader asset"
                  />
                </div>
              )}

              <div className="ps-field">
                <label className="ps-field-label" htmlFor="shader-name">
                  Shader name
                </label>
                <input
                  id="shader-name"
                  className="ps-input"
                  value={name}
                  onChange={event => setName(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="ps-field-hint">
                  Saved as <code>shaders/{name || 'name'}.pxsl</code>
                </span>
              </div>
            </div>

            <div className="ps-shader-editor__workspace">
              <section className="ps-shader-editor__source">
                <div className="ps-shader-editor__section-heading">
                  <div>
                    <h3>PXSL source</h3>
                    <p>
                      One vertex stage and one fragment stage. The preview uses Mushu Flow’s WebGL2
                      render loop.
                    </p>
                  </div>
                  {loading && <span className="ps-badge">Loading asset…</span>}
                </div>
                <textarea
                  aria-label="PXSL shader source"
                  className="ps-input ps-code ps-shader-editor__textarea"
                  value={source}
                  onChange={event => setSource(event.target.value)}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  disabled={loading}
                />
              </section>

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
              </section>
            </div>
          </div>

          <footer className="ps-modal-footer">
            <div>
              {editing && onDelete && (
                <button
                  className="ps-btn ps-btn-danger"
                  onClick={async () => {
                    if (await confirm(`Delete shader "${name}"? This cannot be undone.`))
                      onDelete(editing);
                  }}
                >
                  Delete shader
                </button>
              )}
            </div>
            <div>
              {!embedded && (
                <button className="ps-btn ps-btn-secondary" onClick={onClose}>
                  Cancel
                </button>
              )}
              <button
                className="ps-btn ps-btn-primary"
                onClick={handleSave}
                disabled={previewStatus.state !== 'ready' || loading}
              >
                {editing ? 'Save shader' : 'Create shader'}
              </button>
            </div>
          </footer>
        </section>
      </div>
    </>
  );
}
