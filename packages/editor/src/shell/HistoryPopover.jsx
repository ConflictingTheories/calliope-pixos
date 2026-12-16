/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – Unified History Popover (ED-03)
 * ---------------------------------------------------------------
 * Surfaces all three undo/redo scopes in one inspectable panel:
 *   1. Active Tool (tab-scoped)
 *   2. Global Commands (CommandBus)
 *   3. Creator Intents (New NPC / Room / Portal / Quest)
 *
 * Shows which action Ctrl+Z / Ctrl+Shift+Z will execute next and
 * lets creators trigger undo/redo on any individual scope directly.
 */

import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { History, Redo, Undo } from 'lucide-react';
import { Button } from '@pixospritz/ui/studio';

const MAX_VISIBLE_ENTRIES = 6;

/**
 * Renders the ScopeSection component.
 * @param {{ title: string, scopeKey: string, undoEntries: Array<any>, redoEntries: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
function ScopeSection({ title, scopeKey, undoEntries, redoEntries, onUndoScope, onRedoScope }) {
  const canUndo = undoEntries.length > 0;
  const canRedo = redoEntries.length > 0;
  return (
    <section className="editor-shell__history-scope" aria-label={title}>
      <div className="editor-shell__history-scope__head">
        <span className="editor-shell__history-scope__title">
          {title}
          <small className="editor-shell__history-scope__count">
            {undoEntries.length} undo · {redoEntries.length} redo
          </small>
        </span>
        <div className="editor-shell__history-scope__btns">
          <button
            type="button"
            className="editor-shell__history-mini-btn"
            disabled={!canUndo}
            onClick={() => onUndoScope?.(scopeKey)}
            aria-label={`Undo ${title}`}
            title={`Undo in ${title}`}
          >
            <Undo size={11} aria-hidden="true" />
            Undo
          </button>
          <button
            type="button"
            className="editor-shell__history-mini-btn"
            disabled={!canRedo}
            onClick={() => onRedoScope?.(scopeKey)}
            aria-label={`Redo ${title}`}
            title={`Redo in ${title}`}
          >
            <Redo size={11} aria-hidden="true" />
            Redo
          </button>
        </div>
      </div>
      {canUndo || canRedo ? (
        <ul className="editor-shell__history-list">
          {undoEntries.slice(0, MAX_VISIBLE_ENTRIES).map((entry, idx) => (
            <li
              key={entry.id || `${scopeKey}_u_${idx}`}
              className={`editor-shell__history-item${idx === 0 ? ' is-next' : ''}`}
            >
              <span className="editor-shell__history-badge">Undo</span>
              <span className="editor-shell__history-label">{entry.label}</span>
              {entry.fileCount > 0 && (
                <span className="editor-shell__history-meta">{entry.fileCount} files</span>
              )}
            </li>
          ))}
          {redoEntries.slice(0, 3).map((entry, idx) => (
            <li
              key={entry.id || `${scopeKey}_r_${idx}`}
              className="editor-shell__history-item is-redo"
            >
              <span className="editor-shell__history-badge">Redo</span>
              <span className="editor-shell__history-label">{entry.label}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="editor-shell__history-empty">No edits recorded in this scope.</p>
      )}
    </section>
  );
}

ScopeSection.propTypes = {
  title: PropTypes.string.isRequired,
  scopeKey: PropTypes.string.isRequired,
  undoEntries: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string,
      label: PropTypes.string,
      fileCount: PropTypes.number,
    })
  ).isRequired,
  redoEntries: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string,
      label: PropTypes.string,
    })
  ).isRequired,
  onUndoScope: PropTypes.func,
  onRedoScope: PropTypes.func,
};

/**
 * Renders the HistoryPopover component.
 * @param {{ disabled?: boolean, historyStacks?: Record<string, any>, onUndoScope?: Function, onRedoScope?: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function HistoryPopover({
  disabled = false,
  historyStacks = null,
  onUndoScope = null,
  onRedoScope = null,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocDown = e => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = e => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!historyStacks) return null;

  const totalUndo =
    (historyStacks.tool?.undo?.length || 0) +
    (historyStacks.bus?.undo?.length || 0) +
    (historyStacks.intent?.undo?.length || 0);
  const totalRedo =
    (historyStacks.tool?.redo?.length || 0) +
    (historyStacks.bus?.redo?.length || 0) +
    (historyStacks.intent?.redo?.length || 0);

  return (
    <div className="editor-shell__history-menu" ref={wrapRef}>
      <Button
        appearance="subtle"
        size="sm"
        disabled={disabled}
        active={open}
        aria-label="Undo and Redo History"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Inspect all undo/redo stacks (Active Tool, Global Commands, Creator Intents)"
        onClick={() => setOpen(v => !v)}
      >
        <History size={14} aria-hidden="true" />
        History{totalUndo + totalRedo > 0 ? ` (${totalUndo})` : ''}
      </Button>
      {open && (
        <div
          className="editor-shell__history-popover"
          role="dialog"
          aria-label="Unified Undo and Redo History"
        >
          <div className="editor-shell__history-header">
            <strong>Edit History</strong>
            <span className="editor-shell__history-rule">
              Ctrl+Z: Active Tool → Latest Global / Intent
            </span>
          </div>

          <div className="editor-shell__history-next">
            <div>
              <span className="editor-shell__history-next-k">Next Undo:</span>{' '}
              {historyStacks.nextUndo ? (
                <span>
                  {historyStacks.nextUndo.label}{' '}
                  <small>({historyStacks.nextUndo.scopeLabel})</small>
                </span>
              ) : (
                <small>Nothing to undo</small>
              )}
            </div>
            <div>
              <span className="editor-shell__history-next-k">Next Redo:</span>{' '}
              {historyStacks.nextRedo ? (
                <span>
                  {historyStacks.nextRedo.label}{' '}
                  <small>({historyStacks.nextRedo.scopeLabel})</small>
                </span>
              ) : (
                <small>Nothing to redo</small>
              )}
            </div>
          </div>

          <ScopeSection
            title={historyStacks.tool?.scopeLabel || 'Active Tool'}
            scopeKey="tool"
            undoEntries={historyStacks.tool?.undo || []}
            redoEntries={historyStacks.tool?.redo || []}
            onUndoScope={onUndoScope}
            onRedoScope={onRedoScope}
          />
          <ScopeSection
            title={historyStacks.bus?.scopeLabel || 'Global Commands'}
            scopeKey="bus"
            undoEntries={historyStacks.bus?.undo || []}
            redoEntries={historyStacks.bus?.redo || []}
            onUndoScope={onUndoScope}
            onRedoScope={onRedoScope}
          />
          <ScopeSection
            title={historyStacks.intent?.scopeLabel || 'Creator Intents'}
            scopeKey="intent"
            undoEntries={historyStacks.intent?.undo || []}
            redoEntries={historyStacks.intent?.redo || []}
            onUndoScope={onUndoScope}
            onRedoScope={onRedoScope}
          />
        </div>
      )}
    </div>
  );
}

HistoryPopover.propTypes = {
  disabled: PropTypes.bool,
  historyStacks: PropTypes.shape({
    nextUndo: PropTypes.object,
    nextRedo: PropTypes.object,
    tool: PropTypes.object,
    bus: PropTypes.object,
    intent: PropTypes.object,
  }),
  onUndoScope: PropTypes.func,
  onRedoScope: PropTypes.func,
};
