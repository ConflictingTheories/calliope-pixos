import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { ROOM_MODE_OPTIONS, buildNewRoomPlan } from './worldIntents.js';
import './NewNpcIntentDialog.css';

/**
 * @param {{ open: boolean, onClose: Function, onSubmit: Function, existingMaps?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function NewRoomIntentDialog({
  open,
  onClose,
  onSubmit,
  existingMaps = [],
  availableTilesets = [],
  initialContext = null,
}) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [width, setWidth] = useState(12);
  const [height, setHeight] = useState(12);
  const [tileset, setTileset] = useState('village');
  const [mode, setMode] = useState('explore');
  const [connectFromMap, setConnectFromMap] = useState(false);
  const [sourceMapId, setSourceMapId] = useState('');
  const [sourceX, setSourceX] = useState(2);
  const [sourceY, setSourceY] = useState(2);
  const [sourceZ, setSourceZ] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setSlug('');
    setSlugTouched(false);
    setWidth(12);
    setHeight(12);
    setTileset(availableTilesets[0] || 'village');
    setMode('explore');
    const requestedSource = String(initialContext?.sourceMapId || '').trim();
    const resolvedSource =
      requestedSource && existingMaps.includes(requestedSource)
        ? requestedSource
        : existingMaps[0] || '';
    setSourceMapId(resolvedSource);
    setConnectFromMap(Boolean(resolvedSource));
    setSourceX(Number.isFinite(Number(initialContext?.x)) ? Number(initialContext.x) : 2);
    setSourceY(Number.isFinite(Number(initialContext?.y)) ? Number(initialContext.y) : 2);
    setSourceZ(Number.isFinite(Number(initialContext?.z)) ? Number(initialContext.z) : 0);
    setShowErrors(false);
    setSubmitting(false);
    setSubmitError(null);
  }, [open, initialContext, existingMaps, availableTilesets]);

  const plan = useMemo(
    () =>
      buildNewRoomPlan({
        name,
        slug: slugTouched ? slug : '',
        existingMaps,
        width,
        height,
        tileset,
        mode,
        connectFromMap,
        sourceMapId,
        sourceX,
        sourceY,
        sourceZ,
      }),
    [
      name,
      slug,
      slugTouched,
      existingMaps,
      width,
      height,
      tileset,
      mode,
      connectFromMap,
      sourceMapId,
      sourceX,
      sourceY,
      sourceZ,
    ]
  );

  if (!open) return null;

  const handleSubmit = async event => {
    event?.preventDefault?.();
    if (!plan.valid) {
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit?.(plan);
    } catch (err) {
      setSubmitError(err?.message || 'Failed to create room.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="New Room / Map"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
      footer={
        <div className="px-new-npc-actions">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Room'}
          </Button>
        </div>
      }
    >
      <form className="px-new-npc-dialog" onSubmit={handleSubmit}>
        <div className="px-new-npc-row">
          <Field label="Room Name" htmlFor="px-room-name" className="px-new-npc-field-flush">
            <Input
              id="px-room-name"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Tavern Cellar"
              autoFocus
            />
          </Field>
          <Field label="Map ID" htmlFor="px-room-slug" className="px-new-npc-field-flush">
            <Input
              id="px-room-slug"
              value={slugTouched ? slug : plan.slug}
              onChange={e => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder="tavern-cellar"
            />
          </Field>
        </div>

        <div className="px-new-npc-row">
          <Field label="Width (tiles)" htmlFor="px-room-width" className="px-new-npc-field-flush">
            <Input
              id="px-room-width"
              type="number"
              min={4}
              max={64}
              value={width}
              onChange={e => setWidth(Number(e.target.value))}
            />
          </Field>
          <Field label="Height (tiles)" htmlFor="px-room-height" className="px-new-npc-field-flush">
            <Input
              id="px-room-height"
              type="number"
              min={4}
              max={64}
              value={height}
              onChange={e => setHeight(Number(e.target.value))}
            />
          </Field>
        </div>

        <div className="px-new-npc-row">
          <Field label="Tileset" htmlFor="px-room-tileset" className="px-new-npc-field-flush">
            {availableTilesets.length > 0 ? (
              <select
                id="px-room-tileset"
                className="px-new-npc-select"
                value={tileset}
                onChange={e => setTileset(e.target.value)}
              >
                {availableTilesets.map(ts => (
                  <option key={ts} value={ts}>
                    {ts}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                id="px-room-tileset"
                value={tileset}
                onChange={e => setTileset(e.target.value)}
                placeholder="village"
              />
            )}
          </Field>
          <Field label="Play Mode" htmlFor="px-room-mode" className="px-new-npc-field-flush">
            <select
              id="px-room-mode"
              className="px-new-npc-select"
              value={mode}
              onChange={e => setMode(e.target.value)}
            >
              {ROOM_MODE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <label className="px-new-npc-checkbox">
          <input
            type="checkbox"
            checked={connectFromMap}
            disabled={existingMaps.length === 0}
            onChange={e => setConnectFromMap(e.target.checked)}
          />
          <span>Connect two-way portal from existing map</span>
        </label>

        {connectFromMap && existingMaps.length > 0 && (
          <>
            <Field
              label="Source Map"
              htmlFor="px-room-source-map"
              className="px-new-npc-field-flush"
            >
              <select
                id="px-room-source-map"
                className="px-new-npc-select"
                value={sourceMapId}
                onChange={e => setSourceMapId(e.target.value)}
              >
                {existingMaps.map(mapId => (
                  <option key={mapId} value={mapId}>
                    {mapId}
                  </option>
                ))}
              </select>
            </Field>
            <div className="px-new-npc-row px-new-npc-row--coords">
              <Field label="Portal X" htmlFor="px-room-src-x" className="px-new-npc-field-flush">
                <Input
                  id="px-room-src-x"
                  type="number"
                  min={0}
                  value={sourceX}
                  onChange={e => setSourceX(Number(e.target.value))}
                />
              </Field>
              <Field label="Portal Y" htmlFor="px-room-src-y" className="px-new-npc-field-flush">
                <Input
                  id="px-room-src-y"
                  type="number"
                  min={0}
                  value={sourceY}
                  onChange={e => setSourceY(Number(e.target.value))}
                />
              </Field>
              <Field label="Elevation Z" htmlFor="px-room-src-z" className="px-new-npc-field-flush">
                <Input
                  id="px-room-src-z"
                  type="number"
                  value={sourceZ}
                  onChange={e => setSourceZ(Number(e.target.value))}
                />
              </Field>
            </div>
          </>
        )}

        <div className="px-new-npc-plan-summary" aria-label="Planned package changes">
          <strong>Will create &amp; wire:</strong>
          <ul>
            <li>Create {plan.mapFile.path}</li>
            <li>
              Create {plan.cellsFile.path} ({plan.width}×{plan.height})
            </li>
            <li>Register &ldquo;{plan.slug}&rdquo; in manifest.json</li>
            {plan.connectFromMap && plan.sourceMapId && plan.sourcePortalSprite && (
              <li>
                Link two-way portal between {plan.sourceMapId} and {plan.slug}
              </li>
            )}
          </ul>
        </div>

        {(submitError || (showErrors && !plan.valid)) && (
          <div className="px-new-npc-errors" role="alert">
            {submitError ? (
              <div>{submitError}</div>
            ) : (
              plan.errors.map(err => <div key={err}>{err}</div>)
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

NewRoomIntentDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  existingMaps: PropTypes.arrayOf(PropTypes.string),
  availableTilesets: PropTypes.arrayOf(PropTypes.string),
  initialContext: PropTypes.shape({
    sourceMapId: PropTypes.string,
    x: PropTypes.number,
    y: PropTypes.number,
    z: PropTypes.number,
  }),
};

export default NewRoomIntentDialog;
