import { useMemo, useState } from 'react';
import { Code2, Plus, Search } from 'lucide-react';
import { Button } from '@pixospritz/ui';

/**
 * Filterable, searchable grid of all built-in PixoFX (.pxfx) pixel VFX effects
 * that can be inserted at the playhead or opened directly in the PixoFX Workshop.
 * @param {{
 *   category: string,
 *   categories: Array<string>,
 *   effects: Array<Record<string, any>>,
 *   playheadMs: number,
 *   onChangeCategory: Function,
 *   onInsert: Function,
 *   onEditPxfx?: Function,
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
  onEditPxfx = null,
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return effects;
    return effects.filter(
      fx =>
        String(fx.label || '')
          .toLowerCase()
          .includes(q) ||
        String(fx.id || '')
          .toLowerCase()
          .includes(q) ||
        String(fx.description || '')
          .toLowerCase()
          .includes(q)
    );
  }, [effects, query]);

  return (
    <div className="vfx-skill-editor__library" aria-label="Effect library">
      <div className="vfx-skill-editor__library-head">
        <span className="vfx-skill-editor__subbar-label">
          Effect Library ({filtered.length} PixoFX)
        </span>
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
        <div className="vfx-skill-editor__library-search">
          <Search size={12} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search effect library"
            placeholder="Filter effects…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="ps-input"
          />
        </div>
      </div>
      <div className="vfx-skill-editor__library-grid">
        {filtered.map(def => {
          const swatches = def.palette || def.overrides?.palette || [];
          return (
            <div key={def.id} className="vfx-skill-editor__library-card">
              <div className="vfx-skill-editor__library-swatches">
                {swatches.slice(0, 4).map((hex, i) => (
                  <span
                    key={`${def.id}-sw-${i}`}
                    className="vfx-skill-editor__library-swatch"
                    style={{ background: hex }}
                  />
                ))}
              </div>
              <div className="vfx-skill-editor__library-meta">
                <strong>{def.label}</strong>
                <span title={def.description}>{def.description || def.id}</span>
              </div>
              <div className="vfx-skill-editor__library-btns">
                {onEditPxfx && def.hasPxfxSource !== false && (
                  <Button
                    size="small"
                    variant="ghost"
                    onClick={() => onEditPxfx(def.id)}
                    title={`Inspect & edit ${def.id} in PixoFX (.pxfx) Workshop`}
                  >
                    <Code2 size={11} /> .pxfx
                  </Button>
                )}
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => onInsert(def.id, def)}
                  title={`Insert @vfx ${def.id} at ${playheadMs}ms`}
                >
                  <Plus size={11} /> Insert
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
