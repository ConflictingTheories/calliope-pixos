/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Layer & Mode Inspector Panel
 * ---------------------------------------------------------------
 * Left-dock panel rendering all 9 map editor modes:
 * tiles, sprites, objects, portals, animatedTiles, lights,
 * attributes, triggers, and skybox.
 */
import { useMapEditorContext } from '../MapEditorContext.jsx';
import { Button, InputNumber } from '@pixospritz/ui';
import { AssetPicker } from '../../../shared/components/AssetPicker.jsx';
import { resolveScriptAssetPath } from '../../../shared/scriptPaths.js';
import { rgbToHex } from '../model/mapDocument.js';
import { ProceduralZonePanel } from './ProceduralZonePanel.jsx';
import { CellAttributesPanel } from './CellAttributesPanel.jsx';
import { MapTriggersSection } from './MapTriggersSection.jsx';
import { MapEmittersSection } from './MapEmittersSection.jsx';
import { MapPortalsSection } from './MapPortalsSection.jsx';
import { MapSkyboxSection } from './MapSkyboxSection.jsx';
import { MapPlacementSection } from './MapPlacementSection.jsx';
import { MapAnimatedTilesSection } from './MapAnimatedTilesSection.jsx';
import { PlacedEntityItem } from './PlacedEntityItem.jsx';
import { GroupedEntityList } from './GroupedEntityList.jsx';

