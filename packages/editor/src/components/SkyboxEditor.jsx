import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Modal } from '@pixospritz/ui';
import { SelectPicker } from '@pixospritz/ui/studio';
import './SkyboxEditor.css';

const PRESETS = [
  { value: 'cosmic', label: 'Cosmic', description: 'Starfield nebula with drifting auroras.' },
  { value: 'morning', label: 'Morning', description: 'Soft blue dawn with warm horizon glow.' },
  { value: 'sky', label: 'Clear sky', description: 'Bright daytime gradient with cloud wisps.' },
  { value: 'sunset', label: 'Sunset', description: 'Violet-orange dusk banding.' },
  { value: 'matrix', label: 'Matrix', description: 'Digital code rain void.' },
  { value: 'neon', label: 'Neon', description: 'Cyberpunk magenta/cyan gradient.' },
];

const PREVIEW = {
  cosmic: 'linear-gradient(#171347, #552d83 58%, #e98b92)',
  morning: 'linear-gradient(#75bde8, #f2d7a2 70%, #80a96b)',
  sky: 'linear-gradient(#2678c8, #8fd1f1 68%, #c6e8d3)',
  sunset: 'linear-gradient(#531f71, #e96859 58%, #ffd48b)',
  matrix: 'repeating-linear-gradient(0deg, #020b07, #020b07 9px, #0b4830 10px)',
  neon: 'linear-gradient(135deg, #1e064c, #db168d 48%, #08d9ed)',
};

export default function SkyboxEditor({
  maps = [],
  onApply,
  onClose,
  readMapSkybox,
  embedded = false,
}) {
  const [mapId, setMapId] = useState(maps[0] || '');
  const [shader, setShader] = useState('cosmic');
  const [currentSkybox, setCurrentSkybox] = useState('');
  const [timeScale, setTimeScale] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setCurrentSkybox('');
    if (!mapId || !readMapSkybox) return undefined;
    readMapSkybox(mapId)
      .then(value => {
        if (cancelled) return;
        setCurrentSkybox(value || '');
        if (PREVIEW[value]) setShader(value);
      })
      .catch(() => {
        if (!cancelled) setCurrentSkybox('');
      });
    return () => {
      cancelled = true;
    };
  }, [mapId, readMapSkybox]);

  const apply = async () => {
    setSaving(true);
    setError('');
    try {
      await onApply?.({ mapId, shader, timeScale });
      setCurrentSkybox(shader);
    } catch (err) {
      setError(err.message || 'Could not apply skybox.');
    } finally {
      setSaving(false);
    }
  };

  const activePreset = PRESETS.find(p => p.value === shader);

  return (
    <Modal
      title="Skybox presets"
      onClose={onClose}
      embedded={embedded}
      wide
      bodyClassName="ps-skybox-editor__body"
      footer={
        <>
          {!embedded && (
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button variant="primary" disabled={!mapId || saving} onClick={apply}>
            {saving ? 'Applying…' : 'Apply to map'}
          </Button>
        </>
      }
    >
      {maps.length === 0 && (
        <p className="ps-skybox-editor__empty" role="status">
          Open or create a package with at least one map to apply a skybox.
        </p>
      )}
      <div
        className="ps-skybox-editor__preview"
        style={{ background: PREVIEW[shader] }}
        role="img"
        aria-label={`${shader} skybox preview`}
      >
        <span>{shader}</span>
      </div>
      <div className="ps-skybox-editor__fields">
        <p className="ps-skybox-editor__current" aria-live="polite">
          Current map setting: <strong>{currentSkybox || 'engine default'}</strong>
        </p>
        <Field label="Built-in skybox" htmlFor="skybox-preset" hint={activePreset?.description}>
          <SelectPicker
            id="skybox-preset"
            data={PRESETS}
            value={shader}
            cleanable={false}
            block
            onChange={setShader}
          />
        </Field>
        <Field
          label="Animation speed"
          htmlFor="skybox-timescale"
          hint="Multiplies the skybox shader time (0 = frozen, 2 = double speed)."
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              id="skybox-timescale"
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={timeScale}
              onChange={e => setTimeScale(parseFloat(e.target.value))}
              style={{ flex: 1 }}
            />
            <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: 34 }}>
              {timeScale.toFixed(2)}x
            </span>
          </div>
        </Field>
        <Field label="Apply to map" htmlFor="skybox-map">
          <SelectPicker
            id="skybox-map"
            data={maps.map(id => ({ value: id, label: id }))}
            value={mapId}
            cleanable={false}
            block
            onChange={setMapId}
          />
        </Field>
      </div>
      {error && (
        <p className="ps-skybox-editor__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

SkyboxEditor.propTypes = {
  maps: PropTypes.arrayOf(PropTypes.string),
  onApply: PropTypes.func,
  onClose: PropTypes.func,
  readMapSkybox: PropTypes.func,
  embedded: PropTypes.bool,
};
