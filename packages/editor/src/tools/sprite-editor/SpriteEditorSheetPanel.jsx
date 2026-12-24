/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { Button } from '@pixospritz/ui';
import { DIRECTIONS, DIRECTION_LABEL } from './spritePreviewUtils.js';

export default function SpriteEditorSheetPanel({
  spriteData,
  selectedDirection,
  setSelectedDirection,
  setSelectedFrame,
  setIsPlaying,
  openContextMenu,
  camera,
  setCamera,
  fitCamera,
  hover,
  tile,
  wrapperRef,
  canvasRef,
  panning,
  handlePointerDown,
  handlePointerUp,
  cancelPan,
  handlePointerMove,
  setHover,
  handleContextMenu,
}) {
  return (
    <section className="sprite-editor__sheet-panel" aria-label="Spritesheet">
      <div className="sprite-editor__sheet-toolbar">
        <div className="sprite-editor__dirs" role="group" aria-label="Directions">
          {DIRECTIONS.map(dir => {
            const count = spriteData.frames?.[dir]?.length || 0;
            const active = selectedDirection === dir;
            return (
              <button
                key={dir}
                type="button"
                className={`sprite-editor__dir-btn${active ? ' is-active' : ''}`}
                onClick={() => {
                  setSelectedDirection(dir);
                  setSelectedFrame(0);
                  setIsPlaying(false);
                }}
                onContextMenu={e => openContextMenu(e, { kind: 'direction', dir, count })}
                title={`${DIRECTION_LABEL[dir]} (${count} frames)`}
                aria-pressed={active}
              >
                <span>{dir}</span>
                <span className="sprite-editor__dir-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="sprite-editor__zoom" role="group" aria-label="Zoom">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setCamera(c => ({ ...c, zoom: Math.max(0.5, c.zoom - 0.5) }))}
            aria-label="Zoom out"
          >
            −
          </Button>
          <span className="sprite-editor__zoom-level">{camera.zoom.toFixed(1)}×</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setCamera(c => ({ ...c, zoom: Math.min(12, c.zoom + 0.5) }))}
            aria-label="Zoom in"
          >
            +
          </Button>
          <Button size="sm" variant="ghost" onClick={fitCamera}>
            Fit
          </Button>
        </div>
        <span className="sprite-editor__hover">
          {hover
            ? `cell (${Math.floor(hover.rawX / tile[0])}, ${Math.floor(hover.rawY / tile[1])})`
            : 'Click cell to set frame · Drag to pan · Wheel to zoom'}
        </span>
      </div>
      <div className="sprite-editor__canvas-wrap" ref={wrapperRef}>
        <canvas
          ref={canvasRef}
          className={`sprite-editor__canvas${panning ? ' is-panning' : ''}`}
          aria-label="Spritesheet. Click a cell to set the selected frame, drag to pan, scroll to zoom."
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={cancelPan}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHover(null)}
          onContextMenu={handleContextMenu}
        />
      </div>
    </section>
  );
}
