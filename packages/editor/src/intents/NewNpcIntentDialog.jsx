import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { NPC_BEHAVIOR_OPTIONS, NPC_FACING_OPTIONS, buildNewNpcPlan } from './newNpcIntent.js';
import './NewNpcIntentDialog.css';

/**
 * @param {{ open: boolean, onClose: Function, onSubmit: Function, existingSprites?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function NewNpcIntentDialog({
  open,
  onClose,
  onSubmit,
  existingSprites = [],
  imageAssets = [],
  maps = [],
  initialContext = null,
}) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [visualMode, setVisualMode] = useState('existing');
  const [existingSpriteType, setExistingSpriteType] = useState('');
  const [imageSrc, setImageSrc] = useState('');
  const [greeting, setGreeting] = useState('');
  const [facing, setFacing] = useState('Down');
  const [behavior, setBehavior] = useState('none');
  const [placeOnMap, setPlaceOnMap] = useState(true);
  const [targetMapId, setTargetMapId] = useState('');
  const [x, setX] = useState(4);
  const [y, setY] = useState(4);
  const [z, setZ] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!open) return;
    const initialName = String(initialContext?.initialId || '').trim();
    setName(initialName);
    setSlug('');
    setSlugTouched(false);

    const hasExisting = existingSprites.length > 0;
    setVisualMode(hasExisting ? 'existing' : 'new');

    const requestedSprite = String(initialContext?.initialSpriteType || '').trim();
    setExistingSpriteType(
      requestedSprite && existingSprites.includes(requestedSprite)
        ? requestedSprite
        : existingSprites[0] || ''
    );
    setImageSrc(imageAssets[0]?.path || '');
    setGreeting('');
    setFacing(
      NPC_FACING_OPTIONS.includes(initialContext?.initialFacing)
        ? initialContext.initialFacing
        : 'Down'
    );
    setBehavior('none');
    setPlaceOnMap(maps.length > 0);
    const requestedMap = String(initialContext?.mapId || '').trim();
    setTargetMapId(requestedMap && maps.includes(requestedMap) ? requestedMap : maps[0] || '');
    setX(Number.isFinite(Number(initialContext?.x)) ? Number(initialContext.x) : 4);
    setY(Number.isFinite(Number(initialContext?.y)) ? Number(initialContext.y) : 4);
    setZ(Number.isFinite(Number(initialContext?.z)) ? Number(initialContext.z) : 0);
    setShowErrors(false);
    setSubmitting(false);
    setSubmitError(null);
  }, [open, initialContext, existingSprites, imageAssets, maps]);

  const plan = useMemo(
    () =>
      buildNewNpcPlan({
        name,
        slug: slugTouched ? slug : '',
        visualMode,
        existingSpriteType,
        imageSrc,
        greeting,
        facing,
        behavior,
        placeOnMap,
        targetMapId,
        x,
        y,
        z,
      }),
    [
      name,
      slug,
      slugTouched,
      visualMode,
      existingSpriteType,
      imageSrc,
      greeting,
      facing,
      behavior,
      placeOnMap,
      targetMapId,
      x,
      y,
      z,
    ]
  );

  const selectedAsset = useMemo(
    () => imageAssets.find(asset => asset.path === imageSrc) || null,
    [imageAssets, imageSrc]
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
      setSubmitError(err?.message || 'Failed to create NPC.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="New NPC Character"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
      footer={
        <div className="px-new-npc-actions">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Creating…' : 'Create NPC'}
          </Button>
        </div>
      }
    >
      <form className="px-new-npc-dialog" onSubmit={handleSubmit}>
        <div className="px-new-npc-row">
          <Field label="NPC Name" htmlFor="px-npc-name" className="px-new-npc-field-flush">
            <Input
              id="px-npc-name"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Elder Rowan"
              autoFocus
            />
          </Field>
          <Field
            label="Sprite / Script ID"
            htmlFor="px-npc-slug"
            className="px-new-npc-field-flush"
          >
            <Input
              id="px-npc-slug"
              value={slugTouched ? slug : plan.slug}
              onChange={e => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder="elder_rowan"
            />
          </Field>
        </div>

        <Field label="Sprite Appearance" className="px-new-npc-field-flush">
          <div className="px-new-npc-mode-toggle" role="tablist" aria-label="Sprite visual source">
            <button
              type="button"
              role="tab"
              aria-selected={visualMode === 'existing'}
              className={`px-new-npc-mode-btn${
                visualMode === 'existing' ? ' px-new-npc-mode-btn--active' : ''
              }`}
              onClick={() => setVisualMode('existing')}
            >
              Existing Sprite
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={visualMode === 'new'}
              className={`px-new-npc-mode-btn${
                visualMode === 'new' ? ' px-new-npc-mode-btn--active' : ''
              }`}
              onClick={() => setVisualMode('new')}
            >
              New Sprite
            </button>
          </div>
        </Field>

        {visualMode === 'existing' ? (
          <Field
            label="Existing Sprite Definition"
            htmlFor="px-npc-existing-sprite"
            className="px-new-npc-field-flush"
          >
            <select
              id="px-npc-existing-sprite"
              className="px-new-npc-select"
              value={existingSpriteType}
              onChange={e => setExistingSpriteType(e.target.value)}
            >
              {existingSprites.length === 0 ? (
                <option value="">No sprite definitions in package</option>
              ) : (
                existingSprites.map(spriteId => (
                  <option key={spriteId} value={spriteId}>
                    {spriteId}
                  </option>
                ))
              )}
            </select>
          </Field>
        ) : (
          <>
            <Field
              label="Spritesheet Image Asset"
              htmlFor="px-npc-image-src"
              className="px-new-npc-field-flush"
            >
              <select
                id="px-npc-image-src"
                className="px-new-npc-select"
                value={imageSrc}
                onChange={e => setImageSrc(e.target.value)}
              >
                {imageAssets.length === 0 ? (
                  <option value="">No image assets in package</option>
                ) : (
                  imageAssets.map(asset => (
                    <option key={asset.path} value={asset.path}>
                      {asset.path}
                    </option>
                  ))
                )}
              </select>
            </Field>
            {selectedAsset && (
              <div className="px-new-npc-preview">
                {selectedAsset.url ? (
                  <img src={selectedAsset.url} alt={selectedAsset.path} />
                ) : null}
                <div className="px-new-npc-preview-meta">
                  <strong>sprites/npc/{plan.slug}.json</strong>
                  <span>Source: {selectedAsset.path}</span>
                </div>
              </div>
            )}
          </>
        )}

        <Field
          label="Greeting Dialogue"
          htmlFor="px-npc-greeting"
          className="px-new-npc-field-flush"
        >
          <textarea
            id="px-npc-greeting"
            className="px-new-npc-textarea"
            rows={2}
            value={greeting}
            onChange={e => setGreeting(e.target.value)}
            placeholder={`Hello! I'm ${plan.displayName}.`}
          />
        </Field>

        <div className="px-new-npc-row">
          <Field label="Initial Facing" htmlFor="px-npc-facing" className="px-new-npc-field-flush">
            <select
              id="px-npc-facing"
              className="px-new-npc-select"
              value={facing}
              onChange={e => setFacing(e.target.value)}
            >
              {NPC_FACING_OPTIONS.map(dir => (
                <option key={dir} value={dir}>
                  {dir}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Behavior Preset"
            htmlFor="px-npc-behavior"
            className="px-new-npc-field-flush"
          >
            <select
              id="px-npc-behavior"
              className="px-new-npc-select"
              value={behavior}
              onChange={e => setBehavior(e.target.value)}
            >
              {NPC_BEHAVIOR_OPTIONS.map(opt => (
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
            checked={placeOnMap}
            disabled={maps.length === 0}
            onChange={e => setPlaceOnMap(e.target.checked)}
          />
          <span>Place on map &amp; open inspector</span>
        </label>

        {placeOnMap && maps.length > 0 && (
          <>
            <Field label="Target Map" htmlFor="px-npc-map" className="px-new-npc-field-flush">
              <select
                id="px-npc-map"
                className="px-new-npc-select"
                value={targetMapId}
                onChange={e => setTargetMapId(e.target.value)}
              >
                {maps.map(mapId => (
                  <option key={mapId} value={mapId}>
                    {mapId}
                  </option>
                ))}
              </select>
            </Field>
            <div className="px-new-npc-row px-new-npc-row--coords">
              <Field label="Tile X" htmlFor="px-npc-x" className="px-new-npc-field-flush">
                <Input
                  id="px-npc-x"
                  type="number"
                  min={0}
                  value={x}
                  onChange={e => setX(Number(e.target.value))}
                />
              </Field>
              <Field label="Tile Y" htmlFor="px-npc-y" className="px-new-npc-field-flush">
                <Input
                  id="px-npc-y"
                  type="number"
                  min={0}
                  value={y}
                  onChange={e => setY(Number(e.target.value))}
                />
              </Field>
              <Field label="Elevation Z" htmlFor="px-npc-z" className="px-new-npc-field-flush">
                <Input
                  id="px-npc-z"
                  type="number"
                  value={z}
                  onChange={e => setZ(Number(e.target.value))}
                />
              </Field>
            </div>
          </>
        )}

        <div className="px-new-npc-plan-summary" aria-label="Planned package changes">
          <strong>Will create &amp; wire:</strong>
          <ul>
            {plan.spriteFile && <li>Create {plan.spriteFile.path}</li>}
            <li>Create {plan.scriptFile.path}</li>
            <li>Update manifest.json</li>
            {plan.placeOnMap && plan.targetMapId && (
              <li>
                Place &ldquo;{plan.slug}&rdquo; on maps/{plan.targetMapId}/map.json at (
                {plan.pos.join(', ')})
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

NewNpcIntentDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  existingSprites: PropTypes.arrayOf(PropTypes.string),
  imageAssets: PropTypes.arrayOf(
    PropTypes.shape({
      path: PropTypes.string.isRequired,
      url: PropTypes.string,
    })
  ),
  maps: PropTypes.arrayOf(PropTypes.string),
  initialContext: PropTypes.shape({
    mapId: PropTypes.string,
    x: PropTypes.number,
    y: PropTypes.number,
    z: PropTypes.number,
    initialId: PropTypes.string,
    initialSpriteType: PropTypes.string,
    initialFacing: PropTypes.string,
  }),
};

export default NewNpcIntentDialog;
