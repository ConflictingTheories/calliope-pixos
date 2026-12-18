import { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Input } from '@pixospritz/ui';

const STORAGE_PREFIX = 'pixospritz:playtest-slots:';

/**
 * Reads mock slots.
 * @param {string} gameId - Game ID.
 * @returns {Record<string, any>|Array<any>}
 */
function readMockSlots(gameId) {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${gameId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Writes mock slots.
 * @param {string} gameId - Game ID.
 * @param {*} slots - Slots.
 */
function writeMockSlots(gameId, slots) {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${gameId}`, JSON.stringify(slots));
  } catch {
    // ignore quota/private mode errors
  }
}

/**
 * Playtest Save & State Inspector
 * Inspects live StateRegistry flags/payloads and lets creators Save, Load, Fork,
 * and Delete mock save slots directly during playtesting.
 * @param {{ gameId?: string, getRuntimeState?: Function, onApplyRuntimeState?: Function, onOpenSaveSettings?: Function, onClose?: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function PlaytestSaveInspector({
  gameId = 'playtest',
  getRuntimeState = null,
  onApplyRuntimeState = null,
  onOpenSaveSettings = null,
  onLoadPxaCard = null,
  onExportPxaCard = null,
  onMountModOverlay = null,
  onClose = null,
}) {
  const [slots, setSlots] = useState(() => readMockSlots(gameId));
  const [liveState, setLiveState] = useState({ flags: {}, variables: {}, zone: 'main' });
  const [newFlagKey, setNewFlagKey] = useState('');
  const [newFlagVal, setNewFlagVal] = useState('true');
  const [notice, setNotice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const refreshLiveState = useCallback(() => {
    try {
      const snap = typeof getRuntimeState === 'function' ? getRuntimeState() : null;
      if (snap && typeof snap === 'object') {
        setLiveState({
          flags: snap.flags || {},
          variables: snap.variables || {},
          zone: snap.zone || 'main',
          ...snap,
        });
      }
    } catch {
      // ignore cross-origin or unmounted iframe reads
    }
  }, [getRuntimeState]);

  useEffect(() => {
    setSlots(readMockSlots(gameId));
    refreshLiveState();
    const timer = setInterval(refreshLiveState, 1500);
    return () => clearInterval(timer);
  }, [gameId, refreshLiveState]);

  const persistSlots = next => {
    setSlots(next);
    writeMockSlots(gameId, next);
  };

  const handleSaveSlot = () => {
    refreshLiveState();
    const id = `slot_${Date.now()}`;
    const entry = {
      id,
      label: `Slot ${slots.length + 1}`,
      zone: liveState.zone || 'main',
      timestamp: Date.now(),
      payload: JSON.parse(JSON.stringify(liveState)),
    };
    persistSlots([entry, ...slots]);
    setNotice(`Saved snapshot "${entry.label}"`);
  };

  const handleLoadSlot = slot => {
    const nextPayload = JSON.parse(JSON.stringify(slot.payload || {}));
    setLiveState(nextPayload);
    onApplyRuntimeState?.(nextPayload);
    setNotice(`Loaded "${slot.label}"`);
  };

  const handleForkSlot = slot => {
    const fork = {
      ...JSON.parse(JSON.stringify(slot)),
      id: `slot_${Date.now()}`,
      label: `${slot.label} (Fork)`,
      timestamp: Date.now(),
    };
    persistSlots([fork, ...slots]);
    setNotice(`Forked "${slot.label}"`);
  };

  const handleDeleteSlot = id => {
    persistSlots(slots.filter(s => s.id !== id));
    setConfirmDeleteId(null);
    setNotice('Deleted save slot');
  };

  const handleSetFlag = () => {
    const key = newFlagKey.trim();
    if (!key) return;
    let parsedVal = newFlagVal;
    if (newFlagVal === 'true') parsedVal = true;
    else if (newFlagVal === 'false') parsedVal = false;
    else if (!Number.isNaN(Number(newFlagVal)) && newFlagVal.trim() !== '') {
      parsedVal = Number(newFlagVal);
    }
    const next = {
      ...liveState,
      flags: { ...(liveState.flags || {}), [key]: parsedVal },
    };
    setLiveState(next);
    onApplyRuntimeState?.(next);
    setNewFlagKey('');
    setNotice(`Set flag "${key}" = ${String(parsedVal)}`);
  };

  const flagEntries = Object.entries(liveState.flags || {});

  return (
    <aside
      aria-label="Playtest Save & State Inspector"
      style={{
        width: 340,
        maxWidth: '92vw',
        background: 'var(--color-bg-elevated, #151923)',
        borderLeft: '1px solid var(--color-border-default, #2d3748)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 12,
        overflowY: 'auto',
        fontSize: 12,
      }}
    >
      <div className="ps-row-between">
        <strong>Save &amp; State Inspector</strong>
        <div className="ps-row-tight">
          {onOpenSaveSettings && (
            <Button size="small" variant="ghost" onClick={onOpenSaveSettings}>
              Save Settings
            </Button>
          )}
          {onClose && (
            <Button size="small" variant="ghost" onClick={onClose}>
              ×
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            padding: '4px 8px',
            borderRadius: 4,
            background: 'rgba(78,205,196,0.14)',
            color: '#5eead4',
            fontSize: 11,
          }}
        >
          {notice}
        </div>
      )}

      <section className="ps-flex-col-tight">
        <div className="ps-row-between">
          <span style={{ fontWeight: 600 }}>Live StateRegistry Flags ({flagEntries.length})</span>
          <Button size="small" variant="ghost" onClick={refreshLiveState}>
            Refresh
          </Button>
        </div>
        <div className="ps-row-tight">
          <Input
            placeholder="flag_id"
            value={newFlagKey}
            onChange={e => setNewFlagKey(e.target.value)}
            style={{ flex: 1 }}
          />
          <Input
            placeholder="value"
            value={newFlagVal}
            onChange={e => setNewFlagVal(e.target.value)}
            style={{ width: 72 }}
          />
          <Button size="small" variant="secondary" onClick={handleSetFlag}>
            Set
          </Button>
        </div>
        <div
          style={{
            maxHeight: 140,
            overflowY: 'auto',
            border: '1px solid var(--color-border-subtle, #2d3748)',
            borderRadius: 4,
            padding: 6,
          }}
        >
          {flagEntries.length === 0 ? (
            <div style={{ opacity: 0.65, fontSize: 11 }}>No live flags set yet.</div>
          ) : (
            flagEntries.map(([k, v]) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '2px 0',
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                }}
              >
                <code>{k}</code>
                <strong>{String(v)}</strong>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="ps-flex-col-tight">
        <div className="ps-row-between">
          <span style={{ fontWeight: 600 }}>Mock Playtest Save Slots ({slots.length})</span>
          <Button size="small" variant="primary" onClick={handleSaveSlot}>
            + Snapshot
          </Button>
        </div>
        {slots.length === 0 ? (
          <div style={{ opacity: 0.65, fontSize: 11 }}>
            Take a snapshot to test Save, Load, Fork, and Delete flows.
          </div>
        ) : (
          slots.map(slot => (
            <div
              key={slot.id}
              style={{
                border: '1px solid var(--color-border-subtle, #2d3748)',
                borderRadius: 6,
                padding: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>{slot.label}</strong>
                <span style={{ opacity: 0.7, fontSize: 10 }}>
                  {slot.zone || 'main'} · {new Date(slot.timestamp).toLocaleTimeString()}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <Button size="small" variant="secondary" onClick={() => handleLoadSlot(slot)}>
                  Load
                </Button>
                <Button size="small" variant="ghost" onClick={() => handleForkSlot(slot)}>
                  Fork
                </Button>
                {confirmDeleteId === slot.id ? (
                  <>
                    <Button size="small" variant="danger" onClick={() => handleDeleteSlot(slot.id)}>
                      Confirm?
                    </Button>
                    <Button size="small" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button size="small" variant="ghost" onClick={() => setConfirmDeleteId(slot.id)}>
                    Delete
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </section>
      <section className="ps-flex-col-tight">
        <div className="ps-row-between">
          <span style={{ fontWeight: 600 }}>.pxa Memory Card &amp; Mod Overlays</span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {typeof onLoadPxaCard === 'function' && (
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.pxa,.zip';
                input.onchange = async () => {
                  const file = input.files?.[0];
                  if (!file) return;
                  const bytes = new Uint8Array(await file.arrayBuffer());
                  await onLoadPxaCard(bytes, file.name);
                  setNotice(`Mounted .pxa Memory Card: ${file.name}`);
                  refreshLiveState();
                };
                input.click();
              }}
            >
              Load .pxa Card
            </Button>
          )}
          {typeof onExportPxaCard === 'function' && (
            <Button
              size="small"
              variant="secondary"
              onClick={async () => {
                await onExportPxaCard();
                setNotice('Exported .pxa Memory Card');
              }}
            >
              Export .pxa
            </Button>
          )}
          {typeof onMountModOverlay === 'function' && (
            <Button
              size="small"
              variant="ghost"
              onClick={() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = '.pxpack,.zip';
                input.onchange = async () => {
                  const file = input.files?.[0];
                  if (!file) return;
                  const bytes = new Uint8Array(await file.arrayBuffer());
                  const res = await onMountModOverlay(bytes, file.name.replace(/\.pxpack$/i, ''));
                  setNotice(
                    res?.ok === false
                      ? res.reason || 'Mod overlay blocked'
                      : `Mounted mod overlay: ${file.name}`
                  );
                  refreshLiveState();
                };
                input.click();
              }}
            >
              + Mount .pxpack Mod
            </Button>
          )}
        </div>
      </section>
    </aside>
  );
}

PlaytestSaveInspector.propTypes = {
  gameId: PropTypes.string,
  getRuntimeState: PropTypes.func,
  onApplyRuntimeState: PropTypes.func,
  onOpenSaveSettings: PropTypes.func,
  onLoadPxaCard: PropTypes.func,
  onExportPxaCard: PropTypes.func,
  onMountModOverlay: PropTypes.func,
  onClose: PropTypes.func,
};
