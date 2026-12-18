import PropTypes from 'prop-types';
import { Button, Modal } from '@pixospritz/ui';
import { buildEmbedSnippet } from '../manifestUrl.js';

/**
 * Renders the EmbedModal component using @pixospritz/ui Modal and Button primitives.
 * @param {{ item: Record<string, any>, copied: string, onCopy: Function, onClose: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function EmbedModal({ item, copied, onCopy, onClose }) {
  if (!item) return null;

  const title = item.title || item.label || 'PixoSpritz Game';
  const snippet = buildEmbedSnippet({
    title,
    pxz: item.pxzUrl,
    manifest: item.manifest,
  });

  return (
    <Modal
      title={`Embed “${title}”`}
      onClose={onClose}
      modalClassName="hub-modal"
      footer={
        <>
          <Button
            variant="primary"
            size="small"
            className="launcher-button compact"
            onClick={() => onCopy(snippet, 'iframe')}
          >
            {copied === 'iframe' ? 'Copied!' : 'Copy <iframe> snippet'}
          </Button>
          <Button
            variant="secondary"
            size="small"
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
          </Button>
        </>
      }
    >
      <p className="hub-modal-copy">
        Paste this snippet into any blog, itch.io page, or static site for a chromeless 16:9
        playable widget:
      </p>
      <pre className="hub-embed-code">{snippet}</pre>
    </Modal>
  );
}

EmbedModal.propTypes = {
  item: PropTypes.object,
  copied: PropTypes.oneOf(['iframe', 'link', null]),
  onCopy: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
