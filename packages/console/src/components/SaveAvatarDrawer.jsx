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
 * Renders the SaveAvatarDrawer component (Memory Card & BYOC Avatar Manager).
 * @param {{ slots: Array<any>, maxSlots: number, activeAvatarName: string, saveNotice: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function SaveAvatarDrawer({
  slots,
  maxSlots,
  activeAvatarName,
  cardAvatars = [],
  activeAvatarId = null,
  accountSignedIn = false,
  saveNotice,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onSelectAvatar = null,
  onTriggerAvatarPicker,
  onExportPxa,
  onPushCloudCard = null,
  onPullCloudCard = null,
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
    <div className="console-controls-popover" role="dialog" aria-label="Memory Card and BYOC Avatars">
      <div className="drawer-header-row">
        <strong>Memory Card (.pxa) &amp; Avatars</strong>
        <button
          type="button"
          className="launcher-button secondary compact"
          onClick={onClose}
          aria-label="Close saves drawer"
        >
          Close
        </button>
      </div>

      {Array.isArray(cardAvatars) && cardAvatars.length > 0 && (
        <div className="save-slot-list" aria-label="Memory Card Avatar Slots">
          {cardAvatars.map(av => {
            const isActive = av.id === activeAvatarId;
            return (
              <div key={av.id} className="save-slot-row">
                <div className="save-slot-meta">
                  <div className="save-slot-title">
                    {av.name || av.id}
                    {isActive ? ' · Active' : ''}
                  </div>
                  <div className="save-slot-time">
                    {av.persona ? `${av.persona} · ` : ''}Lv. {av.progression?.level || 1}
                  </div>
                </div>
                <div className="save-slot-actions">
                  {!isActive && onSelectAvatar && (
                    <button
                      type="button"
                      className="launcher-button secondary compact"
                      onClick={() => onSelectAvatar(av.id)}
                    >
                      Use
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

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
          Load .pxa Card
        </button>
        <button type="button" className="launcher-button compact" onClick={onExportPxa}>
          {activeAvatarName ? 'Export .pxa Card' : 'Export Saves (.pxa)'}
        </button>
        {accountSignedIn && onPushCloudCard && (
          <button
            type="button"
            className="launcher-button secondary compact"
            onClick={onPushCloudCard}
          >
            Sync to Cloud
          </button>
        )}
        {accountSignedIn && onPullCloudCard && (
          <button
            type="button"
            className="launcher-button secondary compact"
            onClick={onPullCloudCard}
          >
            Pull Cloud Card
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
  cardAvatars: PropTypes.arrayOf(PropTypes.object),
  activeAvatarId: PropTypes.string,
  accountSignedIn: PropTypes.bool,
  saveNotice: PropTypes.string,
  onSaveSlot: PropTypes.func.isRequired,
  onLoadSlot: PropTypes.func.isRequired,
  onDeleteSlot: PropTypes.func.isRequired,
  onSelectAvatar: PropTypes.func,
  onTriggerAvatarPicker: PropTypes.func.isRequired,
  onExportPxa: PropTypes.func.isRequired,
  onPushCloudCard: PropTypes.func,
  onPullCloudCard: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
