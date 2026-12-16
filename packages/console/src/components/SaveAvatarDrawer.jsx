import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

/**
 * Formats timestamp.
 * @param {number} ts - TS.
 * @returns {string}
 */
function formatTimestamp(ts) {
  if (!ts) return 'Empty';
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(ts);
  }
}

/**
 * Renders the SaveAvatarDrawer component.
 * @param {{ slots: Array<any>, maxSlots: number, activeAvatarName: string, saveNotice: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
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
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState(null);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState(null);

  useEffect(() => {
    const onKeyDown = e => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const slotCount = Math.max(1, Math.min(12, Number(maxSlots) || 3));
  const slotMap = new Map((Array.isArray(slots) ? slots : []).map(s => [Number(s.id), s]));
  const autosaveMeta = slotMap.get(0);

  return (
    <div className="console-controls-popover" role="dialog" aria-label="Saves and BYOC Avatar">
      <div className="drawer-header-row">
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

      {autosaveMeta && (
        <div className="save-slot-row save-slot-autosave" data-testid="autosave-slot-0">
          <div className="save-slot-meta">
            <div className="save-slot-title">
              Autosave (Slot 0){autosaveMeta.zone ? ` · ${autosaveMeta.zone}` : ''}
            </div>
            <div className="save-slot-time">{formatTimestamp(autosaveMeta.timestamp)}</div>
          </div>
          <div className="save-slot-actions">
            {confirmDeleteSlot === 0 ? (
              <>
                <button
                  type="button"
                  className="launcher-button compact"
                  onClick={() => {
                    setConfirmDeleteSlot(null);
                    onDeleteSlot(0);
                  }}
                >
                  Confirm Delete?
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={() => setConfirmDeleteSlot(null)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="launcher-button compact"
                  onClick={() => onLoadSlot(0)}
                >
                  Load
                </button>
                <button
                  type="button"
                  className="launcher-button secondary compact"
                  onClick={() => {
                    setConfirmOverwriteSlot(null);
                    setConfirmDeleteSlot(0);
                  }}
                  title="Delete Autosave"
                >
                  Delete
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div className="save-slot-list">
        {Array.from({ length: slotCount }, (_, idx) => {
          const slotId = idx + 1;
          const meta = slotMap.get(slotId);
          const isConfirmingOverwrite = confirmOverwriteSlot === slotId;
          const isConfirmingDelete = confirmDeleteSlot === slotId;
          return (
            <div key={slotId} className="save-slot-row">
              <div className="save-slot-meta">
                <div className="save-slot-title">
                  Slot {slotId}
                  {meta?.zone ? ` · ${meta.zone}` : ''}
                </div>
                <div className="save-slot-time">
                  {meta ? formatTimestamp(meta.timestamp) : 'Empty slot'}
                </div>
              </div>
              <div className="save-slot-actions">
                {isConfirmingOverwrite ? (
                  <>
                    <button
                      type="button"
                      className="launcher-button compact"
                      onClick={() => {
                        setConfirmOverwriteSlot(null);
                        onSaveSlot(slotId, true, { confirmed: true });
                      }}
                    >
                      Confirm overwrite?
                    </button>
                    <button
                      type="button"
                      className="launcher-button secondary compact"
                      onClick={() => setConfirmOverwriteSlot(null)}
                    >
                      Cancel
                    </button>
                  </>
                ) : isConfirmingDelete ? (
                  <>
                    <button
                      type="button"
                      className="launcher-button compact"
                      onClick={() => {
                        setConfirmDeleteSlot(null);
                        onDeleteSlot(slotId);
                      }}
                    >
                      Confirm Delete?
                    </button>
                    <button
                      type="button"
                      className="launcher-button secondary compact"
                      onClick={() => setConfirmDeleteSlot(null)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="launcher-button compact"
                      onClick={() => {
                        setConfirmDeleteSlot(null);
                        if (meta) {
                          setConfirmOverwriteSlot(slotId);
                        } else {
                          onSaveSlot(slotId, false);
                        }
                      }}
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
                        onClick={() => {
                          setConfirmOverwriteSlot(null);
                          setConfirmDeleteSlot(slotId);
                        }}
                        title={`Delete Slot ${slotId}`}
                      >
                        Delete
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="drawer-avatar-actions">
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
      {saveNotice && <p className="drawer-save-notice">{saveNotice}</p>}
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
