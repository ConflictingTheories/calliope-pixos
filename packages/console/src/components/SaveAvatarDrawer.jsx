import { useEffect } from 'react';
import PropTypes from 'prop-types';

function formatTimestamp(ts) {
  if (!ts) return 'Empty';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(ts);
  }
}

export default function SaveAvatarDrawer({
  slots,
  maxSlots,
  activeAvatarName,
  saveNotice,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onTriggerAvatarPicker,
  onExportPxa,
  onClose,
}) {
  useEffect(() => {
    const onKeyDown = e => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const slotCount = Math.max(1, Math.min(12, Number(maxSlots) || 3));
  const slotMap = new Map((Array.isArray(slots) ? slots : []).map(s => [Number(s.id), s]));

  return (
    <div className="console-controls-popover" role="dialog" aria-label="Saves and BYOC Avatar">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>Saves &amp; Universal Avatar (.pxa)</strong>
        <button
          type="button"
          className="launcher-button secondary compact"
          onClick={onClose}
          aria-label="Close saves drawer"
        >
          Close
        </button>
      </div>

      <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
        {Array.from({ length: slotCount }, (_, idx) => {
          const slotId = idx + 1;
          const meta = slotMap.get(slotId);
          return (
            <div
              key={slotId}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 8px',
                borderRadius: 6,
                background: 'rgba(255,255,255,0.04)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>
                  Slot {slotId}
                  {meta?.zone ? ` · ${meta.zone}` : ''}
                </div>
                <div style={{ fontSize: 10, color: '#9a9ab0' }}>
                  {meta ? formatTimestamp(meta.timestamp) : 'Empty slot'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button
                  type="button"
                  className="launcher-button compact"
                  onClick={() => onSaveSlot(slotId, Boolean(meta))}
                >
                  {meta ? 'Overwrite' : 'Save'}
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  disabled={!meta}
                  onClick={() => onLoadSlot(slotId)}
                >
                  Load
                </button>
                {meta && (
                  <button
                    type="button"
                    className="launcher-button secondary compact"
                    onClick={() => onDeleteSlot(slotId)}
                    title={`Delete Slot ${slotId}`}
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        <button
          type="button"
          className="launcher-button secondary compact"
          onClick={onTriggerAvatarPicker}
        >
          Load .pxa Avatar
        </button>
        {activeAvatarName && (
          <button type="button" className="launcher-button compact" onClick={onExportPxa}>
            Export Updated .pxa
          </button>
        )}
      </div>
      {saveNotice && <p style={{ margin: '8px 0 0', fontSize: 12 }}>{saveNotice}</p>}
    </div>
  );
}

SaveAvatarDrawer.propTypes = {
  slots: PropTypes.arrayOf(PropTypes.object),
  maxSlots: PropTypes.number,
  activeAvatarName: PropTypes.string,
  saveNotice: PropTypes.string,
  onSaveSlot: PropTypes.func.isRequired,
  onLoadSlot: PropTypes.func.isRequired,
  onDeleteSlot: PropTypes.func.isRequired,
  onTriggerAvatarPicker: PropTypes.func.isRequired,
  onExportPxa: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
