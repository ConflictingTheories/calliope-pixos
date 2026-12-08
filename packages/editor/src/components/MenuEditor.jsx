/**
 * Consolidated modal wrapper around the canonical `menu-editor/MenuEditor.jsx`.
 * Supports both canonical `{ menus: { [id]: ... } }` documents and zone
 * `map.menu` dictionaries (`{ start: { text, prompt, x, y, w, h, children, trigger }, ... }`).
 */
import PropTypes from 'prop-types';
import CanonicalMenuEditor from '../menu-editor/MenuEditor.jsx';

export default function MenuEditor({
  menu: initialMenu,
  onSave,
  onClose,
  theme = null,
  onSaveTheme = null,
  onOpenHudStudio = null,
}) {
  const serialized = initialMenu ? JSON.stringify(initialMenu, null, 2) : '{}';

  const handleSave = nextDoc => {
    if (typeof onSave !== 'function') return;
    try {
      const parsed = typeof nextDoc === 'string' ? JSON.parse(nextDoc) : nextDoc;
      if (parsed && parsed._zoneMenu) {
        return onSave(parsed._zoneMenu);
      }
      if (parsed && parsed.menus && typeof parsed.menus === 'object') {
        const values = Object.values(parsed.menus);
        if (values.length === 1 && initialMenu && !initialMenu.menus && !initialMenu.items) {
          // Convert single edited menu back to zone map.menu dictionary
          const single = values[0];
          const zoneMenu = {};
          for (const item of single.items || []) {
            const meta = item._zoneMeta || {};
            zoneMenu[item.id] = {
              ...meta,
              text: item.label || meta.text || item.id,
              ...(item.action ? { trigger: item.action } : {}),
            };
          }
          return onSave(zoneMenu);
        }
        return onSave(values.length === 1 && initialMenu?.items ? values[0] : parsed);
      }
      return onSave(parsed);
    } catch {
      return onSave(initialMenu);
    }
  };

  return (
    <div className="ps-modal-overlay" role="dialog" aria-modal="true">
      <div className="ps-modal ps-modal-wide" style={{ width: '90vw', height: '82vh' }}>
        <div className="ps-modal-header">
          <h2>Menu Editor</h2>
          {onClose && (
            <button type="button" className="ps-btn-icon" onClick={onClose} aria-label="Close">
              ×
            </button>
          )}
        </div>
        <div className="ps-modal-body" style={{ flex: 1, minHeight: 0, padding: 0 }}>
          <CanonicalMenuEditor
            content={serialized}
            onSave={handleSave}
            theme={theme}
            onSaveTheme={onSaveTheme}
            onOpenHudStudio={onOpenHudStudio}
          />
        </div>
      </div>
    </div>
  );
}

MenuEditor.propTypes = {
  menu: PropTypes.object,
  onSave: PropTypes.func,
  onClose: PropTypes.func,
  theme: PropTypes.object,
  onSaveTheme: PropTypes.func,
  onOpenHudStudio: PropTypes.func,
};
