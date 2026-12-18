import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { buildNewPortalPlan } from './worldIntents.js';
import './NewNpcIntentDialog.css';

/**
 * @param {{ open: boolean, onClose: Function, onSubmit: Function, maps?: Array<any>, initialContext?: Record<string, any> }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function NewPortalIntentDialog({
  open,
  onClose,
  onSubmit,
  maps = [],
  initialContext = null,
}) {
  const [sourceMapId, setSourceMapId] = useState('');
  const [linkMode, setLinkMode] = useState('internal');
  const [targetMapId, setTargetMapId] = useState('');
  const [targetUri, setTargetUri] = useState('');
  const [portalId, setPortalId] = useState('');
  const [portalIdTouched, setPortalIdTouched] = useState(false);
  const [twoWay, setTwoWay] = useState(true);
  const [returnPortalId, setReturnPortalId] = useState('');
  const [returnPortalIdTouched, setReturnPortalIdTouched] = useState(false);
  const [sourceX, setSourceX] = useState(2);
  const [sourceY, setSourceY] = useState(2);
  const [sourceZ, setSourceZ] = useState(0);
  const [destX, setDestX] = useState(4);
  const [destY, setDestY] = useState(4);
  const [destZ, setDestZ] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!open) return;
    const requestedSource = String(initialContext?.mapId || '').trim();
    const resolvedSource =
      requestedSource && maps.includes(requestedSource) ? requestedSource : maps[0] || '';
    const defaultTarget = maps.find(m => m !== resolvedSource) || resolvedSource || '';

    setSourceMapId(resolvedSource);
    setLinkMode('internal');
    setTargetMapId(defaultTarget);
    setTargetUri('');
    setPortalId('');
    setPortalIdTouched(false);
    setTwoWay(defaultTarget !== resolvedSource && Boolean(defaultTarget));
    setReturnPortalId('');
    setReturnPortalIdTouched(false);
    setSourceX(Number.isFinite(Number(initialContext?.x)) ? Number(initialContext.x) : 2);
    setSourceY(Number.isFinite(Number(initialContext?.y)) ? Number(initialContext.y) : 2);
    setSourceZ(Number.isFinite(Number(initialContext?.z)) ? Number(initialContext.z) : 0);
    setDestX(4);
    setDestY(4);
    setDestZ(0);
    setShowErrors(false);
    setSubmitting(false);
    setSubmitError(null);
  }, [open, initialContext, maps]);

  const plan = useMemo(
    () =>
      buildNewPortalPlan({
        sourceMapId,
        linkMode,
        targetMapId,
        targetUri,
        portalId: portalIdTouched ? portalId : '',
        twoWay,
        returnPortalId: returnPortalIdTouched ? returnPortalId : '',
        sourceX,
        sourceY,
        sourceZ,
        destX,
        destY,
        destZ,
      }),
    [
      sourceMapId,
      linkMode,
      targetMapId,
      targetUri,
      portalId,
      portalIdTouched,
      twoWay,
      returnPortalId,
      returnPortalIdTouched,
      sourceX,
      sourceY,
      sourceZ,
      destX,
      destY,
      destZ,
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
      setSubmitError(err?.message || 'Failed to create portal.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="New Portal / Room Link"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
      footer={
        <div className="px-new-npc-actions">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Linking…' : 'Create Portal'}
          </Button>
        </div>
      }
    >
      <form className="px-new-npc-dialog" onSubmit={handleSubmit}>
        <div className="px-new-npc-row">
          <Field label="Source Map" htmlFor="px-portal-src-map" className="px-new-npc-field-flush">
            <select
              id="px-portal-src-map"
              className="px-new-npc-select"
              value={sourceMapId}
              onChange={e => setSourceMapId(e.target.value)}
            >
              {maps.length === 0 ? (
                <option value="">No maps in package</option>
              ) : (
                maps.map(mapId => (
                  <option key={mapId} value={mapId}>
                    {mapId}
                  </option>
                ))
              )}
            </select>
          </Field>
          <Field label="Portal ID" htmlFor="px-portal-id" className="px-new-npc-field-flush">
            <Input
              id="px-portal-id"
              value={portalIdTouched ? portalId : plan.portalId}
              onChange={e => {
                setPortalIdTouched(true);
                setPortalId(e.target.value);
              }}
              placeholder="to_tavern"
            />
          </Field>
        </div>

        <div className="px-new-npc-row px-new-npc-row--coords">
          <Field label="Source X" htmlFor="px-portal-src-x" className="px-new-npc-field-flush">
            <Input
              id="px-portal-src-x"
              type="number"
              min={0}
              value={sourceX}
              onChange={e => setSourceX(Number(e.target.value))}
            />
          </Field>
          <Field label="Source Y" htmlFor="px-portal-src-y" className="px-new-npc-field-flush">
            <Input
              id="px-portal-src-y"
              type="number"
              min={0}
              value={sourceY}
              onChange={e => setSourceY(Number(e.target.value))}
            />
          </Field>
          <Field label="Source Z" htmlFor="px-portal-src-z" className="px-new-npc-field-flush">
            <Input
              id="px-portal-src-z"
              type="number"
              value={sourceZ}
              onChange={e => setSourceZ(Number(e.target.value))}
            />
          </Field>
        </div>

        <Field label="Destination Type" className="px-new-npc-field-flush">
          <div
            className="px-new-npc-mode-toggle"
            role="tablist"
            aria-label="Portal destination type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={linkMode === 'internal'}
              className={`px-new-npc-mode-btn${
                linkMode === 'internal' ? ' px-new-npc-mode-btn--active' : ''
              }`}
              onClick={() => setLinkMode('internal')}
            >
              Internal Map
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={linkMode === 'federated'}
              className={`px-new-npc-mode-btn${
                linkMode === 'federated' ? ' px-new-npc-mode-btn--active' : ''
              }`}
              onClick={() => setLinkMode('federated')}
            >
              Federated (pxz://)
            </button>
          </div>
        </Field>

        {linkMode === 'internal' ? (
          <>
            <Field
              label="Destination Map"
              htmlFor="px-portal-dst-map"
              className="px-new-npc-field-flush"
            >
              <select
                id="px-portal-dst-map"
                className="px-new-npc-select"
                value={targetMapId}
                onChange={e => setTargetMapId(e.target.value)}
              >
                {maps.length === 0 ? (
                  <option value="">No maps in package</option>
                ) : (
                  maps.map(mapId => (
                    <option key={mapId} value={mapId}>
                      {mapId}
                    </option>
                  ))
                )}
              </select>
            </Field>

            <label className="px-new-npc-checkbox">
              <input
                type="checkbox"
                checked={twoWay}
                disabled={!targetMapId || targetMapId === sourceMapId}
                onChange={e => setTwoWay(e.target.checked)}
              />
              <span>Create two-way return portal on destination map</span>
            </label>

            {plan.twoWay && (
              <>
                <Field
                  label="Return Portal ID"
                  htmlFor="px-portal-return-id"
                  className="px-new-npc-field-flush"
                >
                  <Input
                    id="px-portal-return-id"
                    value={returnPortalIdTouched ? returnPortalId : plan.returnPortalId || ''}
                    onChange={e => {
                      setReturnPortalIdTouched(true);
                      setReturnPortalId(e.target.value);
                    }}
                  />
                </Field>
                <div className="px-new-npc-row px-new-npc-row--coords">
                  <Field
                    label="Dest X"
                    htmlFor="px-portal-dst-x"
                    className="px-new-npc-field-flush"
                  >
                    <Input
                      id="px-portal-dst-x"
                      type="number"
                      min={0}
                      value={destX}
                      onChange={e => setDestX(Number(e.target.value))}
                    />
                  </Field>
                  <Field
                    label="Dest Y"
                    htmlFor="px-portal-dst-y"
                    className="px-new-npc-field-flush"
                  >
                    <Input
                      id="px-portal-dst-y"
                      type="number"
                      min={0}
                      value={destY}
                      onChange={e => setDestY(Number(e.target.value))}
                    />
                  </Field>
                  <Field
                    label="Dest Z"
                    htmlFor="px-portal-dst-z"
                    className="px-new-npc-field-flush"
                  >
                    <Input
                      id="px-portal-dst-z"
                      type="number"
                      value={destZ}
                      onChange={e => setDestZ(Number(e.target.value))}
                    />
                  </Field>
                </div>
              </>
            )}
          </>
        ) : (
          <Field
            label="Federated World URI"
            htmlFor="px-portal-uri"
            className="px-new-npc-field-flush"
          >
            <Input
              id="px-portal-uri"
              value={targetUri}
              onChange={e => setTargetUri(e.target.value)}
              placeholder="pxz://my-world/cartridge.pxz#town"
            />
          </Field>
        )}

        <div className="px-new-npc-plan-summary" aria-label="Planned package changes">
          <strong>Will wire:</strong>
          <ul>
            {plan.sourceMapId && (
              <li>
                Add portal &ldquo;{plan.portalId}&rdquo; on maps/{plan.sourceMapId}/map.json at (
                {plan.sourcePos.join(', ')})
              </li>
            )}
            {plan.twoWay && plan.targetMapId && (
              <li>
                Add return portal &ldquo;{plan.returnPortalId}&rdquo; on maps/{plan.targetMapId}
                /map.json at ({plan.destPos.join(', ')})
              </li>
            )}
            {plan.linkMode === 'federated' && plan.targetUri && (
              <li>Link to external cartridge {plan.targetUri}</li>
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

NewPortalIntentDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  maps: PropTypes.arrayOf(PropTypes.string),
  initialContext: PropTypes.shape({
    mapId: PropTypes.string,
    x: PropTypes.number,
    y: PropTypes.number,
    z: PropTypes.number,
  }),
};

export default NewPortalIntentDialog;
