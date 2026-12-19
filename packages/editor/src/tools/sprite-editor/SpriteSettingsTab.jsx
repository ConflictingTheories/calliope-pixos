import PropTypes from 'prop-types';
import { Button, Input, InputNumber } from '@pixospritz/ui';

export function SpriteSettingsTab({
  spriteData,
  packageImages,
  sheet,
  selectedDirection,
  tile,
  updateSpriteProperty,
}) {
  return (
    <section aria-label="Sprite properties" className="sprite-editor__props">
      <div className="sprite-editor__props-grid">
        <label>
          <span>Type</span>
          <Input
            value={spriteData.type || ''}
            onChange={e => updateSpriteProperty('type', e.target.value)}
          />
        </label>
        <label>
          <span>Source sheet</span>
          <Input
            value={spriteData.src || ''}
            onChange={e => updateSpriteProperty('src', e.target.value)}
          />
        </label>
        {packageImages.length > 0 && (
          <label>
            <span>Pick sheet image</span>
            <select
              className="ps-input"
              value={spriteData.src || ''}
              onChange={e => updateSpriteProperty('src', e.target.value)}
            >
              <option value="">— Choose image —</option>
              {packageImages.map(imgPath => (
                <option key={imgPath} value={imgPath}>
                  {imgPath}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>State</span>
          <Input
            value={spriteData.state || ''}
            onChange={e => updateSpriteProperty('state', e.target.value)}
          />
        </label>
        <label>
          <span>Gender</span>
          <Input
            value={spriteData.gender || ''}
            onChange={e => updateSpriteProperty('gender', e.target.value)}
          />
        </label>
        <label>
          <span>Sheet width (px)</span>
          <InputNumber
            value={sheet[0]}
            onChange={value =>
              updateSpriteProperty('sheetSize', [value, spriteData.sheetSize?.[1] || sheet[1]])
            }
          />
        </label>
        <label>
          <span>Sheet height (px)</span>
          <InputNumber
            value={sheet[1]}
            onChange={value =>
              updateSpriteProperty('sheetSize', [spriteData.sheetSize?.[0] || sheet[0], value])
            }
          />
        </label>
        <label>
          <span>Cell width (px)</span>
          <InputNumber
            min={1}
            value={tile[0]}
            onChange={value =>
              updateSpriteProperty('tileSize', [value, spriteData.tileSize?.[1] || tile[1]])
            }
          />
        </label>
        <label>
          <span>Cell height (px)</span>
          <InputNumber
            min={1}
            value={tile[1]}
            onChange={value =>
              updateSpriteProperty('tileSize', [spriteData.tileSize?.[0] || tile[0], value])
            }
          />
        </label>
      </div>

      <div
        className="sprite-editor__row ps-sprite-editor__wrap-sm"
        aria-label="2.5HD Sprite Size Presets"
      >
        <span className="ps-sprite-editor__sublabel">2.5HD Presets:</span>
        {[
          [48, 64, '48×64 Compact'],
          [64, 96, '64×96 Compact 2.5HD'],
          [96, 128, '96×128 2.5HD'],
          [128, 160, '128×160 Boss HD'],
        ].map(([pw, ph, label]) => (
          <Button
            key={label}
            size="xs"
            appearance={tile[0] === pw && tile[1] === ph ? 'primary' : 'ghost'}
            onClick={() => updateSpriteProperty('tileSize', [pw, ph])}
          >
            {label}
          </Button>
        ))}
        <label className="ps-sprite-editor__check-inline">
          <span>World scale</span>
          <InputNumber
            min={0.1}
            max={4}
            step={0.1}
            value={spriteData.worldScale ?? 1}
            onChange={value => updateSpriteProperty('worldScale', Number(value) || 1)}
          />
        </label>
      </div>

      <h4 className="sprite-editor__section-title">
        Draw offset · {selectedDirection} (X, Y, Z-up)
      </h4>
      <div className="sprite-editor__offsets">
        {['X', 'Y', 'Z'].map((axis, index) => (
          <label key={`draw-${axis}`}>
            <span>{axis}</span>
            <InputNumber
              step={0.05}
              value={spriteData.drawOffset?.[selectedDirection]?.[index] || 0}
              onChange={value => {
                const offsets = { ...(spriteData.drawOffset || {}) };
                const current = [...(offsets[selectedDirection] || [0, 0, 0])];
                current[index] = value;
                offsets[selectedDirection] = current;
                updateSpriteProperty('drawOffset', offsets);
              }}
            />
          </label>
        ))}
      </div>

      <h4 className="sprite-editor__section-title">Hotspot offset (X, Y, Z-up)</h4>
      <div className="sprite-editor__offsets">
        {['X', 'Y', 'Z'].map((axis, index) => (
          <label key={`hot-${axis}`}>
            <span>{axis}</span>
            <InputNumber
              step={0.05}
              value={spriteData.hotspotOffset?.[index] || 0}
              onChange={value => {
                const offset = [...(spriteData.hotspotOffset || [0, 0, 0])];
                offset[index] = value;
                updateSpriteProperty('hotspotOffset', offset);
              }}
            />
          </label>
        ))}
      </div>

      <h4 className="sprite-editor__section-title">Rendering &amp; Interaction</h4>
      <div className="sprite-editor__props-grid">
        <label>
          <span>Portrait source</span>
          <Input
            value={spriteData.portraitSrc || ''}
            onChange={e => updateSpriteProperty('portraitSrc', e.target.value || undefined)}
            placeholder="e.g. portraits/hero.png"
          />
        </label>
        {packageImages.length > 0 && (
          <label>
            <span>Pick portrait image</span>
            <select
              className="ps-input"
              value={spriteData.portraitSrc || ''}
              onChange={e => updateSpriteProperty('portraitSrc', e.target.value || undefined)}
            >
              <option value="">— None —</option>
              {packageImages.map(imgPath => (
                <option key={imgPath} value={imgPath}>
                  {imgPath}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>Layer order</span>
          <InputNumber
            step={1}
            value={spriteData.layerOrder ?? 0}
            onChange={value => updateSpriteProperty('layerOrder', Number(value) || 0)}
          />
        </label>
        <label>
          <span>Normal map (2.5D HD)</span>
          <Input
            value={spriteData.normalMapSrc || ''}
            onChange={e => updateSpriteProperty('normalMapSrc', e.target.value || undefined)}
            placeholder="e.g. sprites/hero_n.png"
          />
        </label>
        <label>
          <span>Normal strength</span>
          <InputNumber
            min={0}
            max={2}
            step={0.1}
            value={spriteData.normalStrength ?? 1}
            onChange={value => updateSpriteProperty('normalStrength', Number(value) || 0)}
          />
        </label>
        <label>
          <span>Emissive map (glow)</span>
          <Input
            value={spriteData.emissiveMapSrc || ''}
            onChange={e => updateSpriteProperty('emissiveMapSrc', e.target.value || undefined)}
            placeholder="e.g. sprites/hero_e.png"
          />
        </label>
        <label>
          <span>Emissive strength</span>
          <InputNumber
            min={0}
            max={4}
            step={0.1}
            value={spriteData.emissiveStrength ?? 1}
            onChange={value => updateSpriteProperty('emissiveStrength', Number(value) || 0)}
          />
        </label>
        <label>
          <span>GPU wind sway weight</span>
          <InputNumber
            min={0}
            max={2}
            step={0.05}
            value={spriteData.swayWeight ?? 0}
            onChange={value => updateSpriteProperty('swayWeight', Number(value) || 0)}
          />
        </label>
      </div>
      <div className="sprite-editor__row ps-sprite-editor__wrap-md">
        {[
          ['castShadow', 'Cast shadow', true],
          ['receiveShadow', 'Receive shadow', true],
          ['billboard', 'Billboard', true],
          ['blocking', 'Blocking', false],
          ['walkable', 'Walkable', false],
          ['interactable', 'Interactable', true],
          ['enableSpeech', 'Speech bubble', false],
        ].map(([key, label, def]) => (
          <label key={key} className="sprite-editor__inline-check">
            <input
              type="checkbox"
              checked={spriteData[key] !== undefined ? Boolean(spriteData[key]) : def}
              onChange={e => updateSpriteProperty(key, e.target.checked)}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="sprite-editor__props-grid">
        <label>
          <span>Bubble style</span>
          <select
            className="ps-input"
            value={spriteData.bubbleStyle || 'default'}
            onChange={e => updateSpriteProperty('bubbleStyle', e.target.value)}
          >
            <option value="default">Default</option>
            <option value="thought">Thought</option>
            <option value="shout">Shout</option>
            <option value="whisper">Whisper</option>
            <option value="emote">Emote</option>
            <option value="system">System</option>
          </select>
        </label>
        <label>
          <span>Default greeting (floating bubble)</span>
          <Input
            value={spriteData.defaultGreeting || ''}
            onChange={e => updateSpriteProperty('defaultGreeting', e.target.value || undefined)}
            placeholder="Optional ambient greeting above sprite"
          />
        </label>
      </div>
    </section>
  );
}

SpriteSettingsTab.propTypes = {
  spriteData: PropTypes.object.isRequired,
  packageImages: PropTypes.array.isRequired,
  sheet: PropTypes.object,
  selectedDirection: PropTypes.string.isRequired,
  tile: PropTypes.array.isRequired,
  updateSpriteProperty: PropTypes.func.isRequired,
};
