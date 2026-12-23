/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ExternalLink } from 'lucide-react';
import { Button, Input, InputNumber } from '@pixospritz/ui';
import { OBJECT_CONTACT_MODES } from '../model/placementSnap.js';

/**
 * Model/Sprite asset selector, 3D transform (scale/rotation), contact/walkable surface,
 * and GLTF animation fields for MapEntityInspector.
 */
export function MapEntityObjectFields({
  item,
  idx,
  kind,
  updateFn,
  availableModelAssets,
  gltfAnimationsByType,
  onOpenAsset,
}) {
  const matchedModel =
    kind === 'objects' ? availableModelAssets.find(m => m.type === item.type) : null;
  const openPath = matchedModel?.path || `sprites/${item.type}.json`;
  const isGltfModel =
    kind === 'objects' &&
    (matchedModel?.format === 'gltf' || matchedModel?.format === 'glb' || Boolean(item.animation));
  const modelClips = isGltfModel ? gltfAnimationsByType[item.type] || [] : [];
  const scaleArr = Array.isArray(item.scale)
    ? item.scale
    : typeof item.scale === 'number'
      ? [item.scale, item.scale, item.scale]
      : [1, 1, 1];
  const rotArr = Array.isArray(item.rotation) ? item.rotation : [0, 0, 0];

  return (
    <>
      <div className="map-editor__field">
        <label className="map-editor__label">
          {kind === 'objects' ? 'Model / Object Asset' : 'Sprite / Asset Type'}
        </label>
        <div className="map-editor__script-row">
          {kind === 'objects' && availableModelAssets.length > 0 ? (
            <select
              className="ps-input"
              aria-label="Object model asset"
              value={item.type || ''}
              onChange={e => {
                const nextType = e.target.value;
                const nextModel = availableModelAssets.find(m => m.type === nextType);
                const nextClips = gltfAnimationsByType[nextType] || [];
                const patch = {
                  type: nextType,
                  mtl: nextModel?.mtl || undefined,
                };
                if (nextModel?.format === 'gltf' || nextModel?.format === 'glb') {
                  patch.animation = nextClips[0]?.name || '';
                  if (patch.animation) {
                    patch.animationAutoplay = item.animationAutoplay !== false;
                    patch.animationLoop = item.animationLoop !== false;
                    patch.animationSpeed = item.animationSpeed ?? 1;
                  }
                } else {
                  patch.animation = undefined;
                }
                updateFn(idx, patch);
              }}
            >
              {item.type && !availableModelAssets.some(m => m.type === item.type) && (
                <option value={item.type}>{item.type}</option>
              )}
              {availableModelAssets.map(m => (
                <option key={m.type} value={m.type}>
                  {m.label}
                </option>
              ))}
            </select>
          ) : (
            <Input
              value={item.type || ''}
              onChange={v =>
                updateFn(idx, {
                  type: typeof v === 'string' ? v : (v?.target?.value ?? ''),
                })
              }
            />
          )}
          {onOpenAsset && item.type && (
            <Button
              size="sm"
              variant="ghost"
              title={`Open ${openPath}`}
              onClick={() => onOpenAsset(openPath)}
            >
              <ExternalLink size={12} />
            </Button>
          )}
        </div>
        {kind === 'objects' && (matchedModel?.format === 'obj' || item.mtl) && (
          <div className="map-editor__hint ps-mt-xs">
            Material (.mtl): <code>{item.mtl || matchedModel?.mtl || 'none'}</code>
          </div>
        )}
      </div>

      {kind === 'objects' && (
        <>
          <div className="map-editor__field">
            <label className="map-editor__label">Scale X / Y / Z</label>
            <div className="map-editor__row">
              {['X', 'Y', 'Z'].map((axis, i) => (
                <InputNumber
                  key={axis}
                  step={0.1}
                  min={0.05}
                  value={scaleArr[i] ?? 1}
                  onChange={v => {
                    const next = [...scaleArr];
                    next[i] = v;
                    updateFn(idx, { scale: next });
                  }}
                  aria-label={`${axis} scale`}
                />
              ))}
            </div>
          </div>

          <div className="map-editor__field">
            <label className="map-editor__label">Rotation X / Y / Z (°)</label>
            <div className="map-editor__row">
              {['X', 'Y', 'Z'].map((axis, i) => (
                <InputNumber
                  key={axis}
                  step={15}
                  value={rotArr[i] ?? 0}
                  onChange={v => {
                    const next = [...rotArr];
                    next[i] = v;
                    updateFn(idx, { rotation: next });
                  }}
                  aria-label={`${axis} rotation`}
                />
              ))}
            </div>
          </div>

          <div className="map-editor__divider">
            <div className="map-editor__section-title">
              <span>Contact &amp; Walkable Surface</span>
            </div>
            <div className="map-editor__field ps-mt-sm">
              <label className="map-editor__label" htmlFor="inspector-object-contact">
                Collision / Walkability Mode
              </label>
              <select
                id="inspector-object-contact"
                className="ps-input"
                value={item.contactMode || 'solid'}
                onChange={e => {
                  const nextMode = e.target.value;
                  updateFn(idx, {
                    contactMode: nextMode,
                    ...(nextMode === 'walkable_top'
                      ? {
                          surfaceOffsetZ: item.surfaceOffsetZ ?? 0,
                          underpassWalkable: item.underpassWalkable !== false,
                        }
                      : {}),
                  });
                }}
              >
                {OBJECT_CONTACT_MODES.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <div className="map-editor__hint">
                {
                  OBJECT_CONTACT_MODES.find(m => m.id === (item.contactMode || 'solid'))
                    ?.description
                }
              </div>
            </div>
            {(item.contactMode || 'solid') !== 'none' && (
              <>
                <div className="map-editor__field ps-mt-sm">
                  <label className="map-editor__label">Collision Footprint W × D × H (tiles)</label>
                  <div className="map-editor__row">
                    <InputNumber
                      min={0.1}
                      step={0.1}
                      value={item.contactFootprint?.[0] ?? 1}
                      onChange={v =>
                        updateFn(idx, {
                          contactFootprint: [
                            Math.max(0.1, Number(v) || 0.5),
                            item.contactFootprint?.[1] ?? 1,
                            ...(item.contactFootprint?.[2] != null
                              ? [item.contactFootprint[2]]
                              : []),
                          ],
                        })
                      }
                      aria-label="Collision footprint width"
                    />
                    <span className="map-editor__hint">×</span>
                    <InputNumber
                      min={0.1}
                      step={0.1}
                      value={item.contactFootprint?.[1] ?? 1}
                      onChange={v =>
                        updateFn(idx, {
                          contactFootprint: [
                            item.contactFootprint?.[0] ?? 1,
                            Math.max(0.1, Number(v) || 0.5),
                            ...(item.contactFootprint?.[2] != null
                              ? [item.contactFootprint[2]]
                              : []),
                          ],
                        })
                      }
                      aria-label="Collision footprint depth"
                    />
                    <span className="map-editor__hint">×</span>
                    <InputNumber
                      min={0.1}
                      step={0.1}
                      value={item.contactFootprint?.[2] ?? 1}
                      onChange={v =>
                        updateFn(idx, {
                          contactFootprint: [
                            item.contactFootprint?.[0] ?? 1,
                            item.contactFootprint?.[1] ?? 1,
                            Math.max(0.1, Number(v) || 0.5),
                          ],
                        })
                      }
                      aria-label="Collision footprint height"
                    />
                  </div>
                </div>
                {(item.contactMode || 'solid') === 'solid' && (
                  <div className="map-editor__field ps-mt-sm">
                    <label className="map-editor__label">
                      Step-Over Height Override (default 0.45)
                    </label>
                    <InputNumber
                      min={0}
                      max={2}
                      step={0.05}
                      value={item.stepHeight ?? 0.45}
                      onChange={v => updateFn(idx, { stepHeight: Math.max(0, Number(v) || 0) })}
                      aria-label="Object step-over height"
                    />
                  </div>
                )}
              </>
            )}
            {(item.contactMode || 'solid') === 'walkable_top' && (
              <>
                <div className="map-editor__field ps-mt-sm">
                  <label className="map-editor__label">
                    Deck Z Offset (relative to top of model)
                  </label>
                  <InputNumber
                    step={0.1}
                    value={item.surfaceOffsetZ ?? 0}
                    onChange={v => updateFn(idx, { surfaceOffsetZ: Number(v) || 0 })}
                    aria-label="Walkable surface Z offset"
                  />
                </div>
                <label className="map-editor__toggle ps-mt-sm">
                  <input
                    type="checkbox"
                    checked={item.underpassWalkable !== false}
                    onChange={e => updateFn(idx, { underpassWalkable: e.target.checked })}
                  />
                  Allow passing underneath (bridge / arch)
                </label>
              </>
            )}
          </div>
        </>
      )}

      {isGltfModel && (
        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>GLTF Animation ({modelClips.length})</span>
          </div>
          <div className="map-editor__field ps-mt-sm">
            <label className="map-editor__label" htmlFor="inspector-gltf-anim">
              Clip
            </label>
            <select
              id="inspector-gltf-anim"
              className="ps-input"
              value={item.animation || ''}
              onChange={e =>
                updateFn(idx, {
                  animation: e.target.value || undefined,
                  ...(e.target.value
                    ? {
                        animationAutoplay: item.animationAutoplay !== false,
                        animationLoop: item.animationLoop !== false,
                        animationSpeed: item.animationSpeed ?? 1,
                      }
                    : {}),
                })
              }
            >
              <option value="">— None (static) —</option>
              {item.animation && !modelClips.some(c => c.name === item.animation) && (
                <option value={item.animation}>{item.animation}</option>
              )}
              {modelClips.map(c => (
                <option key={c.index} value={c.name}>
                  {c.name}
                  {c.duration > 0 ? ` (${c.duration.toFixed(2)}s)` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="map-editor__row map-editor__row--wrap-md">
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={item.animationAutoplay !== false}
                onChange={e => updateFn(idx, { animationAutoplay: e.target.checked })}
              />
              Autoplay
            </label>
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={item.animationLoop !== false}
                onChange={e => updateFn(idx, { animationLoop: e.target.checked })}
              />
              Loop
            </label>
          </div>
          <div className="map-editor__field ps-mt-sm">
            <label className="map-editor__label">Playback Speed</label>
            <InputNumber
              min={0}
              step={0.1}
              value={item.animationSpeed ?? 1}
              onChange={v => updateFn(idx, { animationSpeed: v })}
              aria-label="GLTF animation speed"
            />
          </div>
        </div>
      )}
    </>
  );
}
