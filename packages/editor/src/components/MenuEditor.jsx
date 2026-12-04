/**
 * Consolidated modal wrapper around the canonical `menu-editor/MenuEditor.jsx`.
 */
import PropTypes from 'prop-types';
import CanonicalMenuEditor from '../menu-editor/MenuEditor.jsx';

export default function MenuEditor({ menu: initialMenu, onSave, onClose }) {
  const serialized = initialMenu ? JSON.stringify(initialMenu, null, 2) : '{}';

  const handleSave = nextJson => {
    if (typeof onSave !== 'function') return;
    try {
      const parsed = typeof nextJson === 'string' ? JSON.parse(nextJson) : nextJson;
      const firstMenu =
        parsed && parsed.menus && typeof parsed.menus === 'object'
          ? Object.values(parsed.menus)[0] || parsed
          : parsed;
      return onSave(firstMenu);
    } catch {
      return onSave(initialMenu);
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal-content" style={{ width: '90vw', height: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderBottom: '1px solid #334155' }}>
          <strong>Menu Editor</strong>
          {onClose && (
            <button type="button" onClick={onClose}>
              Close
            </button>
          )}
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <CanonicalMenuEditor content={serialized} onSave={handleSave} />
        </div>
      </div>
    </div>
  );
}

MenuEditor.propTypes = {
  menu: PropTypes.object,
  onSave: PropTypes.func,
  onClose: PropTypes.func,
};
