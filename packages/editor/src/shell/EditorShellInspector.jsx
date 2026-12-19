/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – EditorShellInspector
 * Unified right-hand context-aware inspector panel hosting both:
 *  - Active tool inspector controls (via ShellInspectorPortal / ToolInspectorLayout)
 *  - Package asset inspector (preview, metadata, quick actions, issues, related links)
 */

import { memo, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { AlertCircle, AlertTriangle, Copy, ExternalLink, Play, Trash2 } from 'lucide-react';
import { Button } from '@pixospritz/ui';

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
  onOpenAsText,
  onAssetDelete,
  onAssetLink,
  toast,
}) {
  const [mode, setMode] = useState(hasToolInspector ? 'tool' : 'asset');

  useEffect(() => {
    setMode(hasToolInspector ? 'tool' : 'asset');
  }, [hasToolInspector, toolInspectorTitle]);

  const effectiveMode = hasToolInspector ? mode : 'asset';
  const heading =
    effectiveMode === 'tool'
      ? toolInspectorTitle || 'Tool inspector'
      : selectedAsset
        ? 'Asset inspector'
        : 'Inspector';

  return (
    <aside
      id="editor-inspector-panel"
      className={`editor-shell__inspector${isResizable ? ' editor-shell__inspector--resizable' : ''}`}
      role={isNarrow ? 'dialog' : undefined}
      aria-label={isNarrow ? 'Inspector' : undefined}
    >
      {isNarrow && (
        <div className="editor-shell__drawer-switch">
          <Button appearance="subtle" size="sm" onClick={onSwitchToAssets} aria-expanded={false}>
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
              {selectedThumb && (
                <div className="editor-shell__inspector__preview px-checkerboard">
                  <img src={selectedThumb} alt={selectedAsset.name} />
                </div>
              )}

              <dl className="editor-shell__inspector__details">
                <dt>Package asset</dt>
                <dd>{selectedAsset.displayName || selectedAsset.name}</dd>
                <dt>Type</dt>
                <dd className="editor-shell__inspector__type-badge">{selectedAsset.category}</dd>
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
                {selectedAsset.category === 'maps' && onPlay && (
                  <Button appearance="primary" size="sm" onClick={onPlay}>
                    <Play size={12} aria-hidden="true" />
                    Test Scene
                  </Button>
                )}
                {onOpenAsText && selectedAsset.path.endsWith('.json') && (
                  <Button
                    appearance="subtle"
                    size="sm"
                    onClick={() => onOpenAsText(selectedAsset.path)}
                  >
                    <ExternalLink size={12} aria-hidden="true" />
                    Edit JSON
                  </Button>
                )}
                {onAssetDelete && (
                  <Button appearance="subtle" size="sm" onClick={onAssetDelete}>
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
              <p>Maps are zones; scripts and cutscenes connect them into a playable world.</p>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

EditorShellInspectorImpl.propTypes = {
  isNarrow: PropTypes.bool,
  isResizable: PropTypes.bool,
  hasToolInspector: PropTypes.bool,
  toolInspectorTitle: PropTypes.string,
  onSlotMount: PropTypes.func,
  selectedAsset: PropTypes.object,
  selectedThumb: PropTypes.string,
  selectedAssetIssues: PropTypes.arrayOf(PropTypes.object),
  onSwitchToAssets: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  onPlay: PropTypes.func,
  onOpenAsText: PropTypes.func,
  onAssetDelete: PropTypes.func,
  onAssetLink: PropTypes.func,
  toast: PropTypes.oneOfType([PropTypes.func, PropTypes.object]).isRequired,
};

export const EditorShellInspector = memo(EditorShellInspectorImpl);
EditorShellInspector.displayName = 'EditorShellInspector';

export default EditorShellInspector;
