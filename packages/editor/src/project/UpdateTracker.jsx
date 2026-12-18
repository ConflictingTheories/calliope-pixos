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

/**
 * Update Tracker: changelog for project changes.
 * Logs who changed what, when. Stored in project metadata.
 */

const CHANGE_TYPES = [
  { id: 'map', label: 'Map', icon: '🗺' },
  { id: 'mode', label: 'Mode', icon: '⚙' },
  { id: 'sprite', label: 'Sprite', icon: '👾' },
  { id: 'script', label: 'Script', icon: '📜' },
  { id: 'settings', label: 'Settings', icon: '🔧' },
  { id: 'asset', label: 'Asset', icon: '📦' },
  { id: 'other', label: 'Other', icon: '📝' },
];

/**
 * Renders the UpdateTracker component.
 * @param {{ entries?: Array<any>, onAdd: Function, onClose: Function, embedded?: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
export default function UpdateTracker({ entries = [], onAdd, onClose, embedded = false }) {
  const [filter, setFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [newType, setNewType] = useState('map');
  const [newSummary, setNewSummary] = useState('');
  const [newDetails, setNewDetails] = useState('');

  const filtered = filter === 'all' ? entries : entries.filter(e => e.type === filter);

  const sorted = [...filtered].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  const handleAdd = () => {
    if (!newSummary.trim()) return;
    onAdd({
      type: newType,
      summary: newSummary.trim(),
      details: newDetails.trim(),
      timestamp: new Date().toISOString(),
    });
    setNewSummary('');
    setNewDetails('');
    setShowAdd(false);
  };

  const formatDate = iso => {
    const d = new Date(iso);
    return (
      d.toLocaleDateString() +
      ' ' +
      d.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  };

  const getTypeInfo = id => CHANGE_TYPES.find(t => t.id === id) || CHANGE_TYPES[6];

  const toolbarAndForm = (
    <>
      <div className="ps-toolbar">
        <div className="ps-filter-group">
          <Button
            size="small"
            variant={filter === 'all' ? 'primary' : 'secondary'}
            onClick={() => setFilter('all')}
          >
            All
          </Button>
          {CHANGE_TYPES.map(t => (
            <Button
              key={t.id}
              size="small"
              variant={filter === t.id ? 'primary' : 'secondary'}
              onClick={() => setFilter(t.id)}
            >
              {t.icon} {t.label}
            </Button>
          ))}
        </div>
        <Button size="small" variant="primary" onClick={() => setShowAdd(!showAdd)}>
          + Log Change
        </Button>
      </div>

      {showAdd && (
        <div className="ps-add-form">
          <Field label="Type">
            <select className="ps-input" value={newType} onChange={e => setNewType(e.target.value)}>
              {CHANGE_TYPES.map(t => (
                <option key={t.id} value={t.id}>
                  {t.icon} {t.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Summary" required>
            <Input
              type="text"
              value={newSummary}
              placeholder="What changed?"
              onChange={e => setNewSummary(e.target.value)}
            />
          </Field>
          <Field label="Details">
            <textarea
              className="ps-input"
              value={newDetails}
              rows={3}
              placeholder="Optional details..."
              onChange={e => setNewDetails(e.target.value)}
            />
          </Field>
          <div className="ps-form-actions">
            <Button variant="secondary" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleAdd} disabled={!newSummary.trim()}>
              Add Entry
            </Button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <Modal
      title="Update History"
      onClose={onClose}
      embedded={embedded}
      wide
      beforeBody={toolbarAndForm}
      bodyClassName="ps-timeline"
      footer={
        !embedded ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : null
      }
    >
      {sorted.length === 0 ? (
        <EmptyState message="No changes logged yet." />
      ) : (
        sorted.map((entry, i) => {
          const typeInfo = getTypeInfo(entry.type);
          return (
            <div key={i} className="ps-timeline-entry">
              <div className="ps-timeline-icon">{typeInfo.icon}</div>
              <div className="ps-timeline-content">
                <div className="ps-timeline-header">
                  <span className="ps-timeline-type">{typeInfo.label}</span>
                  <span className="ps-timeline-date">{formatDate(entry.timestamp)}</span>
                </div>
                <div className="ps-timeline-summary">{entry.summary}</div>
                {entry.details && <div className="ps-timeline-details">{entry.details}</div>}
              </div>
            </div>
          );
        })
      )}
    </Modal>
  );
}

UpdateTracker.propTypes = {
  entries: PropTypes.array,
  onAdd: PropTypes.func,
  onClose: PropTypes.func,
  embedded: PropTypes.bool,
};
