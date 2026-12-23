/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ExternalLink } from 'lucide-react';
import { Button, InputNumber, SelectPicker } from '@pixospritz/ui';
import { FACINGS } from '../model/mapUi.js';

/**
 * Portal destination & transition inspector fields for MapEntityInspector.
 */
export function MapEntityPortalFields({
  item,
  idx,
  updateFn,
  targetMap,
  targetPortals,
  availableMaps,
  onOpenAsset,
}) {
  return (
    <div className="map-editor__divider">
      <div className="map-editor__section-title">
        <span>Portal Destination &amp; Transition</span>
      </div>
      <div className="map-editor__field ps-mt-md">
        <label className="map-editor__label">Target Map</label>
        <div className="map-editor__script-row">
          <select
            className="ps-input"
            value={targetMap}
            onChange={e =>
              updateFn(idx, {
                zones: e.target.value ? [e.target.value] : [],
                targetPortal: null,
              })
            }
          >
            <option value="">— Unlinked —</option>
            {availableMaps.map(m => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {onOpenAsset && targetMap && (
            <Button
              size="sm"
              variant="ghost"
              title={`Open maps/${targetMap}/map.json`}
              onClick={() => onOpenAsset(`maps/${targetMap}/map.json`)}
            >
              <ExternalLink size={12} />
            </Button>
          )}
        </div>
      </div>
      {targetMap && (
        <div className="map-editor__field ps-mt-md">
          <label className="map-editor__label">Target Portal</label>
          <select
            className="ps-input"
            value={item.targetPortal || ''}
            onChange={e => updateFn(idx, { targetPortal: e.target.value || null })}
          >
            <option value="">— Default spawn —</option>
            {targetPortals.map(p => (
              <option key={p.id} value={p.id}>
                {p.id} ({p.x}, {p.y})
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="map-editor__field ps-mt-md">
        <label className="map-editor__label">Transition Effect &amp; Duration (ms)</label>
        <div className="map-editor__row">
          <select
            className="ps-input"
            aria-label="Transition effect"
            value={item.transition?.effect || 'fade'}
            onChange={e =>
              updateFn(idx, {
                transition: {
                  ...(item.transition || {}),
                  effect: e.target.value,
                  duration: item.transition?.duration ?? 450,
                },
              })
            }
          >
            <option value="fade">Fade</option>
            <option value="cross">Crossfade</option>
            <option value="swirl">Swirl</option>
            <option value="wipe">Wipe</option>
            <option value="none">Instant (None)</option>
          </select>
          <InputNumber
            min={0}
            max={5000}
            step={50}
            value={item.transition?.duration ?? 450}
            onChange={v =>
              updateFn(idx, {
                transition: {
                  ...(item.transition || {}),
                  effect: item.transition?.effect || 'fade',
                  duration: Math.max(0, Number(v) || 0),
                },
              })
            }
            aria-label="Transition duration ms"
          />
        </div>
      </div>
      <div className="map-editor__field ps-mt-md">
        <label className="map-editor__label">Arrival Facing</label>
        <SelectPicker
          data={FACINGS}
          value={item.targetFacing || 'Down'}
          onChange={v => updateFn(idx, { targetFacing: v })}
          cleanable={false}
          block
        />
      </div>
    </div>
  );
}
