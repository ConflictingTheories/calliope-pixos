import { useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { buildEmbedSnippet } from '../manifest-url.js';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Renders the EmbedModal component.
 * @param {{ item: Record<string, any>, copied: string, onCopy: Function, onClose: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function EmbedModal({ item, copied, onCopy, onClose }) {
  const modalRef = useRef(null);

  useEffect(() => {
    if (!item) return undefined;
    const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;
    const container = modalRef.current;
    container?.querySelector(FOCUSABLE)?.focus?.();

    const onKeyDown = e => {
      if (e.key === 'Escape') {
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && container) {
        const nodes = Array.from(container.querySelectorAll(FOCUSABLE));
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus?.();
    };
  }, [item, onClose]);

  if (!item) return null;

  const title = item.title || item.label || 'PixoSpritz Game';
  const snippet = buildEmbedSnippet({
    title,
    pxz: item.pxzUrl,
    manifest: item.manifest,
  });

  return (
    <div
      className="hub-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Embed ${title}`}
      onClick={onClose}
    >
      <div className="hub-modal" ref={modalRef} onClick={e => e.stopPropagation()}>
        <div className="hub-modal-header">
          <strong>Embed “{title}”</strong>
          <button type="button" className="launcher-button secondary compact" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="hub-modal-copy">
          Paste this snippet into any blog, itch.io page, or static site for a chromeless 16:9
          playable widget:
        </p>
        <pre className="hub-embed-code">{snippet}</pre>
        <div className="hub-modal-actions hub-modal-actions-gap">
          <button
            type="button"
            className="launcher-button compact"
            onClick={() => onCopy(snippet, 'iframe')}
          >
            {copied === 'iframe' ? 'Copied!' : 'Copy <iframe> snippet'}
          </button>
          <button
            type="button"
            className="launcher-button secondary compact"
            onClick={() => {
              const url = new URL(window.location.href);
              if (item.pxzUrl) {
                url.search = `?pxz=${encodeURIComponent(item.pxzUrl)}`;
              } else if (item.manifest) {
                url.search = `?manifest=${encodeURIComponent(item.manifest)}`;
              }
              onCopy(url.toString(), 'link');
            }}
          >
            {copied === 'link' ? 'Copied!' : 'Copy playable link'}
          </button>
        </div>
      </div>
    </div>
  );
}

EmbedModal.propTypes = {
  item: PropTypes.object,
  copied: PropTypes.oneOf(['iframe', 'link', null]),
  onCopy: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
