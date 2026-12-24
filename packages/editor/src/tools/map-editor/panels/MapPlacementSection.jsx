import { Button, Input, InputNumber, SelectPicker } from '@pixospritz/ui';
import { FACINGS } from '../model/mapUi.js';
import { SURFACE_SNAP_PRESETS } from '../model/placementSnap.js';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';
import {
  GroupedEntityList,
  extractAssetFolder,
  groupAssetsByFolder,
} from './GroupedEntityList.jsx';

/**
 * Left-dock panel for placing and listing Sprites or 3D Objects on a map.
 * @param {Record<string, any>} props
 * @returns {JSX.Element}
 */
export function MapPlacementSection({
  editorMode,
  documentPath,
  entryName,
  map,
  selectedCell,
  setSelectedCell,
  cells,
  heights,
  attributes,
  sprites,
  setSprites,
  objects,
  selectedSprite,
  setSelectedSprite,
  selectedObject,
  setSelectedObject,
  spriteTypeInput,
  setSpriteTypeInput,
  objectTypeInput,
  setObjectTypeInput,
  objectAnimInput,
  setObjectAnimInput,
  objectAnimLoop,
  setObjectAnimLoop,
  objectAnimSpeed,
  setObjectAnimSpeed,
  spriteIdInput,
  setSpriteIdInput,
  spriteFacing,
  setSpriteFacing,
  placementSnapPreset,
  setPlacementSnapPreset,
  entityFilter,
  setEntityFilter,
  removeSprite,
  removeObject,
  availableSprites,
  availableModelAssets,
  gltfAnimationsByType,
  pushHistory,
  onCreateAsset,
  onNewNpc,
  renderPlacedItem,
}) {
  const isSprites = editorMode === 'sprites';
  const placementList = isSprites ? sprites : objects;
  const placementSelected = isSprites ? selectedSprite : selectedObject;
  const placementSetSelected = isSprites ? setSelectedSprite : setSelectedObject;
  const placementRemove = isSprites ? removeSprite : removeObject;

  const activeModel = !isSprites
    ? availableModelAssets.find(m => m.type === objectTypeInput)
    : null;
  const isGltfModel = Boolean(
    activeModel && (activeModel.format === 'gltf' || activeModel.format === 'glb')
  );
  const gltfClips = isGltfModel ? gltfAnimationsByType[activeModel.type] || [] : [];

  return (
    <div className="map-editor__panel">
      <div className="map-editor__panel-header">
        <span>{isSprites ? 'Place sprite' : 'Place object'}</span>
      </div>
      <div className="map-editor__panel-body">
        <div className="map-editor__info-banner">
          <span>
            Click an empty cell to place, or click an existing marker in the preview to inspect its
            scripts & behaviors.
          </span>
        </div>

        {isSprites && (
          <Button
            size="sm"
            variant="primary"
            onClick={async () => {
              const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
              const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
              const cz = heights[cy]?.[cx] ?? 0;
              if (onNewNpc) {
                const mapIdMatch = String(documentPath || entryName || '').match(
                  /(?:^|\/)maps\/([^/]+)\//
                );
                onNewNpc({
                  mapId: mapIdMatch?.[1] || map?.id || '',
                  x: cx,
                  y: cy,
                  z: cz,
                  initialId: spriteIdInput.trim(),
                  initialSpriteType: spriteTypeInput,
                  initialFacing: spriteFacing || 'Down',
                });
                return;
              }
              const npcId = (spriteIdInput || `npc_${sprites.length + 1}`).trim();
              const scriptPath = `scripts/${npcId}.pxs`;
              const chosenType = spriteTypeInput || availableSprites[0] || 'characters/npc';
              const newNpc = {
                id: npcId,
                type: chosenType,
                pos: [cx, cy, cz],
                facing: spriteFacing || 'Down',
                scripts: { onInteract: scriptPath },
              };
              const nextSprites = [...sprites, newNpc];
              setSprites(nextSprites);
              setSelectedSprite(nextSprites.length - 1);
              setSelectedCell({ x: cx, y: cy });
              pushHistory(cells, heights, attributes, { sprites: nextSprites });
              setSpriteIdInput('');
              if (onCreateAsset) {
                try {
                  if (!availableSprites.includes(chosenType)) {
                    await onCreateAsset(`sprites/${chosenType}.json`, { open: false });
                  }
                  await onCreateAsset(scriptPath);
                } catch {
                  /* ignore if cancelled */
                }
              }
            }}
            title="Create NPC script stub, place sprite on map, and open inspector"
          >
            + New NPC (Sprite + Script)
          </Button>
        )}

        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="placement-id">
            ID (auto-generated if blank)
          </label>
          <Input
            id="placement-id"
            value={spriteIdInput}
            onChange={v => setSpriteIdInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))}
            placeholder="e.g. avatar, chest1"
          />
        </div>

        <div className="map-editor__field">
          <label className="map-editor__label" htmlFor="placement-type">
            {isSprites ? 'Type' : 'Model / Object Asset'}
          </label>
          {!isSprites ? (
            availableModelAssets.length > 0 ? (
              <select
                id="placement-type"
                className="ps-input"
                value={objectTypeInput}
                onChange={e => {
                  const nextType = e.target.value;
                  setObjectTypeInput(nextType);
                  const clips = gltfAnimationsByType[nextType] || [];
                  setObjectAnimInput(clips[0]?.name || '');
                }}
              >
                {groupAssetsByFolder(availableModelAssets, m => m.type).map(group => (
                  <optgroup key={group.folder} label={group.folder}>
                    {group.items.map(m => (
                      <option key={m.type} value={m.type}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            ) : (
              <Input
                id="placement-type"
                value={objectTypeInput}
                onChange={v =>
                  setObjectTypeInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
                }
                placeholder="e.g. furniture/chest or models/tree"
              />
            )
          ) : availableSprites.length > 0 ? (
            <select
              id="placement-type"
              className="ps-input"
              value={spriteTypeInput}
              onChange={e => setSpriteTypeInput(e.target.value)}
            >
              {groupAssetsByFolder(availableSprites, type => type).map(group => (
                <optgroup key={group.folder} label={group.folder}>
                  {group.items.map(type => (
                    <option key={type} value={type}>
                      {type.includes('/') ? type.slice(type.lastIndexOf('/') + 1) : type}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          ) : (
            <Input
              id="placement-type"
              value={spriteTypeInput}
              onChange={v =>
                setSpriteTypeInput(typeof v === 'string' ? v : (v?.target?.value ?? ''))
              }
              placeholder="e.g. characters/male"
            />
          )}
        </div>

        {isGltfModel && (
          <div className="map-editor__divider">
            <div className="map-editor__section-title">
              <span>GLTF Animation ({gltfClips.length})</span>
            </div>
            {gltfClips.length > 0 ? (
              <>
                <div className="map-editor__field ps-mt-sm">
                  <label className="map-editor__label" htmlFor="placement-gltf-anim">
                    Default Clip
                  </label>
                  <select
                    id="placement-gltf-anim"
                    className="ps-input"
                    value={objectAnimInput}
                    onChange={e => setObjectAnimInput(e.target.value)}
                  >
                    <option value="">— None (static) —</option>
                    {gltfClips.map(c => (
                      <option key={c.index} value={c.name}>
                        {c.name}
                        {c.duration > 0 ? ` (${c.duration.toFixed(2)}s)` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="map-editor__row" style={{ alignItems: 'center', marginTop: 6 }}>
                  <label className="map-editor__toggle">
                    <input
                      type="checkbox"
                      checked={objectAnimLoop}
                      onChange={e => setObjectAnimLoop(e.target.checked)}
                    />
                    Loop
                  </label>
                  <InputNumber
                    min={0}
                    step={0.1}
                    value={objectAnimSpeed}
                    onChange={v => setObjectAnimSpeed(v)}
                    aria-label="Default GLTF animation speed"
                  />
                </div>
              </>
            ) : (
              <div className="map-editor__hint ps-mt-xs">
                No embedded animation clips in this {activeModel.format.toUpperCase()} model.
              </div>
            )}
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

        {isSprites && setPlacementSnapPreset && (
          <div className="map-editor__field">
            <label className="map-editor__label">Placement Surface Snap</label>
            <div className="map-snap-chips" role="group" aria-label="Sprite placement snap">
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

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>
              Placed {isSprites ? 'sprites' : 'objects'} ({placementList.length})
            </span>
          </div>
          <GroupedEntityList
            items={placementList}
            getGroupKey={item =>
              isSprites && isPortalSprite(item) ? 'portals' : extractAssetFolder(item.type, 'Root')
            }
            getSearchText={item => `${item.id || ''} ${item.type || ''}`}
            filterValue={entityFilter}
            onFilterChange={setEntityFilter}
            filterPlaceholder={`Filter ${editorMode}…`}
            selectedIndex={placementSelected}
            renderItem={(item, idx) =>
              renderPlacedItem(item, idx, {
                selected: placementSelected,
                swatch: isSprites ? (isPortalSprite(item) ? '#c084fc' : '#5fd38d') : '#6aa9ff',
                title: item.id,
                meta: `${item.type} · [${(item.pos || []).join(', ')}]`,
                onToggle: placementSetSelected,
                onRemove: () => placementRemove(idx),
              })
            }
          />
        </div>
      </div>
    </div>
  );
}
