import PropTypes from 'prop-types';
import { Edit3 } from 'lucide-react';
import {
  CANONICAL_LAYER_SLOTS,
  checkOverlayCompatibility,
  resolveLayerZOrder,
} from 'pixospritz-specs';
import { Button, Input } from '@pixospritz/ui';

export function CharacterAppearanceTab({
  charData,
  schema,
  customizationMode,
  availableSpriteChoices,
  baseSpriteDef,
  spriteDefs,
  previewDir,
  renamingId,
  setRenamingId,
  renameIdDraft,
  setRenameIdDraft,
  handleCommitRenameId,
  mutateChar,
  setAppearanceLayer,
  removeAppearanceLayer,
  onOpenAsset,
  onOpenTool,
}) {
  return (
    <div className="char-builder__section-stack">
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Identity &amp; Base Art (Sprite / 3D Baked Rig)</h3>
          <span className="char-scope-tag char-scope-tag--char">
            {customizationMode === 'fixed' ? 'Fixed Creator Art' : 'Modular / Swappable'}
          </span>
        </div>
        <div className="char-builder__form-grid">
          <label className="char-builder__field">
            <span>Character ID (file key)</span>
            {renamingId ? (
              <div className="char-builder__row">
                <Input
                  value={renameIdDraft}
                  onChange={e => setRenameIdDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleCommitRenameId();
                    if (e.key === 'Escape') setRenamingId(false);
                  }}
                  placeholder="hero_custom"
                />
                <Button size="small" variant="primary" onClick={handleCommitRenameId}>
                  Apply
                </Button>
                <Button size="small" variant="ghost" onClick={() => setRenamingId(false)}>
                  Cancel
                </Button>
              </div>
            ) : (
              <div className="char-builder__row">
                <Input value={charData.id} readOnly aria-readonly="true" />
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => {
                    setRenameIdDraft(charData.id || '');
                    setRenamingId(true);
                  }}
                  title="Rename character ID and save under new filename"
                >
                  <Edit3 size={12} /> Rename
                </Button>
              </div>
            )}
          </label>
          <label className="char-builder__field">
            <span>Display Name</span>
            <Input
              value={charData.name}
              onChange={e => mutateChar({ name: e.target.value })}
              placeholder="Soraia"
            />
          </label>
          <label className="char-builder__field">
            <span>Class / Role</span>
            <div className="char-builder__row">
              <Input
                value={charData.classId || ''}
                onChange={e => mutateChar({ classId: e.target.value })}
                placeholder="lantern_keeper"
              />
              {onOpenAsset && (
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => onOpenAsset('data/classes.json')}
                >
                  Classes DB
                </Button>
              )}
            </div>
          </label>
          <label className="char-builder__field">
            <span>Base Sprite Config</span>
            <div className="char-builder__row">
              <select
                className="ps-input"
                value={charData.sprite || ''}
                onChange={e => mutateChar({ sprite: e.target.value })}
              >
                <option value="">-- Select base sprite --</option>
                {availableSpriteChoices.map(({ path }) => (
                  <option key={path} value={path}>
                    {path}
                  </option>
                ))}
              </select>
              {onOpenAsset && charData.sprite && (
                <Button size="small" variant="ghost" onClick={() => onOpenAsset(charData.sprite)}>
                  Edit Sprite
                </Button>
              )}
              {onOpenTool && (
                <Button size="small" variant="ghost" onClick={() => onOpenTool('sprite-baker')}>
                  3D Baker
                </Button>
              )}
            </div>
          </label>
          <label className="char-builder__field">
            <span>Skin / Base Tint</span>
            <input
              type="color"
              value={charData.appearance?.skinTint || '#ffffff'}
              onChange={e =>
                mutateChar(prev => ({
                  ...prev,
                  appearance: { ...(prev.appearance || {}), skinTint: e.target.value },
                }))
              }
            />
          </label>
        </div>
      </section>

      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Optional Modular Overlay Layers</h3>
          <span className="char-scope-tag char-scope-tag--engine">
            Optional · Canonical Z-Order
          </span>
        </div>
        <p className="char-builder__hint">
          {customizationMode === 'fixed'
            ? 'This character is set to Fixed Creator Art—you can leave all overlays empty and rely purely on your base sprite, or assign optional overlays below.'
            : 'Assign compatible sprite sheets per slot (hair, eyes, outfit, armor, cape, weapon). Equipped items automatically override matching visual slots.'}
        </p>
        <div className="char-builder__layers-list">
          {(schema.layerSlots || CANONICAL_LAYER_SLOTS).map(slotDef => {
            const currentLayer =
              (charData.appearance?.layers || []).find(l => l.slot === slotDef.id) || null;
            const matchedOverlayDef = currentLayer?.spriteConfig
              ? spriteDefs[currentLayer.spriteConfig]
              : null;
            const compat =
              baseSpriteDef && matchedOverlayDef
                ? checkOverlayCompatibility(baseSpriteDef, matchedOverlayDef)
                : null;

            return (
              <div key={slotDef.id} className="char-builder__layer-row">
                <div className="char-builder__layer-meta">
                  <strong>{slotDef.label || slotDef.id}</strong>
                  <span>
                    z:{resolveLayerZOrder(slotDef, previewDir)}
                    {compat && (
                      <em
                        className={
                          compat.compatible ? 'char-builder__badge-ok' : 'char-builder__badge-warn'
                        }
                      >
                        {compat.compatible ? 'Compatible' : compat.errors[0]}
                      </em>
                    )}
                  </span>
                </div>
                <select
                  className="ps-input"
                  aria-label={`Overlay sprite for ${slotDef.id}`}
                  value={currentLayer?.spriteConfig || ''}
                  onChange={e => {
                    const val = e.target.value;
                    if (!val) {
                      removeAppearanceLayer(slotDef.id);
                    } else {
                      const def = spriteDefs[val];
                      setAppearanceLayer(slotDef.id, {
                        spriteConfig: val,
                        src: def?.src || val,
                        visible: true,
                      });
                    }
                  }}
                >
                  <option value="">(None)</option>
                  {availableSpriteChoices.map(({ path, def }) => (
                    <option key={path} value={path}>
                      {def.layerSlot ? `[${def.layerSlot}] ` : ''}
                      {path}
                    </option>
                  ))}
                </select>
                <input
                  type="color"
                  aria-label={`Tint color for ${slotDef.id}`}
                  value={currentLayer?.tint || '#ffffff'}
                  onChange={e => setAppearanceLayer(slotDef.id, { tint: e.target.value })}
                />
                <label className="char-builder__check">
                  <input
                    type="checkbox"
                    checked={currentLayer ? currentLayer.visible !== false : false}
                    disabled={!currentLayer}
                    onChange={e => setAppearanceLayer(slotDef.id, { visible: e.target.checked })}
                  />
                  <span>Show</span>
                </label>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

CharacterAppearanceTab.propTypes = {
  charData: PropTypes.object.isRequired,
  schema: PropTypes.object.isRequired,
  customizationMode: PropTypes.string.isRequired,
  availableSpriteChoices: PropTypes.array.isRequired,
  baseSpriteDef: PropTypes.object,
  spriteDefs: PropTypes.object.isRequired,
  previewDir: PropTypes.string.isRequired,
  renamingId: PropTypes.bool.isRequired,
  setRenamingId: PropTypes.func.isRequired,
  renameIdDraft: PropTypes.string.isRequired,
  setRenameIdDraft: PropTypes.func.isRequired,
  handleCommitRenameId: PropTypes.func.isRequired,
  mutateChar: PropTypes.func.isRequired,
  setAppearanceLayer: PropTypes.func.isRequired,
  removeAppearanceLayer: PropTypes.func.isRequired,
  onOpenAsset: PropTypes.func,
  onOpenTool: PropTypes.func,
};
