import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import PanelOrnaments from './PanelOrnaments.jsx';

/**
 * Renders portrait dialogue boxes, branching choice dialogs, text-input prompts
 * (passwords, riddles, greetings), multiplayer chat drawer, and battle/mission summary cards.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export default function HudDialogueLayer({
  resolvedLayout,
  cornerOrnament,
  renderDialogue,
  activeMessage,
  portraitSrc,
  dismissMessage,
  activeChoice,
  choiceIndex,
  setChoiceIndex,
  selectChoice,
  activePrompt = null,
  submitPrompt = null,
  cancelPrompt = null,
  chatOpen = false,
  chatMessages = [],
  chatPlaceholder = 'Type a message, greeting, or command...',
  sendChat = null,
  closeChat = null,
  battleResults,
  dismissBattleResults,
  renderCursor,
}) {
  const [promptValue, setPromptValue] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const promptInputRef = useRef(null);
  const chatInputRef = useRef(null);
  const chatLogRef = useRef(null);

  useEffect(() => {
    if (activePrompt) {
      setPromptValue(String(activePrompt.defaultValue ?? ''));
      setTimeout(() => promptInputRef.current?.focus?.(), 0);
    }
  }, [activePrompt]);

  useEffect(() => {
    if (chatOpen) {
      setTimeout(() => chatInputRef.current?.focus?.(), 0);
    }
  }, [chatOpen]);

  useEffect(() => {
    if (chatLogRef.current) {
      chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen]);

  return (
    <>
      {resolvedLayout.dialogue.enabled !== false && renderDialogue && activeMessage && (
        <div
          className="pixos-hud-dialogue pixos-themed-panel"
          role="dialog"
          aria-modal="true"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
          onClick={dismissMessage}
        >
          <PanelOrnaments ornament={cornerOrnament} />
          <div className="pixos-hud-dialogue-inner">
            {resolvedLayout.dialogue.showPortrait !== false && portraitSrc && (
              <div className="pixos-hud-dialogue-portrait-frame">
                <img
                  src={portraitSrc}
                  alt={activeMessage.speaker || 'Portrait'}
                  className="pixos-hud-dialogue-portrait"
                />
              </div>
            )}
            <div className="pixos-hud-dialogue-copy">
              {activeMessage.speaker && (
                <div className="pixos-hud-dialogue-speaker">{activeMessage.speaker}</div>
              )}
              <div className="pixos-hud-dialogue-text">{activeMessage.text}</div>
              {resolvedLayout.dialogue.showContinueHint !== false && (
                <div className="pixos-hud-dialogue-footer">
                  {resolvedLayout.dialogue.continueText ||
                    'Press Enter / Space or click to continue'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {resolvedLayout.dialogue.enabled !== false && renderDialogue && activeChoice && (
        <div
          className="pixos-hud-dialogue pixos-themed-panel"
          role="dialog"
          aria-modal="true"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <PanelOrnaments ornament={cornerOrnament} />
          <div className="pixos-hud-dialogue-speaker">Choose an Action</div>
          <div className="pixos-hud-dialogue-text">{activeChoice.prompt}</div>
          <div className="pixos-hud-dialogue-choices">
            {(activeChoice.options || []).map((opt, idx) => (
              <button
                key={`${opt}-${idx}`}
                type="button"
                className={`pixos-hud-dialogue-choice ${idx === choiceIndex ? 'selected' : ''}`}
                onMouseEnter={() => setChoiceIndex(idx)}
                onClick={() => selectChoice(idx)}
              >
                {idx === choiceIndex && (
                  <span className="pixos-hud-action-cursor">{renderCursor()} </span>
                )}
                {opt}
              </button>
            ))}
          </div>
        </div>
      )}

      {resolvedLayout.dialogue.enabled !== false && renderDialogue && activePrompt && (
        <div
          className="pixos-hud-dialogue pixos-hud-text-prompt pixos-themed-panel"
          role="dialog"
          aria-modal="true"
          aria-label={activePrompt.prompt || 'Input Prompt'}
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <PanelOrnaments ornament={cornerOrnament} />
          {activePrompt.speaker && (
            <div className="pixos-hud-dialogue-speaker">{activePrompt.speaker}</div>
          )}
          <div className="pixos-hud-dialogue-text">{activePrompt.prompt}</div>
          <form
            className="pixos-hud-prompt-form"
            onSubmit={e => {
              e.preventDefault();
              submitPrompt?.(promptValue);
            }}
          >
            <input
              ref={promptInputRef}
              type={activePrompt.password ? 'password' : 'text'}
              className="pixos-hud-prompt-input"
              value={promptValue}
              maxLength={activePrompt.maxLength || 160}
              placeholder={activePrompt.placeholder || 'Type your answer...'}
              onChange={e => setPromptValue(e.target.value)}
              onKeyDown={e => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelPrompt?.();
                }
              }}
            />
            <div className="pixos-hud-prompt-actions">
              <button
                type="button"
                className="pixos-hud-prompt-btn is-cancel"
                onClick={() => cancelPrompt?.()}
              >
                {activePrompt.cancelLabel || 'Cancel'}
              </button>
              <button type="submit" className="pixos-hud-prompt-btn is-submit">
                {activePrompt.submitLabel || 'Submit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {chatOpen && (
        <div
          className="pixos-hud-chat-drawer pixos-themed-panel"
          role="region"
          aria-label="Zone Chat"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <div className="pixos-hud-chat-header">
            <span>ZONE CHAT</span>
            <button
              type="button"
              className="pixos-hud-chat-close"
              aria-label="Close chat"
              onClick={() => closeChat?.()}
            >
              ×
            </button>
          </div>
          <div className="pixos-hud-chat-log" ref={chatLogRef}>
            {chatMessages.length === 0 ? (
              <div className="pixos-hud-chat-empty">No messages yet. Say hello!</div>
            ) : (
              chatMessages.slice(-30).map((m, idx) => (
                <div key={m.id || idx} className="pixos-hud-chat-line">
                  <span className="pixos-hud-chat-sender">{m.sender}:</span>{' '}
                  <span className="pixos-hud-chat-text">{m.text}</span>
                </div>
              ))
            )}
          </div>
          <form
            className="pixos-hud-chat-form"
            onSubmit={e => {
              e.preventDefault();
              const clean = chatDraft.trim();
              if (clean) {
                sendChat?.(clean);
                setChatDraft('');
              }
            }}
          >
            <input
              ref={chatInputRef}
              type="text"
              className="pixos-hud-chat-input"
              maxLength={300}
              value={chatDraft}
              placeholder={chatPlaceholder}
              onChange={e => setChatDraft(e.target.value)}
              onKeyDown={e => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  closeChat?.();
                }
              }}
            />
            <button type="submit" className="pixos-hud-prompt-btn is-submit">
              Send
            </button>
          </form>
        </div>
      )}

      {resolvedLayout.resultsCard.enabled !== false && battleResults && (
        <div
          className="pixos-hud-battle-results"
          role="dialog"
          aria-label="Summary"
          onMouseDown={e => e.stopPropagation()}
          onPointerDown={e => e.stopPropagation()}
        >
          <div
            className={`pixos-hud-battle-card pixos-themed-panel ${
              battleResults.victory === false ? 'is-defeat' : 'is-victory'
            }`}
          >
            <PanelOrnaments ornament={cornerOrnament} />
            <div className="pixos-hud-battle-badge">
              {battleResults.badge || (battleResults.victory === false ? 'FAILED' : 'COMPLETE')}
            </div>
            <h3 className="pixos-hud-battle-title">
              {battleResults.title || (battleResults.victory === false ? 'Failed' : 'Complete')}
            </h3>
            {battleResults.summary && (
              <p className="pixos-hud-battle-summary">{battleResults.summary}</p>
            )}
            {Array.isArray(battleResults.rewards) && battleResults.rewards.length > 0 && (
              <ul className="pixos-hud-battle-rewards">
                {battleResults.rewards.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
            <button type="button" className="pixos-hud-battle-btn" onClick={dismissBattleResults}>
              Continue
            </button>
          </div>
        </div>
      )}
    </>
  );
}

HudDialogueLayer.propTypes = {
  resolvedLayout: PropTypes.object.isRequired,
  cornerOrnament: PropTypes.string,
  renderDialogue: PropTypes.bool,
  activeMessage: PropTypes.object,
  portraitSrc: PropTypes.string,
  dismissMessage: PropTypes.func.isRequired,
  activeChoice: PropTypes.object,
  choiceIndex: PropTypes.number.isRequired,
  setChoiceIndex: PropTypes.func.isRequired,
  selectChoice: PropTypes.func.isRequired,
  activePrompt: PropTypes.object,
  submitPrompt: PropTypes.func,
  cancelPrompt: PropTypes.func,
  chatOpen: PropTypes.bool,
  chatMessages: PropTypes.array,
  chatPlaceholder: PropTypes.string,
  sendChat: PropTypes.func,
  closeChat: PropTypes.func,
  battleResults: PropTypes.object,
  dismissBattleResults: PropTypes.func.isRequired,
  renderCursor: PropTypes.func.isRequired,
};
