import { Input, SelectPicker } from '@pixospritz/ui';
import { FACINGS } from '../model/mapUi.js';
import {
  SURFACE_SNAP_PRESETS,
  ANIMATED_DECOR_KINDS,
  snapPresetLabel,
} from '../model/placementSnap.js';
import { GroupedEntityList, extractAssetFolder } from './GroupedEntityList.jsx';

/**
 * Left-dock panel for placing and listing Animated Tiles & Wall Decor.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export function MapAnimatedTilesSection({
  animatedTiles,
  animatedKindInput,
  setAnimatedKindInput,
  availableSprites,
  spriteTypeInput,
  setSpriteTypeInput,
  placementSnapPreset,
  setPlacementSnapPreset,
  spriteFacing,
  setSpriteFacing,
  selectedAnimatedTile,
  setSelectedAnimatedTile,
  removeAnimatedTile,
  renderPlacedItem,
}) {
  return (
    <div className="map-editor__panel">
      <div className="map-editor__panel-header">
        <span>Animated Tiles &amp; Decor</span>
        <span className="map-editor__count-badge">{animatedTiles.length}</span>
      </div>
      <div className="map-editor__panel-body">
        <div className="map-editor__info-banner">
          <span>
            Place animated floor tiles, wall torches/banners, or ambient sprites. Pick a surface
            snap to align cleanly without wall clipping.
          </span>
        </div>
        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="animated-decor-kind">
            Placement Kind
          </label>
          <select
            id="animated-decor-kind"
            className="ps-input"
            value={animatedKindInput}
            onChange={e => {
              const nextKind = e.target.value;
              setAnimatedKindInput?.(nextKind);
              const meta = ANIMATED_DECOR_KINDS.find(k => k.id === nextKind);
              if (meta?.defaultSnap && setPlacementSnapPreset) {
                setPlacementSnapPreset(meta.defaultSnap);
                const snapMeta = SURFACE_SNAP_PRESETS.find(p => p.id === meta.defaultSnap);
                if (snapMeta?.defaultFacing) setSpriteFacing(snapMeta.defaultFacing);
              }
            }}
          >
            {ANIMATED_DECOR_KINDS.map(k => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div className="map-editor__field">
          <label className="map-editor__label">Sprite / Animation Asset</label>
          {availableSprites.length > 0 ? (
            <SelectPicker
              data={availableSprites.map(type => ({ value: type, label: type }))}
              value={spriteTypeInput}
              onChange={v => setSpriteTypeInput(v)}
              cleanable={false}
              block
            />
          ) : (
            <Input
              value={spriteTypeInput}
              onChange={v =>
                setSpriteTypeInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
              }
              placeholder="e.g. effects/fire"
            />
          )}
        </div>
        {setPlacementSnapPreset && (
          <div className="map-editor__field">
            <label className="map-editor__label">Surface &amp; Wall Snap</label>
            <div className="map-snap-chips" role="group" aria-label="Animated decor snap">
              {SURFACE_SNAP_PRESETS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  className={`map-chip${placementSnapPreset === p.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setPlacementSnapPreset(p.id);
                    if (p.defaultFacing) setSpriteFacing(p.defaultFacing);
                  }}
                  title={p.description}
                >
                  {p.shortLabel}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="map-editor__field">
          <label className="map-editor__label">Facing</label>
          <SelectPicker
            data={FACINGS}
            value={spriteFacing}
            onChange={v => setSpriteFacing(v)}
            cleanable={false}
            block
          />
        </div>
        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Placed ({animatedTiles.length})</span>
          </div>
          <GroupedEntityList
            items={animatedTiles}
            getGroupKey={tile => extractAssetFolder(tile.type, tile.kind || 'tile')}
            getSearchText={tile => `${tile.id || ''} ${tile.type || ''} ${tile.kind || ''}`}
            filterPlaceholder="Filter animated…"
            emptyText="No animated tiles or decor placed yet — click the map to add one."
            selectedIndex={selectedAnimatedTile}
            renderItem={(tile, idx) =>
              renderPlacedItem(tile, idx, {
                swatch: tile.kind === 'wall_decor' ? '#38bdf8' : '#e8c65a',
                title: tile.id || tile.type,
                meta: `${snapPresetLabel(tile.snapPreset || tile.mountSurface)} · ${tile.type} · [${(tile.pos || []).join(', ')}]`,
                selected: selectedAnimatedTile,
                onToggle: next => setSelectedAnimatedTile?.(next),
                onRemove: () => removeAnimatedTile(idx),
              })
            }
          />
        </div>
      </div>
    </div>
  );
}
