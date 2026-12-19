import PropTypes from 'prop-types';
import { Footprints } from 'lucide-react';
import { Input } from '@pixospritz/ui';

const FOOTSTEP_SURFACE_OPTIONS = [
  { value: '', label: 'Default (auto)' },
  { value: 'stone', label: 'Stone' },
  { value: 'grass', label: 'Grass' },
  { value: 'wood', label: 'Wood' },
  { value: 'water', label: 'Water' },
  { value: 'metal', label: 'Metal' },
  { value: 'sand', label: 'Sand' },
  { value: 'snow', label: 'Snow' },
  { value: 'carpet', label: 'Carpet' },
];

/**
 * Per-tile surface acoustics and 2.5D HD material map overrides panel.
 * @param {{ tileProps: Record<string, any>, onUpdateProperty: Function }} props
 * @returns {JSX.Element}
 */
export default function TileMaterialOverridesPanel({ tileProps, onUpdateProperty }) {
  return (
    <div className="tile-editor__layer-card">
      <div className="tile-editor__surface-head">
        <Footprints size={13} aria-hidden="true" />
        <span>Surface Audio &amp; 2.5D HD Material</span>
      </div>
      <div className="tile-editor__layer-grid">
        <div>
          <label htmlFor="tile-footstep-surface" className="tile-editor__field-label">
            Footstep Surface
          </label>
          <select
            id="tile-footstep-surface"
            className="ps-input tile-editor__surface-select"
            value={tileProps.footstepSurface || ''}
            onChange={e => onUpdateProperty('footstepSurface', e.target.value)}
          >
            {FOOTSTEP_SURFACE_OPTIONS.map(opt => (
              <option key={opt.value || 'default'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tile-normal-map-src" className="tile-editor__field-label">
            Normal Map (2.5D HD)
          </label>
          <Input
            id="tile-normal-map-src"
            size="sm"
            value={tileProps.normalMapSrc || ''}
            onChange={e => onUpdateProperty('normalMapSrc', e.target.value)}
            placeholder="tilesets/normal.png"
          />
        </div>
        <div>
          <label htmlFor="tile-emissive-map-src" className="tile-editor__field-label">
            Emissive Map
          </label>
          <Input
            id="tile-emissive-map-src"
            size="sm"
            value={tileProps.emissiveMapSrc || ''}
            onChange={e => onUpdateProperty('emissiveMapSrc', e.target.value)}
            placeholder="tilesets/emissive.png"
          />
        </div>
      </div>
    </div>
  );
}

TileMaterialOverridesPanel.propTypes = {
  tileProps: PropTypes.object.isRequired,
  onUpdateProperty: PropTypes.func.isRequired,
};
