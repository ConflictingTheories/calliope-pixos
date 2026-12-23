/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – EditorShellInspector
 * Unified right-hand context-aware inspector panel hosting both:
 *  - Active tool inspector controls (via ShellInspectorPortal / ToolInspectorLayout)
 *  - Package asset inspector (zero-flicker preview, snippet preview, tool integration,
 *    validation issues, and cross-asset links)
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  Play,
  Trash2,
  Wrench,
} from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { resolveToolForFile } from './toolRegistry.js';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const TEXT_PREVIEW_RE = /\.(?:pxs|pxsl|pxfx|pxc|json|md|txt|glsl|vert|frag)$/i;
const PIXEL_ART_RE = /\.(?:png|gif|bmp)$/i;

function EditorShellInspectorImpl({
  isNarrow,
  isResizable = false,
  hasToolInspector = false,
  toolInspectorTitle = null,
  onSlotMount = null,
  selectedAsset,
  selectedThumb,
  selectedAssetIssues,
  onSwitchToAssets,
  onClose,
  onPlay,
  onOpenAsset,
  onOpenAsText,
  onReadAssetText,
  onAssetDelete,
  onAssetLink,
  toast,
}) {
  const [mode, setMode] = useState(hasToolInspector ? 'tool' : 'asset');
  const [thumbFailed, setThumbFailed] = useState(false);
  const [textSnippet, setTextSnippet] = useState(null);
  const [snippetEpoch, setSnippetEpoch] = useState(0);
  const snippetCacheRef = useRef(new Map());

  const prevHasToolInspectorRef = useRef(hasToolInspector);
  useIsomorphicLayoutEffect(() => {
    const prev = prevHasToolInspectorRef.current;
    prevHasToolInspectorRef.current = hasToolInspector;
    if (!prev && hasToolInspector) {
      setMode('tool');
    } else if (prev && !hasToolInspector) {
      setMode('asset');
    }
  }, [hasToolInspector]);

  useEffect(() => {
    setThumbFailed(false);
  }, [selectedAsset?.path, selectedThumb]);

  useEffect(() => {
    const onSaved = e => {
      const saved = e?.detail?.paths || (e?.detail?.path ? [e.detail.path] : []);
      if (!saved.length) return;
      let hit = false;
      for (const p of saved) {
        if (snippetCacheRef.current.delete(p)) hit = true;
        if (p === selectedAsset?.path) hit = true;
      }
      if (hit) setSnippetEpoch(v => v + 1);
    };
    document.addEventListener('px:package-file-saved', onSaved);
    return () => document.removeEventListener('px:package-file-saved', onSaved);
  }, [selectedAsset?.path]);

  const effectiveMode = hasToolInspector ? mode : 'asset';

  // Lightweight, cached async text preview for code/DSL/JSON assets.
  // Only reads from JSZip when the Asset tab is actually visible so Tool tab switching stays instant.
  useEffect(() => {
    const path = selectedAsset?.path || '';
    if (
      effectiveMode !== 'asset' ||
      !path ||
      selectedThumb ||
      !TEXT_PREVIEW_RE.test(path) ||
      typeof onReadAssetText !== 'function'
    ) {
      if (!path || selectedThumb || !TEXT_PREVIEW_RE.test(path)) {
        setTextSnippet(null);
      }
      return undefined;
    }
    const cached = snippetCacheRef.current.get(path);
    if (cached !== undefined && selectedAsset?.sync !== 'warn') {
      setTextSnippet(cached);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const raw = await onReadAssetText(path);
        if (cancelled) return;
        const head = String(raw || '').slice(0, 2048);
        const lines = head.split(/\r?\n/).slice(0, 14);
        const snippet = lines.join('\n').slice(0, 650);
        snippetCacheRef.current.set(path, snippet);
        setTextSnippet(snippet);
      } catch {
        if (!cancelled) setTextSnippet(null);
      }
    }, 16);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    effectiveMode,
    selectedAsset?.path,
    selectedAsset?.sync,
    selectedThumb,
    onReadAssetText,
    snippetEpoch,
  ]);

  const heading =
    effectiveMode === 'tool'
      ? toolInspectorTitle || 'Tool inspector'
      : selectedAsset
        ? 'Asset inspector'
        : 'Inspector';

  const resolvedTool = useMemo(
    () => (selectedAsset?.path ? resolveToolForFile(selectedAsset.path) : null),
    [selectedAsset?.path]
  );

  const isTextEditable = Boolean(selectedAsset?.path && TEXT_PREVIEW_RE.test(selectedAsset.path));
  const isPixelImage = Boolean(selectedAsset?.path && PIXEL_ART_RE.test(selectedAsset.path));

  return (
    <aside
      id="editor-inspector-panel"
      className={`editor-shell__inspector${isResizable ? ' editor-shell__inspector--resizable' : ''}`}
      role={isNarrow ? 'dialog' : undefined}
      aria-label={isNarrow ? 'Inspector' : undefined}
    >
      {isNarrow && (
        <div className="editor-shell__drawer-switch">
          <Button variant="ghost" size="sm" onClick={onSwitchToAssets} aria-expanded={false}>
            Switch to assets
          </Button>
        </div>
      )}
      <div className="editor-shell__inspector__header">
        <h3>{heading}</h3>
        <div className="editor-shell__inspector__header-right">
          {hasToolInspector && (
            <div
              className="editor-shell__inspector__tabs"
              role="tablist"
              aria-label="Inspector mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'tool'}
                className={`editor-shell__inspector__tab${effectiveMode === 'tool' ? ' is-active' : ''}`}
                onClick={() => setMode('tool')}
              >
                Tool
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveMode === 'asset'}
                className={`editor-shell__inspector__tab${effectiveMode === 'asset' ? ' is-active' : ''}`}
                onClick={() => setMode('asset')}
              >
                Asset
              </button>
            </div>
          )}
          <button
            type="button"
            className="editor-shell__inspector__collapse"
            onClick={onClose}
            title="Collapse inspector"
            aria-label="Collapse inspector"
            aria-expanded="true"
            aria-controls="editor-inspector-panel"
          >
            ×
          </button>
        </div>
      </div>

      {/* Tool portal mount stays in the DOM while inspector is open so portaled tool state persists across Tool/Asset tab switches */}
      <div
        ref={onSlotMount}
        className="editor-shell__inspector__portal"
        hidden={effectiveMode !== 'tool'}
      />

      {effectiveMode === 'asset' && (
        <div className="editor-shell__inspector__body">
          {selectedAsset ? (
            <>
              {selectedThumb && !thumbFailed && (
                <div className="editor-shell__inspector__preview px-checkerboard">
                  <img
                    key={selectedAsset.path}
                    src={selectedThumb}
                    alt={selectedAsset.name}
                    className={isPixelImage ? 'is-pixelated' : undefined}
                    decoding="async"
                    onError={() => setThumbFailed(true)}
                  />
                </div>
              )}

              {!selectedThumb && textSnippet && (
                <div className="editor-shell__inspector__snippet" aria-label="Source preview">
                  <div className="editor-shell__inspector__snippet-head">
                    <FileCode2 size={11} aria-hidden="true" />
                    <span>Preview</span>
                  </div>
                  <pre>{textSnippet}</pre>
                </div>
              )}

              <dl className="editor-shell__inspector__details">
                <dt>Package asset</dt>
                <dd>{selectedAsset.displayName || selectedAsset.name}</dd>
                <dt>Type &amp; Status</dt>
                <dd className="editor-shell__inspector__badges">
                  <span className="editor-shell__inspector__type-badge">
                    {selectedAsset.category}
                  </span>
                  <span
                    className={`editor-shell__inspector__sync-badge${
                      selectedAsset.sync === 'warn' ? ' is-modified' : ''
                    }`}
                  >
                    {selectedAsset.sync === 'warn' ? 'Modified' : 'In sync'}
                  </span>
                </dd>
                <dt>Package path</dt>
                <dd className="editor-shell__inspector__path-row">
                  <code>{selectedAsset.path}</code>
                  <button
                    type="button"
                    className="editor-shell__inspector__copy"
                    title="Copy path"
                    aria-label="Copy asset path"
                    onClick={() => {
                      navigator.clipboard?.writeText(selectedAsset.path);
                      toast.info(`Copied ${selectedAsset.path}`);
                    }}
                  >
                    <Copy size={12} />
                  </button>
                </dd>
              </dl>

              <section
                className="editor-shell__inspector__actions"
                aria-label="Asset quick actions"
              >
                {onOpenAsset && resolvedTool && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => onOpenAsset(selectedAsset.path)}
                    title={`Open in ${resolvedTool.title}`}
                  >
                    <Wrench size={12} aria-hidden="true" />
                    Open in {resolvedTool.title}
                  </Button>
                )}
                {selectedAsset.category === 'maps' && onPlay && (
                  <Button variant="secondary" size="sm" onClick={onPlay}>
                    <Play size={12} aria-hidden="true" />
                    Test Scene
                  </Button>
                )}
                {onOpenAsText && isTextEditable && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpenAsText(selectedAsset.path)}
                  >
                    {selectedAsset.path.endsWith('.json') ? (
                      <>
                        <ExternalLink size={12} aria-hidden="true" />
                        Edit JSON
                      </>
                    ) : (
                      <>
                        <Code2 size={12} aria-hidden="true" />
                        Edit Source
                      </>
                    )}
                  </Button>
                )}
                {onAssetDelete && (
                  <Button variant="ghost" size="sm" onClick={onAssetDelete}>
                    <Trash2 size={12} aria-hidden="true" />
                    Delete
                  </Button>
                )}
              </section>

              {selectedAssetIssues.length > 0 && (
                <section
                  className="editor-shell__inspector__issues"
                  aria-label="Asset validation issues"
                >
                  <h4>Validation ({selectedAssetIssues.length})</h4>
                  {selectedAssetIssues.map((issue, idx) => (
                    <div
                      key={idx}
                      className={`editor-shell__inspector__issue is-${issue.severity || 'warning'}`}
                    >
                      {issue.severity === 'error' ? (
                        <AlertCircle size={13} />
                      ) : (
                        <AlertTriangle size={13} />
                      )}
                      <span>{issue.message}</span>
                    </div>
                  ))}
                </section>
              )}

              {(selectedAsset.links?.length > 0 || selectedAsset.referencedBy?.length > 0) && (
                <section
                  className="editor-shell__inspector__related"
                  aria-label="Related package assets"
                >
                  <h4>Related assets</h4>
                  {selectedAsset.links?.length > 0 && (
                    <div className="editor-shell__inspector__link-group">
                      <span>Uses</span>
                      {selectedAsset.links.map(link => (
                        <button
                          key={`${link.type}:${link.target}`}
                          type="button"
                          onClick={() => onAssetLink?.(link.target, link.label)}
                          title={`Open ${link.target}`}
                        >
                          {link.label}
                          <small>{link.type}</small>
                        </button>
                      ))}
                    </div>
                  )}
                  {selectedAsset.referencedBy?.length > 0 && (
                    <div className="editor-shell__inspector__link-group">
                      <span>Used by</span>
                      {selectedAsset.referencedBy.map(link => (
                        <button
                          key={link.path}
                          type="button"
                          onClick={() => onAssetLink?.(link.path, link.label)}
                          title={`Open ${link.path}`}
                        >
                          {link.label}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            <div className="editor-shell__inspector__empty">
              <p>Select a package asset to see its preview, actions, and wiring.</p>
              <p>
                Maps are zones; scripts, shaders, VFX, and cutscenes connect them into a playable
                world.
              </p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

export const EditorShellInspector = memo(EditorShellInspectorImpl);
EditorShellInspector.displayName = 'EditorShellInspector';

export default EditorShellInspector;
