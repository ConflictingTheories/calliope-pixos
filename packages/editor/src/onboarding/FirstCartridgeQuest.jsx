import { useState } from 'react';
import PropTypes from 'prop-types';
import { CheckCircle2, ChevronDown, ChevronUp, Circle, X } from 'lucide-react';
import {
  QUEST_STAGES,
  QUEST_STEPS,
  TARGET_PROMISE_MINUTES,
  formatQuestDuration,
  isUnderTargetPromise,
  questProgress,
  timeToFirstExportMs,
} from './quest.js';
import './FirstCartridgeQuest.css';

const ACTION_LABELS = {
  openedMap: 'Open zone',
  tested: 'Test Zone',
  addedNpc: 'New NPC',
  linkedPortal: 'New Portal',
  exported: 'Export .pxz',
};

/**
 * Renders the FirstCartridgeQuest component.
 * @param {{ quest: Record<string, any>, onDismiss: Function, onReset: Function, onAction: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function FirstCartridgeQuest({ quest, onDismiss, onReset, onAction }) {
  const [collapsed, setCollapsed] = useState(false);
  if (!quest || quest.dismissed) return null;

  const done = questProgress(quest);
  const complete = Boolean(quest.exported);
  const nextStepId = QUEST_STEPS.find(s => !quest[s.id])?.id || null;
  const elapsedMs = timeToFirstExportMs(quest);
  const elapsedText = elapsedMs !== null ? formatQuestDuration(elapsedMs) : null;
  const underPromise = isUnderTargetPromise(quest);

  return (
    <aside className="first-quest" aria-label="Your first cartridge checklist">
      <header className="first-quest__header">
        <div className="first-quest__heading">
          <span className="first-quest__eyebrow">Creator quest</span>
          <strong>
            {complete
              ? 'Cartridge shipped'
              : `Your first cartridge · ${done}/${QUEST_STEPS.length}`}
          </strong>
        </div>
        <button
          type="button"
          className="first-quest__icon-btn"
          onClick={() => setCollapsed(v => !v)}
          aria-label={collapsed ? 'Expand checklist' : 'Collapse checklist'}
          aria-expanded={!collapsed}
        >
          {collapsed ? (
            <ChevronUp size={13} aria-hidden="true" />
          ) : (
            <ChevronDown size={13} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className="first-quest__icon-btn"
          onClick={onDismiss}
          aria-label="Dismiss checklist"
        >
          <X size={13} aria-hidden="true" />
        </button>
      </header>

      <div className="first-quest__bar" aria-hidden="true">
        <span style={{ width: `${(done / QUEST_STEPS.length) * 100}%` }} />
      </div>

      {!collapsed && (
        <>
          <div className="first-quest__stages">
            {QUEST_STAGES.map(stage => {
              const stageSteps = QUEST_STEPS.filter(s => s.stage === stage.id);
              const stageDone = stageSteps.every(s => Boolean(quest[s.id]));
              return (
                <div key={stage.id} className="first-quest__stage">
                  <div className={`first-quest__stage-title${stageDone ? ' is-complete' : ''}`}>
                    {stage.title}
                  </div>
                  <ol className="first-quest__steps">
                    {stageSteps.map(step => {
                      const isDone = Boolean(quest[step.id]);
                      const actionLabel =
                        !isDone && step.id === nextStepId && onAction
                          ? ACTION_LABELS[step.id]
                          : null;
                      return (
                        <li key={step.id} className={isDone ? 'is-done' : ''}>
                          {isDone ? (
                            <CheckCircle2 size={14} aria-hidden="true" />
                          ) : (
                            <Circle size={14} aria-hidden="true" />
                          )}
                          <span>
                            <strong>{step.label}</strong>
                            {!isDone && <small>{step.hint}</small>}
                            {actionLabel && (
                              <button
                                type="button"
                                className="first-quest__action"
                                onClick={() => onAction(step.id)}
                              >
                                {actionLabel}
                              </button>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}
          </div>
          <div className={`first-quest__footer${complete ? ' is-complete' : ''}`}>
            {complete ? (
              <div className="first-quest__celebration" role="status" aria-live="polite">
                <div className="first-quest__celebration-badge">✦ Cartridge Shipped</div>
                <p className="first-quest__celebration-copy">
                  {elapsedText
                    ? underPromise
                      ? `Shipped in ${elapsedText} — under the ${TARGET_PROMISE_MINUTES}-minute promise.`
                      : `Shipped in ${elapsedText}. That is the whole loop.`
                    : 'You made a world and shipped it. That is the whole loop.'}
                </p>
                <div className="first-quest__celebration-actions">
                  {onAction && (
                    <button
                      type="button"
                      className="first-quest__action"
                      onClick={() => onAction('exported')}
                    >
                      Export again
                    </button>
                  )}
                  <a
                    className="first-quest__console-link"
                    href="../console/index.html"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Play in Console ↗
                  </a>
                  <button type="button" onClick={onReset}>
                    Start another
                  </button>
                </div>
              </div>
            ) : (
              <span>Steps complete themselves as you work. No checkboxes.</span>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

FirstCartridgeQuest.propTypes = {
  quest: PropTypes.shape({
    openedMap: PropTypes.bool,
    changed: PropTypes.bool,
    tested: PropTypes.bool,
    addedNpc: PropTypes.bool,
    linkedPortal: PropTypes.bool,
    exported: PropTypes.bool,
    startedAt: PropTypes.number,
    completedAt: PropTypes.number,
    dismissed: PropTypes.bool,
  }),
  onDismiss: PropTypes.func,
  onReset: PropTypes.func,
  onAction: PropTypes.func,
};
