import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';

/**
 * Filterable grid of built-in VFX definitions that can be inserted at the playhead.
 * @param {{
 *   category: string,
 *   categories: Array<string>,
 *   effects: Array<Record<string, any>>,
 *   playheadMs: number,
 *   onChangeCategory: Function,
 *   onInsert: Function,
 * }} props
 * @returns {JSX.Element}
 */
export default function VfxEffectLibraryPanel({
  category,
  categories,
  effects,
  playheadMs,
  onChangeCategory,
  onInsert,
}) {
  return (
    <div className="vfx-skill-editor__library" aria-label="Effect library">
      <div className="vfx-skill-editor__library-head">
        <span className="vfx-skill-editor__subbar-label">Effect Library</span>
        <select
          aria-label="Library category"
          value={category}
          onChange={e => onChangeCategory(e.target.value)}
          className="ps-input vfx-input--120"
        >
          {categories.map(cat => (
            <option key={cat} value={cat}>
              {cat === 'all' ? 'All categories' : cat}
            </option>
          ))}
        </select>
      </div>
      <div className="vfx-skill-editor__library-grid">
        {effects.map(def => (
          <div key={def.id} className="vfx-skill-editor__library-card">
            <div className="vfx-skill-editor__library-swatches">
              {(def.overrides?.palette || []).map((hex, i) => (
                <span
                  key={`${def.id}-sw-${i}`}
                  className="vfx-skill-editor__library-swatch"
                  style={{ background: hex }}
                />
              ))}
            </div>
            <div className="vfx-skill-editor__library-meta">
              <strong>{def.label}</strong>
              <span title={def.description}>{def.description}</span>
            </div>
            <Button
              size="small"
              variant="secondary"
              onClick={() => onInsert(def.id, def)}
              title={`Insert @vfx ${def.id} at ${playheadMs}ms`}
            >
              + Insert
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

VfxEffectLibraryPanel.propTypes = {
  category: PropTypes.string.isRequired,
  categories: PropTypes.arrayOf(PropTypes.string).isRequired,
  effects: PropTypes.arrayOf(PropTypes.object).isRequired,
  playheadMs: PropTypes.number.isRequired,
  onChangeCategory: PropTypes.func.isRequired,
  onInsert: PropTypes.func.isRequired,
};
