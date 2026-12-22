import {
  CANONICAL_LAYER_SLOTS,
  checkOverlayCompatibility,
  resolveLayerZOrder,
} from 'pixospritz-specs';
import { CUSTOMIZATION_MODES } from './characterModel.js';

/**
 * Clean Visuals & Rig tab: Base Sprite selection, Art Mode segmented control,
 * and Modular Overlay Layers when enabled.
 */
export function CharacterAppearanceTab({
  charData,
  schema,
  customizationMode,
  availableSpriteChoices,
  baseSpriteDef,
  spriteDefs,
  previewDir,
  mutateChar,
  setAppearanceLayer,
  removeAppearanceLayer,
  onOpenAsset,
  onOpenTool,
}) {
  const customization = {
    mode: customizationMode || 'fixed',
    allowNameChange: Boolean(charData.customization?.allowNameChange),
    ...(charData.customization || {}),
  };

  const activeMode =
    CUSTOMIZATION_MODES.find(m => m.id === customization.mode) || CUSTOMIZATION_MODES[0];

  const handleSetCustomizationMode = mode => {
    mutateChar(prev => ({
      ...prev,
      customization: {
        ...customization,
        mode,
      },
    }));
  };

  const assignedLayerCount = (charData.appearance?.layers || []).filter(l => l?.src).length;

  return (
    <div className="char-pane">
      <section className="char-section">
        <div className="char-section__head">
          <h4>Base Sprite</h4>
          <div className="char-row">
            {onOpenAsset && charData.sprite && (
              <button
                type="button"
                className="char-text-btn"
                onClick={() => onOpenAsset(charData.sprite)}
              >
                Edit Sprite
              </button>
            )}
            {onOpenTool && (
              <button
                type="button"
                className="char-text-btn"
                onClick={() => onOpenTool('sprite-baker')}
              >
                3D Baker
              </button>
            )}
          </div>
        </div>

        <div className="char-sprite-row">
          <label className="char-field">
            <span>Sprite Config</span>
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
          </label>
          <label className="char-field char-field--tint">
            <span>Tint</span>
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

      <section className="char-section">
        <h4>Art Mode</h4>
        <div className="char-seg" role="radiogroup" aria-label="Art customization mode">
          {CUSTOMIZATION_MODES.map(mode => {
            const active = customization.mode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`char-seg__btn${active ? ' is-active' : ''}`}
                onClick={() => handleSetCustomizationMode(mode.id)}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
        <p className="char-hint">{activeMode.description}</p>

        <label className="char-check">
          <input
            type="checkbox"
            checked={Boolean(customization.allowNameChange)}
            onChange={e =>
              mutateChar(prev => ({
                ...prev,
                customization: { ...customization, allowNameChange: e.target.checked },
              }))
            }
          />
          <span>Allow player to rename this character in-game</span>
        </label>
      </section>

      {customizationMode !== 'fixed' && (
        <section className="char-section char-section--last">
          <div className="char-section__head">
            <h4>Overlay Layers ({assignedLayerCount})</h4>
            <span className="char-hint">Equipped gear overrides matching slots</span>
          </div>
          <div className="char-list">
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
                <div key={slotDef.id} className="char-layer-row">
                  <div className="char-layer-meta">
                    <strong>{slotDef.label || slotDef.id}</strong>
                    <span>
                      z:{resolveLayerZOrder(slotDef, previewDir)}
                      {compat && !compat.compatible && (
                        <em className="char-warn-text">{compat.errors[0]}</em>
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
                    className="char-color-swatch"
                    aria-label={`Tint color for ${slotDef.id}`}
                    value={currentLayer?.tint || '#ffffff'}
                    onChange={e => setAppearanceLayer(slotDef.id, { tint: e.target.value })}
                  />
                  <label className="char-check">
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
      )}
    </div>
  );
}
