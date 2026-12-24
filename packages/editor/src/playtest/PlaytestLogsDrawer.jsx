import { X } from 'lucide-react';

/**
 * Runtime Engine Console drawer for `SceneTest`.
 * @param {{ logs: Array<{ level?: string, component?: string, text?: string }>, onClear: () => void }} props
 * @returns {JSX.Element}
 */
export function PlaytestLogsDrawer({ logs, onClear }) {
  return (
    <div className="ps-scene-test-logs">
      <div className="ps-scene-test-logs-header">
        <span>Engine Console</span>
        <button
          type="button"
          className="ps-btn-icon"
          onClick={onClear}
          aria-label="Clear logs"
          title="Clear logs"
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>
      <div className="ps-scene-test-logs-body">
        {logs.length === 0 ? (
          <div className="ps-scene-test-logs-empty">No runtime messages yet.</div>
        ) : (
          logs.map((m, i) => (
            <div key={i} className={`ps-scene-test-log is-${m.level || 'info'}`}>
              <span className="ps-scene-test-log-comp">[{m.component}]</span> <span>{m.text}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
