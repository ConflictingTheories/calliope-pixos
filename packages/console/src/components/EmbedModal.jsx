import { useEffect } from 'react';
import PropTypes from 'prop-types';
import { buildEmbedSnippet } from '../manifest-url.js';

export default function EmbedModal({ item, copied, onCopy, onClose }) {
  useEffect(() => {
    if (!item) return undefined;
    const onKeyDown = e => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
      <div className="hub-modal" onClick={e => e.stopPropagation()}>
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
              url.search = item.pxzUrl
                ? `?pxz=${encodeURIComponent(item.pxzUrl)}`
                : `?manifest=${encodeURIComponent(item.manifest)}`;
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
