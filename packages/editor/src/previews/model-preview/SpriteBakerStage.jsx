import { Camera, Pause, Play, Upload } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { SpriteBakerBlenderPanel } from './SpriteBakerPanels.jsx';

export function SpriteBakerStage({
  activeTab,
  setActiveTab,
  blenderCmd,
  sheetSummary,
  cellWidth,
  cellHeight,
  parsedAsset,
  canvasRef,
  modelName,
  spriteId,
  availableClips,
  previewPlaying,
  setPreviewPlaying,
  previewClip,
  setPreviewClip,
  loadError,
  modelFileRef,
  bakedDataUrl,
  bakedCanvas,
  bakedJson,
  bakedLayerResults,
  onCopyBlenderCmd,
}) {
  return (
    <main className="sprite-baker__stage">
      {activeTab === 'blender' && (
        <SpriteBakerBlenderPanel
          blenderCmd={blenderCmd}
          sheetSummary={sheetSummary}
          cellWidth={cellWidth}
          cellHeight={cellHeight}
          onCopy={onCopyBlenderCmd}
          onSwitchToImport={() => setActiveTab('import')}
        />
      )}
      <div className={`sprite-baker__stage-contents${activeTab === 'blender' ? ' is-hidden' : ''}`}>
        <div className="sprite-baker__viewport ps-rel">
          {parsedAsset ? (
            <>
              <canvas
                ref={canvasRef}
                className="sprite-baker__canvas"
                aria-label={`3D preview of ${modelName || spriteId}`}
              />
              <div className="sprite-baker__hud">
                <div className="sprite-baker__hud-controls">
                  {availableClips.length > 0 && (
                    <>
                      <Button size="xs" variant="ghost" onClick={() => setPreviewPlaying(p => !p)}>
                        {previewPlaying ? <Pause size={12} /> : <Play size={12} />}
                      </Button>
                      <select
                        className="ps-input sprite-baker__clip-select"
                        aria-label="Preview animation clip"
                        value={previewClip}
                        onChange={e => setPreviewClip(e.target.value)}
                      >
                        {availableClips.map(c => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
                <span className="sprite-baker__hud-hint">
                  Drag to orbit · Scroll to zoom · WebGL2 Offline
                </span>
              </div>
            </>
          ) : (
            <div className="sprite-baker__empty">
              <Camera size={32} opacity={0.45} />
              <strong>Load a 3D Character (.glb / .gltf)</strong>
              <span>
                Drop or select any rigged 3D character (e.g. Kenney Mini Characters GLB +
                colormap.png) to preview and bake offline into an 2.5HD sprite sheet.
              </span>
              {loadError && <span className="sprite-baker__error">{loadError}</span>}
              <Button variant="primary" size="sm" onClick={() => modelFileRef.current?.click()}>
                <Upload size={13} /> Choose 3D Model
              </Button>
            </div>
          )}
        </div>

        {bakedDataUrl && (
          <section className="sprite-baker__result" aria-label="Baked sprite sheet preview">
            <div className="sprite-baker__result-header">
              <strong>
                Baked Sheet · {bakedCanvas?.width}×{bakedCanvas?.height}px ({sheetSummary.dirs} dirs
                × {sheetSummary.cols} frames)
              </strong>
              <span>
                {cellWidth}×{cellHeight}px cells · actions:{' '}
                {Object.keys(bakedJson?.actions || bakedJson?.animations || {}).join(', ')}
              </span>
            </div>
            <div className="sprite-baker__result-canvas px-checkerboard">
              <img
                src={bakedDataUrl}
                alt={`Baked sprite sheet for ${spriteId}`}
                className="sprite-baker__pixelated"
              />
            </div>
            {bakedLayerResults.length > 1 && (
              <div className="sprite-baker__layer-strip">
                {bakedLayerResults.map(layer => (
                  <div key={`${layer.slot}-${layer.id}`} className="sprite-baker__layer-thumb">
                    <span>
                      {layer.slot}: {layer.id}
                    </span>
                    <img
                      src={layer.dataUrl}
                      alt={`Layer ${layer.slot}`}
                      className="sprite-baker__pixelated"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
