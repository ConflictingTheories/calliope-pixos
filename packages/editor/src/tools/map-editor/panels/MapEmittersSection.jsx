/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Particle Emitters Section
 * ---------------------------------------------------------------
 * Looping ambient particle emitters editor extracted from
 * MapLayerInspector.jsx.
 */

import PropTypes from 'prop-types';
import { Button, InputNumber } from '@pixospritz/ui';
import VfxPicker from '../../../shared/components/VfxPicker.jsx';

/**
 * Renders the looping ambient particle emitters section for a map.
 * @param {Object} props
 * @returns {JSX.Element}
 */
export function MapEmittersSection({ map, setMap, cells, heights, selectedCell, setDirty }) {
  const emitters = Array.isArray(map?.emitters) ? map.emitters : [];

  return (
    <div className="map-editor__divider">
      <div className="map-editor__section-title">
        <span>Particle Emitters ({emitters.length})</span>
        <Button
          size="sm"
          appearance="ghost"
          onClick={() => {
            const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
            const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
            const cz = (heights[cy]?.[cx] ?? 0) + 1;
            const nextEmitter = {
              id: `emitter_${Date.now()}`,
              preset: 'petals',
              position: [cx, cy, cz],
              pos: [cx, cy, cz],
              rate: 4,
              radius: 6,
            };
            setMap(prev => ({
              ...(prev || {}),
              emitters: [...(prev?.emitters || []), nextEmitter],
            }));
            setDirty(true);
          }}
        >
          + Add
        </Button>
      </div>
      <div className="map-editor__scroll-list">
        {emitters.map((em, idx) => {
          const pos = Array.isArray(em.position)
            ? em.position
            : Array.isArray(em.pos)
              ? em.pos
              : [0, 0, 1];
          const updateEm = patch => {
            const next = emitters.map((it, i) => (i === idx ? { ...it, ...patch } : it));
            setMap(prev => ({ ...(prev || {}), emitters: next }));
            setDirty(true);
          };
          return (
            <div key={em.id || idx} className="map-editor__item-editor">
              <div className="map-editor__stack-sm">
                <VfxPicker
                  value={em.preset || 'petals'}
                  onChange={val => updateEm({ preset: val || 'petals' })}
                />
                <div className="map-editor__row map-editor__row--center">
                  <span className="map-editor__micro-label">XYZ</span>
                  {[0, 1, 2].map(axis => (
                    <InputNumber
                      key={axis}
                      step={0.5}
                      value={pos[axis] ?? 0}
                      onChange={v => {
                        const nextPos = [...pos];
                        nextPos[axis] = Number(v) || 0;
                        updateEm({ position: nextPos, pos: nextPos });
                      }}
                      aria-label={`Emitter ${['X', 'Y', 'Z'][axis]}`}
                    />
                  ))}
                  {selectedCell && (
                    <Button
                      size="xs"
                      appearance="ghost"
                      title={`Move emitter to selected cell (${selectedCell.x}, ${selectedCell.y})`}
                      onClick={() => {
                        const cz = (heights[selectedCell.y]?.[selectedCell.x] ?? 0) + 1;
                        const nextPos = [selectedCell.x, selectedCell.y, cz];
                        updateEm({ position: nextPos, pos: nextPos });
                      }}
                    >
                      Cell
                    </Button>
                  )}
                </div>
                <div className="map-editor__row map-editor__row--center">
                  <span className="map-editor__micro-label">Rate</span>
                  <InputNumber
                    min={1}
                    max={60}
                    value={em.rate ?? 4}
                    onChange={v => updateEm({ rate: Number(v) || 1 })}
                    aria-label="Emitter rate"
                  />
                  <span className="map-editor__micro-label">Radius</span>
                  <InputNumber
                    min={0}
                    max={30}
                    step={0.5}
                    value={em.radius ?? 6}
                    onChange={v => updateEm({ radius: Number(v) || 0 })}
                    aria-label="Emitter radius"
                  />
                  <Button
                    size="sm"
                    appearance="primary"
                    color="red"
                    onClick={() => {
                      const next = emitters.filter((_, i) => i !== idx);
                      setMap(prev => ({ ...(prev || {}), emitters: next }));
                      setDirty(true);
                    }}
                  >
                    ×
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

MapEmittersSection.propTypes = {
  map: PropTypes.object,
  setMap: PropTypes.func.isRequired,
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  selectedCell: PropTypes.object,
  setDirty: PropTypes.func.isRequired,
};
