import { Button } from '@pixospritz/ui';

function formatStatSummary(stats) {
  if (!stats || typeof stats !== 'object') return '';
  return Object.entries(stats)
    .filter(([, v]) => typeof v === 'number' && v !== 0)
    .map(([k, v]) => `${k} ${v > 0 ? `+${v}` : v}`)
    .join(', ');
}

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
    <div className="char-pane">
      <section className="char-section">
        <div className="char-section__head">
          <h4>Equipped Gear</h4>
          <div className="char-row">
            <button type="button" className="char-text-btn" onClick={() => setViewMode('schema')}>
              Edit Slots
            </button>
            {onOpenAsset && (
              <>
                <button
                  type="button"
                  className="char-text-btn"
                  onClick={() => onOpenAsset('data/items.json')}
                >
                  Items DB ({itemsCatalog.length})
                </button>
                <button
                  type="button"
                  className="char-text-btn"
                  onClick={() => onOpenAsset('data/outfits.json')}
                >
                  Outfits DB
                </button>
              </>
            )}
          </div>
        </div>

        <div className="char-list">
          {(schema.equipmentSlots || []).map(slotDef => {
            const equippedRaw = charData.equipment?.[slotDef.id];
            const equippedId =
              typeof equippedRaw === 'string' ? equippedRaw : equippedRaw?.id || '';
            const equippedItem = itemsCatalog.find(it => it.id === equippedId);
            const statSummary = formatStatSummary(equippedItem?.stats);
            return (
              <div key={slotDef.id} className="char-equip-row">
                <div className="char-layer-meta">
                  <strong>{slotDef.label || slotDef.id}</strong>
                  <span>{statSummary || slotDef.visualSlot || slotDef.id}</span>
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
          <div className="char-row">
            <p className="char-hint">
              Add equippable items in <code>data/items.json</code> to equip them here.
            </p>
            {onOpenAsset && (
              <Button
                size="small"
                variant="secondary"
                onClick={() => onOpenAsset('data/items.json')}
              >
                Open Items DB
              </Button>
            )}
          </div>
        )}
      </section>

      <section className="char-section char-section--last">
        <h4>Starting Inventory</h4>
        <select
          className="ps-input char-select-compact"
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

        <div className="char-chips">
          {(charData.inventory || []).map((entry, idx) => {
            const id = typeof entry === 'string' ? entry : entry.id;
            const qty = typeof entry === 'object' ? (entry.quantity ?? 1) : 1;
            const itemDef = itemsCatalog.find(it => it.id === id);
            return (
              <span key={`${id}-${idx}`} className="char-chip">
                {itemDef?.name || id} ×{qty}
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