/**
 * @param {{ editorMode: string, editorModeMachine: Record<string, any>, documentPath: string, entryName: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function MapLayerInspector(propOverrides = {}) {
  const ctx = useMapEditorContext();
  const {
    editorMode,
    editorModeMachine,
    documentPath,
    entryName,
    selectedCell,
    map,
    setMap,
    cells,
    heights,
    attributes,
    setAttributes,
    newMapWidth,
    setNewMapWidth,
    newMapHeight,
    setNewMapHeight,
    resizeMap,
    clearMap,
    onGenerateProcedural = null,
    confirm,
    toast,
    sprites,
    setSprites,
    objects,
    animatedTiles,
    lights,
    triggers,
    setTriggers,
    portalEntries,
    selectedSprite,
    setSelectedSprite,
    selectedObject,
    setSelectedObject,
    selectedAnimatedTile,
    setSelectedAnimatedTile,
    selectedLight,
    setSelectedLight,
    setSelectedCell,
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
    placementSnapPreset = 'floor_center',
    setPlacementSnapPreset,
    animatedKindInput = 'tile',
    setAnimatedKindInput,
    portalTargetMapInput,
    setPortalTargetMapInput,
    portalTargetPortalInput,
    setPortalTargetPortalInput,
    entityFilter,
    setEntityFilter,
    removeSprite,
    removeObject,
    removeAnimatedTile,
    addLight,
    removeLight,
    availableSprites,
    availableModelAssets,
    gltfAnimationsByType,
    availableScripts,
    availableTilesets,
    availableAudio,
    availableModes,
    portalsByMap,
    manifest,
    pushHistory,
    setDirty,
    onOpenAsset,
    onCreateAsset,
    onNewNpc,
    onNewPortal,
  } = { ...ctx, ...propOverrides };

  const openScriptPath = raw => {
    if (!onOpenAsset) return;
    const candidate = resolveScriptAssetPath(raw);
    if (candidate) onOpenAsset(candidate);
  };

  const renderScriptConnector = (label, value, onChange, placeholder = 'scripts/event.pxs') => (
    <AssetPicker
      label={label}
      value={value}
      onChange={onChange}
      options={availableScripts}
      placeholder={placeholder}
      onOpenAsset={onOpenAsset ? () => openScriptPath(value) : null}
      onCreateAsset={onCreateAsset}
      resolveOpenPath={resolveScriptAssetPath}
      createDefaultPath={`scripts/${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pxs`}
    />
  );

  const renderPlacedItem = (item, idx, opts) => (
    <PlacedEntityItem
      key={opts.key ?? idx}
      item={item}
      idx={idx}
      opts={opts}
      availableModelAssets={availableModelAssets}
      onOpenScript={onOpenAsset ? openScriptPath : null}
    />
  );

  const availableTargetMaps = manifest?.maps || Object.keys(portalsByMap);
  const targetPortalsForNew = portalTargetMapInput ? portalsByMap[portalTargetMapInput] || [] : [];

  return (
    <div id="map-mode-panel" role="tabpanel" aria-labelledby={`map-mode-${editorMode}`}>
      {editorMode === 'tiles' && (
        <div className="map-editor__panel map-tiles-panel">
          <div className="map-editor__panel-header">
            <span>Map Canvas &amp; Grid</span>
            <span className="map-editor__count-badge">
              {cells[0]?.length || 0}×{cells.length || 0}
            </span>
          </div>
          <div className="map-editor__panel-body map-tiles-panel__body">
            <div className="map-tiles-panel__card">
              <div className="map-tiles-panel__card-title">Grid Dimensions</div>
              <div className="map-tiles-panel__size-grid">
                <label className="map-tiles-panel__dim">
                  <span>W</span>
                  <InputNumber
                    min={1}
                    value={newMapWidth}
                    onChange={v => setNewMapWidth(Math.max(1, Math.round(v)))}
                    aria-label="Map width"
                  />
                </label>
                <span className="map-tiles-panel__times">×</span>
                <label className="map-tiles-panel__dim">
                  <span>H</span>
                  <InputNumber
                    min={1}
                    value={newMapHeight}
                    onChange={v => setNewMapHeight(Math.max(1, Math.round(v)))}
                    aria-label="Map height"
                  />
                </label>
              </div>
              <div className="map-tiles-panel__actions">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => resizeMap(newMapWidth, newMapHeight)}
                >
                  Apply Size
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    if (await confirm('Clear every tile on this map?')) clearMap();
                  }}
                >
                  Clear Tiles
                </Button>
              </div>
            </div>

            {onGenerateProcedural && (
              <ProceduralZonePanel
                width={newMapWidth}
                height={newMapHeight}
                onGenerate={onGenerateProcedural}
                confirm={confirm}
              />
            )}
          </div>
        </div>
      )}

      {(editorMode === 'sprites' || editorMode === 'objects') && (
        <MapPlacementSection
          editorMode={editorMode}
          documentPath={documentPath}
          entryName={entryName}
          map={map}
          selectedCell={selectedCell}
          setSelectedCell={setSelectedCell}
          cells={cells}
          heights={heights}
          attributes={attributes}
          sprites={sprites}
          setSprites={setSprites}
          objects={objects}
          selectedSprite={selectedSprite}
          setSelectedSprite={setSelectedSprite}
          selectedObject={selectedObject}
          setSelectedObject={setSelectedObject}
          spriteTypeInput={spriteTypeInput}
          setSpriteTypeInput={setSpriteTypeInput}
          objectTypeInput={objectTypeInput}
          setObjectTypeInput={setObjectTypeInput}
          objectAnimInput={objectAnimInput}
          setObjectAnimInput={setObjectAnimInput}
          objectAnimLoop={objectAnimLoop}
          setObjectAnimLoop={setObjectAnimLoop}
          objectAnimSpeed={objectAnimSpeed}
          setObjectAnimSpeed={setObjectAnimSpeed}
          spriteIdInput={spriteIdInput}
          setSpriteIdInput={setSpriteIdInput}
          spriteFacing={spriteFacing}
          setSpriteFacing={setSpriteFacing}
          placementSnapPreset={placementSnapPreset}
          setPlacementSnapPreset={setPlacementSnapPreset}
          entityFilter={entityFilter}
          setEntityFilter={setEntityFilter}
          removeSprite={removeSprite}
          removeObject={removeObject}
          availableSprites={availableSprites}
          availableModelAssets={availableModelAssets}
          gltfAnimationsByType={gltfAnimationsByType}
          pushHistory={pushHistory}
          onCreateAsset={onCreateAsset}
          onNewNpc={onNewNpc}
          renderPlacedItem={renderPlacedItem}
        />
      )}

      {editorMode === 'portals' && (
        <MapPortalsSection
          portalEntries={portalEntries}
          onNewPortal={onNewPortal}
          selectedCell={selectedCell}
          cells={cells}
          heights={heights}
          documentPath={documentPath}
          entryName={entryName}
          map={map}
          spriteIdInput={spriteIdInput}
          setSpriteIdInput={setSpriteIdInput}
          portalTargetMapInput={portalTargetMapInput}
          setPortalTargetMapInput={setPortalTargetMapInput}
          portalTargetPortalInput={portalTargetPortalInput}
          setPortalTargetPortalInput={setPortalTargetPortalInput}
          availableTargetMaps={availableTargetMaps}
          targetPortalsForNew={targetPortalsForNew}
          placementSnapPreset={placementSnapPreset}
          setPlacementSnapPreset={setPlacementSnapPreset}
          setSpriteFacing={setSpriteFacing}
          selectedSprite={selectedSprite}
          setSelectedSprite={setSelectedSprite}
          removeSprite={removeSprite}
          renderPlacedItem={renderPlacedItem}
          portalsByMap={portalsByMap}
          onOpenAsset={onOpenAsset}
        />
      )}

      {editorMode === 'animatedTiles' && (
        <MapAnimatedTilesSection
          animatedTiles={animatedTiles}
          animatedKindInput={animatedKindInput}
          setAnimatedKindInput={setAnimatedKindInput}
          availableSprites={availableSprites}
          spriteTypeInput={spriteTypeInput}
          setSpriteTypeInput={setSpriteTypeInput}
          placementSnapPreset={placementSnapPreset}
          setPlacementSnapPreset={setPlacementSnapPreset}
          spriteFacing={spriteFacing}
          setSpriteFacing={setSpriteFacing}
          selectedAnimatedTile={selectedAnimatedTile}
          setSelectedAnimatedTile={setSelectedAnimatedTile}
          removeAnimatedTile={removeAnimatedTile}
          renderPlacedItem={renderPlacedItem}
        />
      )}

      {editorMode === 'lights' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>Lights ({lights.length})</span>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const cx = Math.floor((cells[0]?.length || 0) / 2);
                const cy = Math.floor(cells.length / 2);
                addLight(cx, cy);
              }}
            >
              + Center
            </Button>
          </div>
          <div className="map-editor__panel-body">
            <GroupedEntityList
              items={lights}
              getGroupKey={light => (light.enabled === false ? 'Disabled' : 'Active')}
              getSearchText={light => `${light.id || ''} ${(light.pos || []).join(',')}`}
              filterPlaceholder="Filter lights…"
              emptyText="No lights yet."
              selectedIndex={selectedLight}
              renderItem={(light, idx) =>
                renderPlacedItem(light, idx, {
                  swatch: rgbToHex(light.color),
                  title: light.id,
                  meta: `[${(light.pos || []).join(', ')}] · intensity ${light.density ?? 1}${light.enabled === false ? ' · off' : ''}`,
                  selected: selectedLight,
                  onToggle: setSelectedLight,
                  onRemove: () => removeLight(idx),
                })
              }
            />
          </div>
        </div>
      )}

      {editorMode === 'emitters' && (
        <div className="map-editor__panel">
          <div className="map-editor__panel-header">
            <span>
              Particle Emitters ({Array.isArray(map?.emitters) ? map.emitters.length : 0})
            </span>
          </div>
          <div className="map-editor__panel-body">
            <div className="map-editor__info-banner">
              <span>
                Place looping ambient particle emitters (petals, fireflies, embers, snow, or custom
                .pxfx effects) on any cell in your diorama.
              </span>
            </div>
            <MapEmittersSection
              map={map}
              setMap={setMap}
              cells={cells}
              heights={heights}
              selectedCell={selectedCell}
              setDirty={setDirty}
            />
          </div>
        </div>
      )}

      {editorMode === 'attributes' && (
        <CellAttributesPanel
          cells={cells}
          heights={heights}
          attributes={attributes}
          setAttributes={setAttributes}
          selectedCell={selectedCell}
          setSelectedCell={setSelectedCell}
          pushHistory={pushHistory}
          toast={toast}
        />
      )}

      {editorMode === 'triggers' && (
        <MapTriggersSection
          map={map}
          setMap={setMap}
          cells={cells}
          heights={heights}
          attributes={attributes}
          selectedCell={selectedCell}
          sprites={sprites}
          objects={objects}
          triggers={triggers}
          setTriggers={setTriggers}
          editorModeMachine={editorModeMachine}
          setSelectedSprite={setSelectedSprite}
          setSelectedObject={setSelectedObject}
          pushHistory={pushHistory}
          setDirty={setDirty}
          openScriptPath={openScriptPath}
          renderScriptConnector={renderScriptConnector}
        />
      )}

      {editorMode === 'skybox' && (
        <MapSkyboxSection
          map={map}
          setMap={setMap}
          cells={cells}
          heights={heights}
          selectedCell={selectedCell}
          setDirty={setDirty}
          availableShaders={ctx?.availableShaders}
          availableTilesets={availableTilesets}
          availableModes={availableModes}
          availableAudio={availableAudio}
          editorModeMachine={editorModeMachine}
          onOpenAsset={onOpenAsset}
        />
      )}
    </div>
  );
}
