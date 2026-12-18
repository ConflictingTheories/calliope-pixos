/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button, EmptyState, Field, Input, Modal } from '@pixospritz/ui';
import { useConfirm } from '../../shared/hooks/useConfirm.jsx';

/**
 * PortalEditor: visually link doorways between maps.
 *
 * - List all portals in current map
 * - Create new portals (click position, set target)
 * - Link to portals in other maps (dropdown)
 * - Validate links (warn if target missing)
 * @param {{ portals?: Array<any>, availableMaps?: Array<any>, portalsByMap?: Record<string, any>, currentMapId?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */

export default function PortalEditor({
  portals = [],
  availableMaps = [],
  portalsByMap = {},
  currentMapId = null,
  onAdd,
  onUpdate,
  onDelete,
  onClose,
  embedded = false,
}) {
  const { confirm, ConfirmDialog } = useConfirm();
  const [selectedId, setSelectedId] = useState(null);
  const selected = portals.find(p => p.id === selectedId);

  const [newId, setNewId] = useState('');
  const [newX, setNewX] = useState(0);
  const [newY, setNewY] = useState(0);
  const [newZ, setNewZ] = useState(0);
  const [newTargetMap, setNewTargetMap] = useState('');
  const [newTargetPortal, setNewTargetPortal] = useState('');
  const [newExternalUrl, setNewExternalUrl] = useState('');

  const handleAdd = () => {
    if (!newId.trim()) return;
    const cleanUri = newExternalUrl.trim();
    onAdd({
      id: newId.trim(),
      x: parseInt(newX, 10) || 0,
      y: parseInt(newY, 10) || 0,
      z: parseInt(newZ, 10) || 0,
      targetMap: cleanUri ? null : newTargetMap || null,
      targetPortal: cleanUri ? null : newTargetPortal || null,
      ...(cleanUri ? { targetUri: cleanUri } : {}),
    });
    setNewId('');
    setNewExternalUrl('');
    setSelectedId(newId.trim());
  };

  const validateLink = portal => {
    const federatedUri = (portal.targetUri || portal.url || '').trim();
    if (federatedUri.toLowerCase().startsWith('pxz://')) {
      return { ok: true, msg: `Federated: ${federatedUri}` };
    }
    if (!portal.targetMap) return { ok: false, msg: 'No target map or pxz:// link' };
    if (!portal.targetPortal) return { ok: true, msg: `→ ${portal.targetMap} (default spawn)` };
    const targets = portalsByMap[portal.targetMap] || [];
    const found = targets.find(p => p.id === portal.targetPortal);
    if (!found)
      return {
        ok: false,
        msg: `Target portal "${portal.targetPortal}" not found in "${portal.targetMap}"`,
      };
    const coords = `(${found.x ?? 0}, ${found.y ?? 0}, ${found.z ?? 0})`;
    const isTwoWay = Boolean(
      found.targetPortal === portal.id && (!currentMapId || found.targetMap === currentMapId)
    );
    return {
      ok: true,
      msg: `${isTwoWay ? '⇄' : '→'} ${portal.targetMap}:${portal.targetPortal} @ ${coords}`,
    };
  };

  const targetPortals = newTargetMap ? portalsByMap[newTargetMap] || [] : [];
  const editTargetPortals = selected?.targetMap ? portalsByMap[selected.targetMap] || [] : [];

  return (
    <>
      <ConfirmDialog />
      <Modal
        title="Portals"
        onClose={onClose}
        embedded={embedded}
        wide
        footer={
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        }
      >
        <div className="ps-portal-list">
          {portals.length === 0 && <EmptyState message="No portals. Add one to link maps." />}
          {portals.map(portal => {
            const v = validateLink(portal);
            return (
              <div
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
                key={portal.id}
                className={`ps-portal-item ${selectedId === portal.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(portal.id)}
              >
                <span className="ps-portal-name">{portal.id}</span>
                <span className="ps-portal-pos">
                  ({portal.x}, {portal.y}, {portal.z || 0})
                </span>
                <span className={`ps-portal-link ${v.ok ? 'ok' : 'broken'}`}>{v.msg}</span>
              </div>
            );
          })}
        </div>

        <div className="ps-portal-add">
          <h3>Add Portal</h3>
          <Field label="ID" required>
            <Input
              type="text"
              value={newId}
              placeholder="north-door"
              onChange={e => setNewId(e.target.value)}
            />
          </Field>
          <div className="ps-pos-inputs">
            <label>
              X <input type="number" value={newX} onChange={e => setNewX(e.target.value)} />
            </label>
            <label>
              Y <input type="number" value={newY} onChange={e => setNewY(e.target.value)} />
            </label>
            <label>
              Z <input type="number" value={newZ} onChange={e => setNewZ(e.target.value)} />
            </label>
          </div>
          <Field label="Target Map">
            <select
              className="ps-input"
              value={newTargetMap}
              onChange={e => {
                setNewTargetMap(e.target.value);
                setNewTargetPortal('');
              }}
            >
              <option value="">— Select —</option>
              {availableMaps.map(m => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          {newTargetMap && (
            <Field label="Target Portal">
              <select
                className="ps-input"
                value={newTargetPortal}
                onChange={e => setNewTargetPortal(e.target.value)}
              >
                <option value="">— Default spawn —</option>
                {targetPortals.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.id} ({p.x}, {p.y})
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Or Federated Portal (pxz://)">
            <Input
              type="text"
              value={newExternalUrl}
              placeholder="pxz://crossroads/hub"
              onChange={e => setNewExternalUrl(e.target.value)}
            />
          </Field>
          <Button variant="primary" onClick={handleAdd} disabled={!newId.trim()}>
            Add Portal
          </Button>
        </div>

        {selected && (
          <div className="ps-portal-edit">
            <h3>Edit: {selected.id}</h3>
            <Field label="Target Map">
              <select
                className="ps-input"
                value={selected.targetMap || ''}
                onChange={e =>
                  onUpdate(selected.id, {
                    targetMap: e.target.value || null,
                    targetPortal: null,
                  })
                }
              >
                <option value="">— Select —</option>
                {availableMaps.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            {selected.targetMap && (
              <Field label="Target Portal">
                <select
                  className="ps-input"
                  value={selected.targetPortal || ''}
                  onChange={e => onUpdate(selected.id, { targetPortal: e.target.value || null })}
                >
                  <option value="">— Default spawn —</option>
                  {editTargetPortals.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.id} ({p.x}, {p.y})
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Federated Portal (pxz://)">
              <Input
                type="text"
                value={selected.targetUri || selected.url || ''}
                placeholder="pxz://crossroads/hub"
                onChange={e => {
                  const nextUri = e.target.value.trim();
                  onUpdate(selected.id, {
                    targetUri: nextUri || undefined,
                    ...(nextUri ? { targetMap: null, targetPortal: null } : {}),
                  });
                }}
              />
            </Field>
            <Button
              variant="danger"
              onClick={async () => {
                if (await confirm(`Delete portal "${selected.id}"? This cannot be undone.`)) {
                  onDelete(selected.id);
                  setSelectedId(null);
                }
              }}
            >
              Delete
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}

PortalEditor.propTypes = {
  portals: PropTypes.array,
  availableMaps: PropTypes.array,
  portalsByMap: PropTypes.object,
  currentMapId: PropTypes.string,
  onAdd: PropTypes.func,
  onUpdate: PropTypes.func,
  onDelete: PropTypes.func,
  onClose: PropTypes.func,
  embedded: PropTypes.bool,
};
