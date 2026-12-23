import { Film, Layers } from 'lucide-react';
import { InputNumber } from '@pixospritz/ui';
import {
  BAKER_SIZE_PRESETS,
  mapClipToCanonicalAction,
  selectCoreRpgClips,
} from './spriteBakerEngine.js';

export function SpriteBakerSettingsCards({
  activeTab,
  cellWidth,
  setCellWidth,
  cellHeight,
  setCellHeight,
  dirCount,
  setDirCount,
  framesPerClip,
  setFramesPerClip,
  fps,
  setFps,
  pitchDeg,
  setPitchDeg,
  availableClips,
  selectedClips,
  setSelectedClips,
  setPreviewClip,
  toggleClip,
  pixelate,
  setPixelate,
  outline,
  setOutline,
  groundShadow,
  setGroundShadow,
  posterizeLevels,
  setPosterizeLevels,
}) {
  return (
    <>
      <section className="sprite-baker__card">
        <h3>2. Resolution &amp; Turntable</h3>
        <div className="sprite-baker__presets">
          {BAKER_SIZE_PRESETS.map(p => (
            <button
              key={p.label}
              type="button"
              className={`sprite-baker__pill${
                cellWidth === p.w && cellHeight === p.h ? ' is-active' : ''
              }`}
              onClick={() => {
                setCellWidth(p.w);
                setCellHeight(p.h);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="sprite-baker__grid-2">
          <label className="sprite-baker__field">
            <span>Cell Width (px)</span>
            <InputNumber min={16} max={512} value={cellWidth} onChange={setCellWidth} />
          </label>
          <label className="sprite-baker__field">
            <span>Cell Height (px)</span>
            <InputNumber min={16} max={512} value={cellHeight} onChange={setCellHeight} />
          </label>
          <label className="sprite-baker__field">
            <span>Directions</span>
            <select
              className="ps-input"
              value={dirCount}
              onChange={e => setDirCount(Number(e.target.value))}
            >
              <option value={4}>4 Directions (S/W/E/N)</option>
              <option value={8}>8 Directions (45° turntable)</option>
            </select>
          </label>
          <label className="sprite-baker__field">
            <span>Frames / Clip (N)</span>
            <InputNumber min={1} max={16} value={framesPerClip} onChange={setFramesPerClip} />
          </label>
          <label className="sprite-baker__field">
            <span>Playback FPS</span>
            <InputNumber min={1} max={30} value={fps} onChange={setFps} />
          </label>
          <label className="sprite-baker__field">
            <span>Camera Pitch (°)</span>
            <InputNumber min={0} max={75} value={pitchDeg} onChange={setPitchDeg} />
          </label>
        </div>
      </section>

      {activeTab === 'browser' && availableClips.length > 0 && (
        <section className="sprite-baker__card">
          <h3>
            <Film size={13} /> Animations ({selectedClips.length}/{availableClips.length})
          </h3>
          <div className="sprite-baker__presets">
            <button
              type="button"
              className="sprite-baker__pill"
              onClick={() => setSelectedClips(selectCoreRpgClips(availableClips, 6))}
            >
              Core RPG
            </button>
            <button
              type="button"
              className="sprite-baker__pill"
              onClick={() => setSelectedClips([...availableClips])}
            >
              All
            </button>
            <button
              type="button"
              className="sprite-baker__pill"
              onClick={() => setSelectedClips([])}
            >
              None
            </button>
          </div>
          <div className="sprite-baker__clips">
            {availableClips.map(clip => {
              const checked = selectedClips.includes(clip);
              const mapped = mapClipToCanonicalAction(clip);
              return (
                <label
                  key={clip}
                  className="sprite-baker__check"
                  onClick={() => setPreviewClip(clip)}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleClip(clip)} />
                  <span>
                    {clip}
                    {mapped && mapped.action !== clip.toLowerCase() ? (
                      <em className="sprite-baker__clip-alias">→ {mapped.action}</em>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      <section className="sprite-baker__card">
        <h3>
          <Layers size={13} /> 3. 2.5HD Pixelation &amp; Outline Filter
        </h3>
        <div className="sprite-baker__checks">
          <label className="sprite-baker__check">
            <input
              type="checkbox"
              checked={pixelate}
              onChange={e => setPixelate(e.target.checked)}
            />
            <span>Crisp Pixelation (nearest-neighbor + sharp alpha)</span>
          </label>
          <label className="sprite-baker__check">
            <input type="checkbox" checked={outline} onChange={e => setOutline(e.target.checked)} />
            <span>1px Dark Ink Silhouette Outline</span>
          </label>
          <label className="sprite-baker__check">
            <input
              type="checkbox"
              checked={groundShadow}
              onChange={e => setGroundShadow(e.target.checked)}
            />
            <span>Ambient Ground Shadow</span>
          </label>
        </div>
        <label className="sprite-baker__field">
          <span>Cel / Palette Quantization</span>
          <select
            className="ps-input"
            value={posterizeLevels}
            onChange={e => setPosterizeLevels(Number(e.target.value))}
          >
            <option value={0}>Off (Full 24-bit color)</option>
            <option value={8}>8 levels (Retro PS1)</option>
            <option value={12}>12 levels (Stylized 2.5HD)</option>
            <option value={16}>16 levels (Painterly 2.5HD)</option>
            <option value={24}>24 levels (Subtle Cel)</option>
          </select>
        </label>
      </section>
    </>
  );
}
