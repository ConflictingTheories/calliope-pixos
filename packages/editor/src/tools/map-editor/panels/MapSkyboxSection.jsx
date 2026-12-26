/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { ExternalLink } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import { normRgbToHex, hexToNormRgb } from '../../../shared/colorUtils.js';
import { SKYBOX_PRESETS } from '../render/mapWebGLRenderer.js';
import { AtmosphereAndLensPanel } from './AtmosphereAndLensPanel.jsx';
import { MapDecalsSection } from './MapDecalsSection.jsx';

/**
 * Skybox, Mode, Audio, Atmosphere & Decals panel for MapLayerInspector.
 */
export function MapSkyboxSection({
  map,
  setMap,
  cells,
  heights,
  selectedCell,
  setDirty,
  availableShaders,
  availableTilesets,
  availableModes,
  availableAudio,
  editorModeMachine,
  onOpenAsset,
}) {
  return (
    <div className="map-editor__panel">
      <div className="map-editor__panel-header">
        <span>Sky, Mode &amp; References</span>
      </div>
      <div className="map-editor__panel-body">
        <div className="map-editor__field">
          <div className="map-editor__section-title">
            <label className="map-editor__label">Skybox Shader</label>
            {onOpenAsset && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => onOpenAsset('skybox-editor')}
                title="Customize preset shaders in PXSL or create a new skybox"
              >
                Customize / New ↗
              </Button>
            )}
          </div>
          <div className="map-editor__skybox-grid">
            {SKYBOX_PRESETS.map(preset => {
              const active = (map?.skyboxShader || map?.skybox || 'cosmic') === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`map-editor__skybox-card${active ? ' is-selected' : ''}`}
                  onClick={() => {
                    setMap(prev => ({
                      ...(prev || {}),
                      skyboxShader: preset.id,
                      skybox: preset.id,
                    }));
                    setDirty(true);
                  }}
                >
                  <div className="map-editor__skybox-swatch" style={{ background: preset.bg }} />
                  <span>{preset.label}</span>
                </button>
              );
            })}
            {(Array.isArray(availableShaders) ? availableShaders : [])
              .filter(p => typeof p === 'string' && /\.pxsl$/i.test(p))
              .map(shaderPath => {
                const active = (map?.skyboxShader || map?.skybox) === shaderPath;
                const shortName = shaderPath
                  .split('/')
                  .pop()
                  .replace(/\.pxsl$/i, '');
                return (
                  <button
                    key={shaderPath}
                    type="button"
                    className={`map-editor__skybox-card${active ? ' is-selected' : ''}`}
                    title={`Custom PXSL Skybox: ${shaderPath}`}
                    onClick={() => {
                      setMap(prev => ({
                        ...(prev || {}),
                        skyboxShader: shaderPath,
                        skybox: shaderPath,
                      }));
                      setDirty(true);
                    }}
                  >
                    <div
                      className="map-editor__skybox-swatch"
                      style={{
                        background: 'linear-gradient(135deg, #0f172a, #38bdf8 55%, #a855f7)',
                      }}
                    />
                    <span>{shortName} (.pxsl)</span>
                  </button>
                );
              })}
          </div>
          <div className="map-editor__row map-editor__row--between ps-mt-sm">
            <label className="map-editor__label" htmlFor="map-skybox-timescale">
              Sky Speed ({Number(map?.skyboxTimeScale ?? 1).toFixed(2)}x)
            </label>
            <input
              id="map-skybox-timescale"
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={Number(map?.skyboxTimeScale ?? 1)}
              onChange={e => {
                const val = parseFloat(e.target.value);
                setMap(prev => ({
                  ...(prev || {}),
                  skyboxTimeScale: Number.isFinite(val) ? val : 1,
                }));
                setDirty(true);
              }}
            />
          </div>
          <div className="map-editor__row map-editor__row--between ps-mt-xs">
            <label className="map-editor__toggle">
              <input
                type="checkbox"
                checked={Array.isArray(map?.skyboxTint)}
                onChange={e => {
                  setMap(prev => ({
                    ...(prev || {}),
                    skyboxTint: e.target.checked ? [1, 1, 1] : undefined,
                  }));
                  setDirty(true);
                }}
              />
              <span>Sky Tint</span>
            </label>
            {Array.isArray(map?.skyboxTint) && (
              <input
                type="color"
                aria-label="Skybox tint color"
                value={normRgbToHex(map.skyboxTint, '#ffffff')}
                onChange={e => {
                  setMap(prev => ({ ...(prev || {}), skyboxTint: hexToNormRgb(e.target.value) }));
                  setDirty(true);
                }}
              />
            )}
          </div>
        </div>

        <div className="map-editor__field">
          <label className="map-editor__label">Tileset Reference</label>
          <div className="map-editor__script-row">
            {availableTilesets.length > 0 ? (
              <select
                className="ps-input"
                value={map?.tileset || ''}
                onChange={e => {
                  setMap(prev => ({ ...(prev || {}), tileset: e.target.value }));
                  setDirty(true);
                }}
              >
                {!availableTilesets.includes(map?.tileset) && map?.tileset && (
                  <option value={map.tileset}>{map.tileset}</option>
                )}
                {availableTilesets.map(ts => (
                  <option key={ts} value={ts}>
                    {ts}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                value={map?.tileset || ''}
                onChange={v => {
                  const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                  setMap(prev => ({ ...(prev || {}), tileset: val }));
                  setDirty(true);
                }}
              />
            )}
            {onOpenAsset && map?.tileset && (
              <Button
                size="sm"
                variant="ghost"
                title={`Open tilesets/${map.tileset}/tileset.json`}
                onClick={() => onOpenAsset(`tilesets/${map.tileset}/tileset.json`)}
              >
                <ExternalLink size={12} />
              </Button>
            )}
          </div>
        </div>

        <div className="map-editor__field">
          <label className="map-editor__label">Default Game Mode</label>
          {availableModes.length > 0 ? (
            <select
              className="ps-input"
              value={map?.mode || ''}
              onChange={e => {
                setMap(prev => ({ ...(prev || {}), mode: e.target.value }));
                setDirty(true);
              }}
            >
              <option value="">— Default —</option>
              {availableModes.map(m => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : (
            <Input
              value={map?.mode || ''}
              onChange={v => {
                const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                setMap(prev => ({ ...(prev || {}), mode: val }));
                setDirty(true);
              }}
              placeholder="e.g. explore, battle"
            />
          )}
        </div>

        <div className="map-editor__field">
          <label className="map-editor__label">Background Music (BGM)</label>
          <div className="map-editor__script-row">
            {availableAudio.length > 0 ? (
              <select
                className="ps-input"
                value={map?.audioSrc || ''}
                onChange={e => {
                  setMap(prev => ({ ...(prev || {}), audioSrc: e.target.value }));
                  setDirty(true);
                }}
              >
                <option value="">— None —</option>
                {map?.audioSrc && !availableAudio.includes(map.audioSrc) && (
                  <option value={map.audioSrc}>{map.audioSrc}</option>
                )}
                {availableAudio.map(a => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                value={map?.audioSrc || ''}
                onChange={v => {
                  const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                  setMap(prev => ({ ...(prev || {}), audioSrc: val }));
                  setDirty(true);
                }}
                placeholder="audio/bgm.mp3"
              />
            )}
            {onOpenAsset && map?.audioSrc && (
              <Button
                size="sm"
                variant="ghost"
                title={`Open ${map.audioSrc}`}
                onClick={() => onOpenAsset(map.audioSrc)}
              >
                <ExternalLink size={12} />
              </Button>
            )}
          </div>
        </div>

        <div className="map-editor__field">
          <label className="map-editor__label">Ambient Sound (Loop)</label>
          <div className="map-editor__script-row">
            {availableAudio.length > 0 ? (
              <select
                className="ps-input"
                value={map?.ambientSound || ''}
                onChange={e => {
                  setMap(prev => ({
                    ...(prev || {}),
                    ambientSound: e.target.value || undefined,
                  }));
                  setDirty(true);
                }}
              >
                <option value="">— None —</option>
                {map?.ambientSound && !availableAudio.includes(map.ambientSound) && (
                  <option value={map.ambientSound}>{map.ambientSound}</option>
                )}
                {availableAudio.map(a => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                value={map?.ambientSound || ''}
                onChange={v => {
                  const val = typeof v === 'string' ? v : (v?.target?.value ?? '');
                  setMap(prev => ({ ...(prev || {}), ambientSound: val || undefined }));
                  setDirty(true);
                }}
                placeholder="audio/wind_loop.ogg"
              />
            )}
            {onOpenAsset && map?.ambientSound && (
              <Button
                size="sm"
                variant="ghost"
                title={`Open ${map.ambientSound}`}
                onClick={() => onOpenAsset(map.ambientSound)}
              >
                <ExternalLink size={12} />
              </Button>
            )}
          </div>
        </div>

        <AtmosphereAndLensPanel
          map={map}
          setMap={setMap}
          setDirty={setDirty}
          selectedCell={selectedCell}
        />

        <div className="map-editor__divider">
          <div className="map-editor__section-title">
            <span>
              Particle Emitters ({Array.isArray(map?.emitters) ? map.emitters.length : 0})
            </span>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => editorModeMachine?.send?.({ type: 'SET_MODE_EMITTERS' })}
            >
              Open Emitters Layer →
            </Button>
          </div>
        </div>

        <MapDecalsSection
          map={map}
          setMap={setMap}
          cells={cells}
          heights={heights}
          selectedCell={selectedCell}
          setDirty={setDirty}
        />
      </div>
    </div>
  );
}
