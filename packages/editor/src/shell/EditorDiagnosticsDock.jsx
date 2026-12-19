/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – EditorDiagnosticsDock
 * Bottom tabbed diagnostics dock hosting the Developer Console
 * and clickable package validation Problems list.
 */

import { memo } from 'react';
import PropTypes from 'prop-types';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import ConsolePanel from '../tools/script-editor/ConsolePanel.jsx';

function EditorDiagnosticsDockImpl({
  dockTab,
  setDockTab,
  consoleState,
  onConsoleExecute,
  validationIssues,
  errorCount,
  warningCount,
  onValidate,
  onToggleConsole,
  onProblemClick,
}) {
  return (
    <section className="editor-shell__console" aria-label="Developer Console">
      <div className="editor-shell__console__header">
        <div className="editor-shell__console__tabs" role="tablist" aria-label="Diagnostics">
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'console'}
            className={`editor-shell__console__tab${dockTab === 'console' ? ' is-active' : ''}`}
            onClick={() => setDockTab('console')}
          >
            <Terminal size={12} aria-hidden="true" />
            Developer Console
            {consoleState?.messages?.length > 0 && (
              <span className="editor-shell__console__count">
                {consoleState.messages.length}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'problems'}
            className={`editor-shell__console__tab${dockTab === 'problems' ? ' is-active' : ''}`}
            onClick={() => setDockTab('problems')}
          >
            <AlertTriangle size={12} aria-hidden="true" />
            Problems
            {errorCount + warningCount > 0 && (
              <span
                className={`editor-shell__console__count${
                  errorCount > 0 ? ' is-error' : ' is-warn'
                }`}
              >
                {errorCount + warningCount}
              </span>
            )}
          </button>
        </div>
        <div className="editor-shell__console__header-actions">
          {dockTab === 'problems' && onValidate && (
            <button
              type="button"
              className="editor-shell__console__action"
              onClick={onValidate}
              title="Re-run package validation"
            >
              <RefreshCw size={12} aria-hidden="true" />
              Re-check
            </button>
          )}
          {onToggleConsole && (
            <button
              type="button"
              className="editor-shell__console__close"
              onClick={() => onToggleConsole(false)}
              title="Close console"
              aria-label="Close console"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {dockTab === 'console' ? (
        <ConsolePanel
          messages={consoleState?.messages || []}
          onClear={consoleState?.clear}
          onExecute={onConsoleExecute}
          isRunning={consoleState?.isRunning}
          readOnly={!onConsoleExecute}
        />
      ) : (
        <div className="editor-shell__problems" role="tabpanel">
          {validationIssues.length === 0 ? (
            <div className="editor-shell__problems__empty">
              <CheckCircle2 size={15} />
              <span>No package or linkage issues detected.</span>
            </div>
          ) : (
            <ul className="editor-shell__problems__list">
              {validationIssues.map((issue, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    className={`editor-shell__problem-row is-${issue.severity || 'warning'}`}
                    onClick={() => onProblemClick(issue)}
                  >
                    {issue.severity === 'error' ? (
                      <AlertCircle size={13} className="editor-shell__problem-icon" />
                    ) : (
                      <AlertTriangle size={13} className="editor-shell__problem-icon" />
                    )}
                    <span className="editor-shell__problem-code">
                      {issue.code || issue.severity || 'issue'}
                    </span>
                    <span className="editor-shell__problem-path">
                      {issue.path || 'package'}
                    </span>
                    <span className="editor-shell__problem-msg">{issue.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

EditorDiagnosticsDockImpl.propTypes = {
  dockTab: PropTypes.string.isRequired,
  setDockTab: PropTypes.func.isRequired,
  consoleState: PropTypes.shape({
    messages: PropTypes.arrayOf(PropTypes.object),
    clear: PropTypes.func,
    isRunning: PropTypes.bool,
  }),
  onConsoleExecute: PropTypes.func,
  validationIssues: PropTypes.arrayOf(PropTypes.object).isRequired,
  errorCount: PropTypes.number.isRequired,
  warningCount: PropTypes.number.isRequired,
  onValidate: PropTypes.func,
  onToggleConsole: PropTypes.func,
  onProblemClick: PropTypes.func.isRequired,
};

export const EditorDiagnosticsDock = memo(EditorDiagnosticsDockImpl);
EditorDiagnosticsDock.displayName = 'EditorDiagnosticsDock';

export default EditorDiagnosticsDock;
