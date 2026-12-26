/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Pause, Play, RotateCcw, Save, Sparkles, X } from 'lucide-react';
import { Button, SegmentedControl } from '@pixospritz/ui';
import {
  compilePxfx,
  getPixelVfxSource,
  listPixelVfx,
  parsePxfx,
  registerPxfxSource,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import {
  blitPixelFrameToCanvas,
  clearPixelFrame,
  createPixelFrame,
} from 'pixospritz-core/engine/core/vfx/PixelVfxBuffer.js';
import { getMonacoTheme, registerAllEditorLanguages } from '../../shared/monacoLanguages.js';

const OPCODE_SNIPPETS = [
  { op: 'RING', line: '  RING   x=0 y=0 rx=4..28 ry=2..14 col=1 glow=0 thick=2 ease=out' },
  { op: 'BURST', line: '  BURST  n=24 x=0 y=0 speed=14..42 grav=20 col=0..2 glow=1 size=1..2' },
  { op: 'SPARK', line: '  SPARK  n=12 x=0 y=0 r=6..24 arm=2..1 col=0 glow=0' },
  { op: 'WAVE', line: '  WAVE   x=0 y=0 amp=4..0 freq=0.4 r=6..30 col=1 glow=1 ease=out' },
  {
    op: 'FRACTAL',
    line: '  FRACTAL kind=bolt depth=3 x=0 y=-30 len=18 spread=28 angle=90 col=0 glow=0',
  },
  {
    op: 'SLASH',
    line: '  SLASH  x=0 y=0 r=14..24 a0=-135 a1=50 sweep=1 col=0 glow=0 thick=3 ease=out',
  },
  { op: 'SMOKE', line: '  SMOKE  n=14 x=0 y=2 rise=22 spread=16 r=5..2 col=2..3' },
  { op: 'DITHER', line: '  DITHER x=0 y=0 r=16..4 density=0.65..0 col=2' },
  { op: 'BEAM', line: '  BEAM   x0=0 y0=-38 x1=0 y1=4 w=8..2 col=0 glow=1 ease=out' },
  { op: 'FLASH', line: '  FLASH  x=0 y=0 r=10..1 col=0 glow=0 ease=out' },
];

/**
 * Cohesive Studio PixoFX (.pxfx) Pixel VFX Assembly Workshop.
 * Loads any built-in library effect or package `.pxfx` file, provides Monaco
 * syntax highlighting + opcode quick-insert + live dual-buffer pixel preview,
 * saves `vfx/<id>.pxfx` into the package, and inserts beats into the timeline.
 */
export default function PxfxWorkshopPanel({
  fullWorkspace = false,
  initialSource = null,
  initialEffectId = 'explosion',
  packagePxfxFiles = [],
  onReadPackageText = null,
  onSavePxfx = null,
  onAddBeat = null,
  onClose = null,
}) {
  const [source, setSource] = useState(
    () => initialSource || getPixelVfxSource(initialEffectId) || getPixelVfxSource('fire') || ''
  );
  const [playing, setPlaying] = useState(true);
  const [layerView, setLayerView] = useState('both'); // 'both' | 'back' | 'front'
  const [previewScale, setPreviewScale] = useState(1.25);
  const [restartTick, setRestartTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [editorThemeMode, setEditorThemeMode] = useState(() =>
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'light'
      ? 'light'
      : 'dark'
  );
  const [MonacoEditorComp, setMonacoEditorComp] = useState(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (initialSource) setSource(initialSource);
  }, [initialSource]);

  useEffect(() => {
    if (typeof window === 'undefined' || import.meta.env?.MODE === 'test') return undefined;
    let alive = true;
    Promise.all([import('@monaco-editor/react'), import('../../monacoSetup.js')])
      .then(([mod, setup]) => {
        if (!alive) return;
        mod.loader?.config?.({ monaco: setup.monaco });
        registerAllEditorLanguages(setup.monaco);
        setMonacoEditorComp(() => mod.default);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined')
      return undefined;
    const root = document.documentElement;
    const syncTheme = () =>
      setEditorThemeMode(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  const libraryByCategory = useMemo(() => {
    const groups = new Map();
    for (const fx of listPixelVfx()) {
      if (!fx.hasPxfxSource) continue;
      const cat = fx.category || 'custom';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(fx);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, []);

  const parsed = useMemo(() => parsePxfx(source), [source]);
  const compiled = useMemo(() => compilePxfx(source), [source]);
  const opCount = useMemo(
    () => parsed.ast.phases.reduce((sum, ph) => sum + (ph.ops?.length || 0), 0),
    [parsed]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const frame = createPixelFrame(160, 100);
    const fx = compiled.create({ x: 80, y: 54, scale: previewScale, loop: true });
    let rafId = 0;
    let last = performance.now();

    const tick = now => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (playing) fx.update(dt);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      clearPixelFrame(frame);
      if (layerView !== 'front') fx.draw(frame, 'back');
      if (layerView !== 'back') fx.draw(frame, 'front');
      blitPixelFrameToCanvas(frame, ctx, 0, 0, canvas.width, canvas.height);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [compiled, playing, layerView, previewScale, restartTick]);

  const handleLoadBuiltin = id => {
    if (!id) return;
    const next = getPixelVfxSource(id);
    if (next) {
      setSource(next);
      setRestartTick(t => t + 1);
      setPlaying(true);
    }
  };

  const handleLoadPackageFile = async path => {
    if (!path || typeof onReadPackageText !== 'function') return;
    try {
      const txt = await onReadPackageText(path);
      if (typeof txt === 'string' && txt.trim()) {
        setSource(txt);
        setRestartTick(t => t + 1);
        setPlaying(true);
      }
    } catch {
      /* handled by caller */
    }
  };

  const handleInsertOpcode = snippet => {
    setSource(prev => `${prev.replace(/\s*$/, '')}\n${snippet}\n`);
  };

  const handleSaveAndRegister = async addToTimeline => {
    setSaving(true);
    try {
      const fxId = registerPxfxSource(source);
      const path = `vfx/${fxId}.pxfx`;
      if (typeof onSavePxfx === 'function') {
        await onSavePxfx({ id: fxId, path, source });
      }
      if (addToTimeline && typeof onAddBeat === 'function') {
        onAddBeat({
          id: fxId,
          path,
          durationMs: Math.round((compiled.defaultDuration || 0.75) * 1000),
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const hasErrors = parsed.errors.length > 0;

  return (
    <section
      className={`vfx-pxfx-workshop${fullWorkspace ? ' vfx-pxfx-workshop--full' : ''}`}
      aria-label="PixoFX Assembly Workshop"
    >
      <header className="vfx-pxfx-workshop__header">
        <div className="vfx-pxfx-workshop__title-group">
          <Code2 size={14} className="vfx-skill-editor__brand-icon" aria-hidden="true" />
          <strong>PixoFX (.pxfx) Workshop</strong>
          <span className={`vfx-pxfx-workshop__status${hasErrors ? ' is-error' : ' is-ok'}`}>
            {hasErrors ? `${parsed.errors.length} error(s)` : 'Ready'}
          </span>
        </div>

        <div className="vfx-pxfx-workshop__controls">
          <select
            aria-label="Load built-in PixoFX effect"
            className="ps-input vfx-pxfx-workshop__select"
            value=""
            onChange={e => handleLoadBuiltin(e.target.value)}
          >
            <option value="">Load any library effect ({listPixelVfx().length})…</option>
            {libraryByCategory.map(([cat, items]) => (
              <optgroup key={cat} label={cat.toUpperCase()}>
                {items.map(fx => (
                  <option key={fx.id} value={fx.id}>
                    {fx.label} ({fx.id})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {packagePxfxFiles.length > 0 && onReadPackageText && (
            <select
              aria-label="Open package .pxfx file"
              className="ps-input vfx-pxfx-workshop__select"
              value=""
              onChange={e => handleLoadPackageFile(e.target.value)}
            >
              <option value="">Package .pxfx ({packagePxfxFiles.length})…</option>
              {packagePxfxFiles.map(p => (
                <option key={p} value={p}>
                  {p.replace(/^vfx\//, '')}
                </option>
              ))}
            </select>
          )}

          {onClose && (
            <Button
              size="small"
              variant="ghost"
              onClick={onClose}
              aria-label="Close PixoFX workshop"
              title="Close PixoFX workshop"
            >
              <X size={13} />
            </Button>
          )}
        </div>
      </header>

      <div className="vfx-pxfx-workshop__opcodes" role="toolbar" aria-label="Insert PixoFX opcode">
        <span className="vfx-pxfx-workshop__opcodes-label">Insert opcode:</span>
        {OPCODE_SNIPPETS.map(item => (
          <button
            key={item.op}
            type="button"
            className="vfx-token-chip"
            onClick={() => handleInsertOpcode(item.line)}
            title={`Append ${item.op} instruction`}
          >
            + {item.op}
          </button>
        ))}
      </div>

      <div className="vfx-pxfx-workshop__body">
        <div className="vfx-pxfx-workshop__code-col">
          <div className="vfx-pxfx-workshop__monaco">
            {MonacoEditorComp ? (
              <MonacoEditorComp
                height={fullWorkspace ? '100%' : '248px'}
                theme={getMonacoTheme(editorThemeMode)}
                language="pxfx"
                value={source}
                onChange={val => setSource(val ?? '')}
                options={{
                  minimap: { enabled: false },
                  fontSize: 12,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  wordWrap: 'off',
                  automaticLayout: true,
                  tabSize: 2,
                }}
              />
            ) : (
              <textarea
                aria-label="PixoFX assembly source"
                className="ps-input vfx-pxfx-workshop__textarea"
                spellCheck={false}
                value={source}
                onChange={e => setSource(e.target.value)}
                rows={12}
              />
            )}
          </div>

          {hasErrors && (
            <div role="alert" className="vfx-pxfx-workshop__errors">
              {parsed.errors.map((err, i) => (
                <div key={i}>
                  Line {err.line}: {err.message}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="vfx-pxfx-workshop__preview-col">
          <div className="vfx-pxfx-workshop__preview-head">
            <SegmentedControl
              ariaLabel="PixoFX preview layer"
              value={layerView}
              onChange={setLayerView}
              options={[
                { value: 'both', label: 'Both' },
                { value: 'back', label: 'Back' },
                { value: 'front', label: 'Front' },
              ]}
            />
            <select
              aria-label="PixoFX preview scale"
              className="ps-input vfx-pxfx-workshop__scale"
              value={previewScale}
              onChange={e => setPreviewScale(Number(e.target.value))}
            >
              <option value={0.75}>0.75×</option>
              <option value={1}>1×</option>
              <option value={1.25}>1.25×</option>
              <option value={1.75}>1.75×</option>
            </select>
          </div>

          <div className="vfx-pxfx-workshop__stage px-checkerboard">
            <canvas
              ref={canvasRef}
              width={320}
              height={200}
              aria-label="Live PixoFX pixel preview"
              className="vfx-pxfx-workshop__canvas"
            />
          </div>

          <div className="vfx-pxfx-workshop__meta">
            <span>
              ID: <code>{parsed.ast.id}</code>
            </span>
            <span>
              {parsed.ast.phases.length} phase(s) · {opCount} op(s) · {parsed.ast.duration}s
            </span>
          </div>

          <div className="vfx-pxfx-workshop__palette" aria-label="Active PixoFX palette">
            {parsed.ast.palette.map((hex, i) => (
              <span
                key={`${hex}-${i}`}
                className="vfx-pxfx-workshop__swatch"
                style={{ background: hex }}
                title={`col=${i} (${hex})`}
              />
            ))}
          </div>

          <div className="vfx-pxfx-workshop__actions">
            <Button
              size="small"
              variant="secondary"
              onClick={() => setPlaying(p => !p)}
              aria-label={playing ? 'Pause PixoFX preview' : 'Play PixoFX preview'}
            >
              {playing ? <Pause size={12} /> : <Play size={12} />}
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Button
              size="small"
              variant="ghost"
              onClick={() => {
                setRestartTick(t => t + 1);
                setPlaying(true);
              }}
              title="Restart PixoFX animation"
            >
              <RotateCcw size={12} />
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={saving || hasErrors}
              onClick={() => handleSaveAndRegister(false)}
            >
              <Save size={12} /> Save .pxfx
            </Button>
            {onAddBeat && (
              <Button
                size="small"
                variant="primary"
                disabled={saving || hasErrors}
                onClick={() => handleSaveAndRegister(true)}
              >
                <Sparkles size={12} /> Save &amp; Add Beat
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
