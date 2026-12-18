/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Logic & Triggers Section
 * ---------------------------------------------------------------
 * Extracted from MapLayerInspector.jsx: map-level scripts, wired
 * entity triggers, spatial trigger volumes, and declarative VFX hooks.
 */

import PropTypes from 'prop-types';
import { Button, Input, InputNumber } from '@pixospritz/ui';
import VfxPicker from '../../../shared/components/VfxPicker.jsx';
import { setEditorMode } from '../mapEditorMachines.js';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';

/**
 * Renders the map logic, trigger volumes, and VFX hooks panel.
 * @param {Object} props
 * @returns {JSX.Element}
 */
export function MapTriggersSection({
  map,
  setMap,
  cells,
  heights,
  attributes,
  selectedCell,
  sprites,
  objects,
  triggers,
  setTriggers,
  editorModeMachine,
  setSelectedSprite,
  setSelectedObject,
  pushHistory,
  setDirty,
  openScriptPath,
  renderScriptConnector,
}) {
  const wired = [];
  sprites.forEach((s, idx) => {
    const links = [];
    if (s.selectTrigger) links.push({ hook: 'selectTrigger', path: s.selectTrigger });
    if (s.onStep) links.push({ hook: 'onStep', path: s.onStep });
    if (s.cutscene) links.push({ hook: 'cutscene', path: s.cutscene });
    if (s.scripts && typeof s.scripts === 'object') {
      for (const [k, v] of Object.entries(s.scripts)) {
        if (v) links.push({ hook: k, path: v });
      }
    }
    if (links.length > 0) {
      wired.push({
        kind: isPortalSprite(s) ? 'portals' : 'sprites',
        index: idx,
        id: s.id,
        links,
      });
    }
  });
  objects.forEach((o, idx) => {
    const links = [];
    if (o.selectTrigger) links.push({ hook: 'selectTrigger', path: o.selectTrigger });
    if (o.cutscene) links.push({ hook: 'cutscene', path: o.cutscene });
    if (o.scripts && typeof o.scripts === 'object') {
      for (const [k, v] of Object.entries(o.scripts)) {
        if (v) links.push({ hook: k, path: v });
      }
    }
    if (links.length > 0) {
      wired.push({ kind: 'objects', index: idx, id: o.id, links });
    }
  });

  const selectWiredEntry = entry => {
    if (entry.kind === 'objects') {
      setSelectedObject(entry.index);
      setSelectedSprite(null);
      setEditorMode(editorModeMachine, 'objects');
    } else {
      setSelectedSprite(entry.index);
      setSelectedObject(null);
      setEditorMode(editorModeMachine, entry.kind);
    }
  };

  return (
    <div className="map-editor__panel">
      <div className="map-editor__panel-header">
        <span>Map logic</span>
        <Button
          size="sm"
          appearance="primary"
          onClick={() => {
            const newScript = { id: `script-${Date.now()}`, trigger: '' };
            const next = { ...triggers, scripts: [...triggers.scripts, newScript] };
            setTriggers(next);
            pushHistory(cells, heights, attributes, { triggers: next });
          }}
        >
          Add script
        </Button>
      </div>
      <div className="map-editor__panel-body">
        {renderScriptConnector(
          'Select trigger (tile click)',
          triggers.selectTrigger,
          val => {
            setTriggers({ ...triggers, selectTrigger: val });
            setDirty(true);
          },
          'e.g. tile/select_test'
        )}
        {renderScriptConnector(
          'On Load Script (map.onLoad)',
          typeof map?.onLoad === 'string' ? map.onLoad : '',
          val => {
            setMap(prev => ({ ...(prev || {}), onLoad: val || undefined }));
            setDirty(true);
          },
          'e.g. triggers/zone_intro'
        )}

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Scripts on load ({triggers.scripts.length})</span>
          </div>
          <div className="map-editor__scroll-list">
            {triggers.scripts.map((script, idx) => (
              <div key={script.id || idx} className="map-editor__item-editor">
                <div className="map-editor__field">
                  <label className="map-editor__label">ID</label>
                  <Input
                    value={script.id}
                    onChange={v => {
                      const nextId = typeof v === 'string' ? v : (v?.target?.value ?? '');
                      const newScripts = triggers.scripts.map((s, i) =>
                        i === idx ? { ...s, id: nextId } : s
                      );
                      setTriggers({ ...triggers, scripts: newScripts });
                      setDirty(true);
                    }}
                  />
                </div>
                {renderScriptConnector(
                  'Trigger',
                  script.trigger,
                  val => {
                    const newScripts = triggers.scripts.map((s, i) =>
                      i === idx ? { ...s, trigger: val } : s
                    );
                    setTriggers({ ...triggers, scripts: newScripts });
                    setDirty(true);
                  },
                  'e.g. zone/room_clear_path'
                )}
                <Button
                  size="sm"
                  appearance="primary"
                  color="red"
                  onClick={() => {
                    const next = {
                      ...triggers,
                      scripts: triggers.scripts.filter((_, i) => i !== idx),
                    };
                    setTriggers(next);
                    pushHistory(cells, heights, attributes, { triggers: next });
                  }}
                >
                  Remove
                </Button>
              </div>
            ))}
            {triggers.scripts.length === 0 && (
              <div className="map-editor__hint">No scripts configured.</div>
            )}
          </div>
        </div>

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Wired Entity Triggers ({wired.length})</span>
          </div>
          <div className="map-editor__scroll-list map-editor__mt-sm">
            {wired.map(entry => (
              <div
                key={`${entry.kind}:${entry.id}:${entry.index}`}
                className="map-editor__item"
                role="button"
                tabIndex={0}
                onClick={() => selectWiredEntry(entry)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectWiredEntry(entry);
                  }
                }}
              >
                <span className={`map-editor__swatch map-editor__swatch--${entry.kind}`} />
                <span className="map-editor__item-main">
                  <span className="map-editor__list-item-title">{entry.id}</span>
                  <div className="map-editor__chips">
                    {entry.links.map((lk, i) => (
                      <span
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.currentTarget.click();
                          }
                        }}
                        key={i}
                        className="map-editor__conn-chip"
                        title={`Open ${lk.path}`}
                        onClick={e => {
                          e.stopPropagation();
                          openScriptPath(lk.path);
                        }}
                      >
                        ⚡ {lk.hook}: {lk.path}
                      </span>
                    ))}
                  </div>
                </span>
              </div>
            ))}
            {wired.length === 0 && (
              <div className="map-editor__hint">
                No sprite, portal, or object triggers wired yet. Select any entity to attach scripts
                or cutscenes.
              </div>
            )}
          </div>
        </div>

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Spatial Trigger Volumes ({(map?.triggerVolumes || []).length})</span>
            <Button
              size="sm"
              appearance="ghost"
              onClick={() => {
                const cx = selectedCell?.x ?? Math.floor((cells[0]?.length || 10) / 2);
                const cy = selectedCell?.y ?? Math.floor((cells.length || 10) / 2);
                const cz = heights[cy]?.[cx] ?? 0;
                const nextVol = {
                  id: `volume_${Date.now()}`,
                  shape: 'aabb',
                  min: [cx, cy, cz],
                  max: [cx + 2, cy + 2, cz + 2],
                  onEnter: '',
                  onExit: '',
                  onlyAvatar: true,
                };
                setMap(prev => ({
                  ...(prev || {}),
                  triggerVolumes: [...(prev?.triggerVolumes || []), nextVol],
                }));
                setDirty(true);
              }}
            >
              + Add
            </Button>
          </div>
          <div className="map-editor__scroll-list map-editor__mt-sm">
            {(map?.triggerVolumes || []).map((vol, idx) => {
              const shape = vol.shape === 'cylinder' ? 'cylinder' : 'aabb';
              const min = Array.isArray(vol.min) ? vol.min : [0, 0, 0];
              const max = Array.isArray(vol.max) ? vol.max : [2, 2, 2];
              const center = Array.isArray(vol.center)
                ? vol.center
                : [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2] ?? 0];
              const updateVol = patch => {
                const next = (map.triggerVolumes || []).map((it, i) =>
                  i === idx ? { ...it, ...patch } : it
                );
                setMap(prev => ({ ...(prev || {}), triggerVolumes: next }));
                setDirty(true);
              };
              return (
                <div key={vol.id || idx} className="map-editor__item-editor">
                  <div className="map-editor__field">
                    <label className="map-editor__label">Volume ID</label>
                    <Input
                      value={vol.id || ''}
                      onChange={v =>
                        updateVol({
                          id: typeof v === 'string' ? v : (v?.target?.value ?? ''),
                        })
                      }
                    />
                  </div>
                  <div className="map-editor__field">
                    <label className="map-editor__label">Shape</label>
                    <select
                      className="ps-input"
                      value={shape}
                      onChange={e => {
                        const nextShape = e.target.value;
                        if (nextShape === 'cylinder') {
                          updateVol({
                            shape: 'cylinder',
                            center,
                            radius: vol.radius ?? 1.5,
                            zMin: vol.zMin ?? min[2] ?? -1,
                            zMax: vol.zMax ?? max[2] ?? 3,
                          });
                        } else {
                          updateVol({
                            shape: 'aabb',
                            min: Array.isArray(vol.min)
                              ? vol.min
                              : [
                                  center[0] - (vol.radius ?? 1),
                                  center[1] - (vol.radius ?? 1),
                                  vol.zMin ?? 0,
                                ],
                            max: Array.isArray(vol.max)
                              ? vol.max
                              : [
                                  center[0] + (vol.radius ?? 1),
                                  center[1] + (vol.radius ?? 1),
                                  vol.zMax ?? 2,
                                ],
                          });
                        }
                      }}
                    >
                      <option value="aabb">Box (AABB)</option>
                      <option value="cylinder">Cylinder</option>
                    </select>
                  </div>
                  {shape === 'aabb' ? (
                    <>
                      <div className="map-editor__row map-editor__row--center">
                        <span className="map-editor__micro-label">Min</span>
                        {[0, 1, 2].map(axis => (
                          <InputNumber
                            key={axis}
                            step={0.5}
                            value={min[axis] ?? 0}
                            onChange={v => {
                              const nextMin = [...min];
                              nextMin[axis] = Number(v) || 0;
                              updateVol({ min: nextMin });
                            }}
                            aria-label={`Volume min ${['X', 'Y', 'Z'][axis]}`}
                          />
                        ))}
                      </div>
                      <div className="map-editor__row map-editor__row--center">
                        <span className="map-editor__micro-label">Max</span>
                        {[0, 1, 2].map(axis => (
                          <InputNumber
                            key={axis}
                            step={0.5}
                            value={max[axis] ?? 0}
                            onChange={v => {
                              const nextMax = [...max];
                              nextMax[axis] = Number(v) || 0;
                              updateVol({ max: nextMax });
                            }}
                            aria-label={`Volume max ${['X', 'Y', 'Z'][axis]}`}
                          />
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="map-editor__row map-editor__row--center">
                        <span className="map-editor__micro-label">Ctr</span>
                        {[0, 1, 2].map(axis => (
                          <InputNumber
                            key={axis}
                            step={0.5}
                            value={center[axis] ?? 0}
                            onChange={v => {
                              const nextCtr = [...center];
                              nextCtr[axis] = Number(v) || 0;
                              updateVol({ center: nextCtr });
                            }}
                            aria-label={`Volume center ${['X', 'Y', 'Z'][axis]}`}
                          />
                        ))}
                      </div>
                      <div className="map-editor__row map-editor__row--center">
                        <span className="map-editor__micro-label">Rad</span>
                        <InputNumber
                          min={0.1}
                          step={0.25}
                          value={vol.radius ?? 1.5}
                          onChange={v => updateVol({ radius: Math.max(0.1, Number(v) || 1) })}
                          aria-label="Volume radius"
                        />
                        <span className="map-editor__micro-label">Z</span>
                        <InputNumber
                          step={0.5}
                          value={vol.zMin ?? -1}
                          onChange={v => updateVol({ zMin: Number(v) || 0 })}
                          aria-label="Volume zMin"
                        />
                        <InputNumber
                          step={0.5}
                          value={vol.zMax ?? 3}
                          onChange={v => updateVol({ zMax: Number(v) || 0 })}
                          aria-label="Volume zMax"
                        />
                      </div>
                    </>
                  )}
                  {renderScriptConnector(
                    'On Enter',
                    vol.onEnter || vol.trigger || '',
                    val => updateVol({ onEnter: val || undefined }),
                    'scripts/on_enter.pxs'
                  )}
                  {renderScriptConnector(
                    'On Exit',
                    vol.onExit || '',
                    val => updateVol({ onExit: val || undefined }),
                    'scripts/on_exit.pxs'
                  )}
                  <div className="map-editor__row map-editor__row--between">
                    <label className="map-editor__toggle">
                      <input
                        type="checkbox"
                        checked={vol.onlyAvatar !== false}
                        onChange={e => updateVol({ onlyAvatar: e.target.checked })}
                      />
                      Avatar only
                    </label>
                    <Button
                      size="sm"
                      appearance="primary"
                      color="red"
                      onClick={() => {
                        const next = (map.triggerVolumes || []).filter((_, i) => i !== idx);
                        setMap(prev => ({ ...(prev || {}), triggerVolumes: next }));
                        setDirty(true);
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              );
            })}
            {(map?.triggerVolumes || []).length === 0 && (
              <div className="map-editor__hint">No spatial trigger volumes configured.</div>
            )}
          </div>
        </div>

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>Declarative Map VFX Hooks</span>
          </div>
          <div className="map-editor__stack-md map-editor__mt-sm">
            {[
              { key: 'ambient', label: 'Ambient Zone VFX' },
              { key: 'onEnter', label: 'On Zone Enter VFX' },
              { key: 'onTrigger', label: 'On Tile Select / Trigger VFX' },
            ].map(hook => (
              <div key={hook.key} className="map-editor__field">
                <label className="map-editor__label">{hook.label}</label>
                <VfxPicker
                  value={map?.vfxHooks?.[hook.key] || ''}
                  onChange={val => {
                    setMap(prev => ({
                      ...(prev || {}),
                      vfxHooks: { ...(prev?.vfxHooks || {}), [hook.key]: val },
                    }));
                    setDirty(true);
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

MapTriggersSection.propTypes = {
  map: PropTypes.object,
  setMap: PropTypes.func.isRequired,
  cells: PropTypes.array.isRequired,
  heights: PropTypes.array.isRequired,
  attributes: PropTypes.array.isRequired,
  selectedCell: PropTypes.object,
  sprites: PropTypes.array.isRequired,
  objects: PropTypes.array.isRequired,
  triggers: PropTypes.object.isRequired,
  setTriggers: PropTypes.func.isRequired,
  editorModeMachine: PropTypes.object.isRequired,
  setSelectedSprite: PropTypes.func.isRequired,
  setSelectedObject: PropTypes.func.isRequired,
  pushHistory: PropTypes.func.isRequired,
  setDirty: PropTypes.func.isRequired,
  openScriptPath: PropTypes.func.isRequired,
  renderScriptConnector: PropTypes.func.isRequired,
};
