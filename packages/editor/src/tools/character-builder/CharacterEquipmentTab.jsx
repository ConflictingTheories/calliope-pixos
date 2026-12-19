import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui';

export function CharacterEquipmentTab({
  charData,
  schema,
  itemsCatalog,
  handleEquipSlot,
  mutateChar,
  setViewMode,
  onOpenAsset,
}) {
  return (
    <div className="char-builder__section-stack">
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Equipped Gear (Live Stat &amp; Visual Sync)</h3>
          <div className="char-builder__row">
            <Button size="small" variant="ghost" onClick={() => setViewMode('schema')}>
              Edit Slots
            </Button>
            {onOpenAsset && (
              <>
                <Button size="small" variant="ghost" onClick={() => onOpenAsset('data/items.json')}>
                  Items DB
                </Button>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => onOpenAsset('data/outfits.json')}
                >
                  Outfits DB
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="char-builder__layers-list">
          {(schema.equipmentSlots || []).map(slotDef => {
            const equippedRaw = charData.equipment?.[slotDef.id];
            const equippedId =
              typeof equippedRaw === 'string' ? equippedRaw : equippedRaw?.id || '';
            return (
              <div key={slotDef.id} className="char-builder__equip-row">
                <div>
                  <strong>{slotDef.label || slotDef.id}</strong>
                  <div className="char-builder__hint">
                    Visual slot: <code>{slotDef.visualSlot || slotDef.id}</code>
                  </div>
                </div>
                <select
                  className="ps-input"
                  aria-label={`Equipment for ${slotDef.id}`}
                  value={equippedId}
                  onChange={e => handleEquipSlot(slotDef.id, e.target.value)}
                >
                  <option value="">(Empty)</option>
                  {itemsCatalog.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name || item.id} ({item.category || 'item'})
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
        {itemsCatalog.length === 0 && (
          <p className="char-builder__hint">
            Add items with <code>equipSlot</code> &amp; <code>overlayLayer</code> in{' '}
            <code>data/items.json</code> via the Game Database Editor to equip them here.
          </p>
        )}
      </section>

      <section className="char-builder__card">
        <h3>Starting Inventory</h3>
        <div className="char-builder__row">
          <select
            className="ps-input"
            aria-label="Add item to starting inventory"
            defaultValue=""
            onChange={e => {
              const val = e.target.value;
              if (!val) return;
              mutateChar(prev => ({
                ...prev,
                inventory: [...(prev.inventory || []), { id: val, quantity: 1 }],
              }));
              e.target.value = '';
            }}
          >
            <option value="">+ Add item from catalog…</option>
            {itemsCatalog.map(item => (
              <option key={item.id} value={item.id}>
                {item.name || item.id}
              </option>
            ))}
          </select>
        </div>
        <div className="char-builder__chips">
          {(charData.inventory || []).map((entry, idx) => {
            const id = typeof entry === 'string' ? entry : entry.id;
            const qty = typeof entry === 'object' ? (entry.quantity ?? 1) : 1;
            return (
              <span key={`${id}-${idx}`} className="char-builder__chip">
                {id} ×{qty}
                <button
                  type="button"
                  onClick={() =>
                    mutateChar(prev => ({
                      ...prev,
                      inventory: (prev.inventory || []).filter((_, i) => i !== idx),
                    }))
                  }
                  aria-label={`Remove ${id}`}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      </section>
    </div>
  );
}

CharacterEquipmentTab.propTypes = {
  charData: PropTypes.object.isRequired,
  schema: PropTypes.object.isRequired,
  itemsCatalog: PropTypes.array.isRequired,
  handleEquipSlot: PropTypes.func.isRequired,
  mutateChar: PropTypes.func.isRequired,
  setViewMode: PropTypes.func.isRequired,
  onOpenAsset: PropTypes.func,
};
