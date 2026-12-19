/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { Bug, Flag, Layers, Activity, Save, Terminal, X, Play } from 'lucide-react';
import PixoScriptInterpreter from 'pixospritz-core/engine/scripting/PixoScriptInterpreter.js';
import './PlaytestDevTools.css';

const TABS = [
  { id: 'flags', label: 'Flags', icon: Flag },
  { id: 'repl', label: 'Lua REPL', icon: Terminal },
  { id: 'overlays', label: 'Overlays', icon: Layers },
  { id: 'profiler', label: 'Profiler', icon: Activity },
  { id: 'saves', label: 'Saves', icon: Save },
];

/**
 * In-Player DevTools Drawer for Studio SceneTest playtest sessions.
 * Provides live Flag inspection/editing, Lua REPL console, walkability/height/hitbox overlays,
 * draw-call/frame-time profiler, and save-slot state viewer.
 * @param {{ engineRef: Record<string, any>, fps: number, onClose: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function PlaytestDevTools({ engineRef, fps, onClose }) {
  const [activeTab, setActiveTab] = useState('flags');
  const [flags, setFlags] = useState({});
  const [flagDrafts, setFlagDrafts] = useState({});
  const [focusedFlagKey, setFocusedFlagKey] = useState(null);
  const [newFlagKey, setNewFlagKey] = useState('');
  const [newFlagVal, setNewFlagVal] = useState('');
  const [replInput, setReplInput] = useState('');
  const [replHistory, setReplHistory] = useState([]);
  const replInterpRef = useRef({ engine: null, interp: null });
  const [heightOverlay, setHeightOverlay] = useState(false);
  const [hitboxOverlay, setHitboxOverlay] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [shadowsEnabled, setShadowsEnabled] = useState(true);
  const [spriteShadowMode, setSpriteShadowMode] = useState('directional');
  const [shadowStrength, setShadowStrength] = useState(0.55);
  const [profiler, setProfiler] = useState({
    simTick: 0,
    drawCalls: 0,
    triangles: 0,
    programs: 0,
    buffers: 0,
    textures: 0,
    bodies: 0,
    triggers: 0,
    particles: 0,
    avgFrameMs: null,
    p95FrameMs: null,
    withinBudget: true,
    samples: [],
  });
  const [saveSlots, setSaveSlots] = useState([]);

  // Refresh live engine state every 350ms while DevTools drawer is open
  useEffect(() => {
    const sync = () => {
      const eng = engineRef?.current;
      if (!eng) return;
      if (eng.store?.all) {
        const nextFlags = { ...eng.store.all() };
        setFlags(nextFlags);
        setFlagDrafts(prev => {
          const updated = {};
          for (const [k, v] of Object.entries(nextFlags)) {
            updated[k] =
              focusedFlagKey === k && k in prev
                ? prev[k]
                : typeof v === 'object'
                  ? JSON.stringify(v)
                  : String(v);
          }
          return updated;
        });
      }
      setHeightOverlay(Boolean(eng.debugHeightOverlay));
      setHitboxOverlay(Boolean(eng.debugHitboxes));
      setTimeScale(eng.timeScale ?? 1);
      const shadowCfg = eng.renderManager?.shadowManager?.config;
      if (shadowCfg) {
        setShadowsEnabled(shadowCfg.enabled !== false);
        setSpriteShadowMode(
          shadowCfg.spriteShadowMode === 'pixel-vfx' ? 'pixel-vfx' : 'directional'
        );
        setShadowStrength(typeof shadowCfg.strength === 'number' ? shadowCfg.strength : 0.55);
      }

      const rm = eng.renderManager;
      const statsSnap = rm?.getStats?.() || rm?.stats?.snapshot?.() || rm?.stats || {};
      const dbg = rm?.debug || {};
      const frameReport =
        rm?.stats?.getFrameReport?.() || eng.renderStats?.getFrameReport?.() || null;
      const totalDraws = (dbg.tilesDrawn || 0) + (dbg.spritesDrawn || 0) + (dbg.objectsDrawn || 0);
      setProfiler({
        simTick: eng.simTick ?? 0,
        drawCalls: statsSnap.drawCalls ?? rm?.drawCalls ?? totalDraws,
        triangles: statsSnap.triangles ?? (dbg.tilesDrawn || 0) * 2,
        programs: statsSnap.programs ?? 0,
        buffers: statsSnap.buffers ?? 0,
        textures: statsSnap.textures ?? 0,
        bodies:
          (eng.physicsManager?.bodies?.length || 0) +
          (eng.physicsManager?.staticBodies?.length || 0),
        triggers: eng.physicsManager?.triggerVolumes?.size || 0,
        particles: eng.renderManager?.particleManager?.particles?.length || 0,
        avgFrameMs: frameReport?.avgFrameMs ?? null,
        p95FrameMs: frameReport?.p95FrameMs ?? null,
        withinBudget: frameReport ? Boolean(frameReport.withinBudget) : true,
        samples: Array.isArray(rm?.stats?._frameSamples)
          ? rm.stats._frameSamples.slice(-40)
          : frameReport?.avgFrameMs != null
            ? [frameReport.avgFrameMs]
            : [],
      });

      if (eng.saveManager?.getSlots) {
        setSaveSlots([...eng.saveManager.getSlots()]);
      }
    };
    sync();
    const id = setInterval(sync, 350);
    return () => clearInterval(id);
  }, [engineRef, focusedFlagKey]);

  const handleSetFlag = useCallback(
    (key, rawValue) => {
      const eng = engineRef?.current;
      if (!eng?.store?.set || !key) return;
      let parsed = rawValue;
      if (rawValue === 'true') parsed = true;
      else if (rawValue === 'false') parsed = false;
      else if (rawValue !== '' && !Number.isNaN(Number(rawValue))) parsed = Number(rawValue);
      eng.store.set(key, parsed);
      setFlags({ ...eng.store.all() });
    },
    [engineRef]
  );

  const handleAddFlag = useCallback(
    e => {
      e.preventDefault();
      if (!newFlagKey.trim()) return;
      handleSetFlag(newFlagKey.trim(), newFlagVal.trim());
      setNewFlagKey('');
      setNewFlagVal('');
    },
    [newFlagKey, newFlagVal, handleSetFlag]
  );

  const handleRunRepl = useCallback(
    async e => {
      e.preventDefault();
      const code = replInput.trim();
      if (!code) return;
      const eng = engineRef?.current;
      if (!eng) {
        setReplHistory(prev => [...prev, { code, output: 'Engine not running', error: true }]);
        return;
      }
      try {
        if (replInterpRef.current.engine !== eng || !replInterpRef.current.interp) {
          const interp = new PixoScriptInterpreter(eng);
          interp.initLibrary();
          replInterpRef.current = { engine: eng, interp };
        }
        const interp = replInterpRef.current.interp;
        const zone = eng.spritz?.world?.currentZone || null;
        interp.setScope({ _this: zone, zone, map: zone });
        const res = await interp.run(code);
        const out =
          res === undefined
            ? 'ok'
            : typeof res === 'object' && typeof res.toObject === 'function'
              ? JSON.stringify(res.toObject())
              : typeof res === 'object'
                ? JSON.stringify(res)
                : String(res);
        setReplHistory(prev => [...prev.slice(-39), { code, output: out, error: false }]);
      } catch (err) {
        setReplHistory(prev => [
          ...prev.slice(-39),
          { code, output: err?.message || String(err), error: true },
        ]);
      }
      setReplInput('');
    },
    [engineRef, replInput]
  );

  const toggleHeightOverlay = () => {
    const eng = engineRef?.current;
    if (!eng) return;
    eng.debugHeightOverlay = !eng.debugHeightOverlay;
    setHeightOverlay(eng.debugHeightOverlay);
  };

  const toggleHitboxOverlay = () => {
    const eng = engineRef?.current;
    if (!eng) return;
    eng.debugHitboxes = !eng.debugHitboxes;
    setHitboxOverlay(eng.debugHitboxes);
  };

  const applyTimeScale = val => {
    const eng = engineRef?.current;
    if (!eng) return;
    eng.setTimeScale?.(val, 0);
    setTimeScale(val);
  };

  const applyShadowConfig = patch => {
    const eng = engineRef?.current;
    if (!eng) return;
    if (typeof eng.setShadows === 'function') {
      eng.setShadows(patch);
    } else if (eng.renderManager?.shadowManager?.configure) {
      eng.renderManager.shadowManager.configure(patch);
    }
    if (patch.enabled !== undefined) setShadowsEnabled(Boolean(patch.enabled));
    if (patch.spriteShadowMode !== undefined) setSpriteShadowMode(patch.spriteShadowMode);
    if (patch.strength !== undefined) setShadowStrength(Number(patch.strength));
  };

  return (
    <aside className="ps-devtools-drawer" aria-label="Playtest DevTools">
      <div className="ps-devtools-drawer__header">
        <span className="ps-devtools-drawer__title">
          <Bug size={13} aria-hidden="true" /> DevTools
        </span>
        <button
          type="button"
          className="ps-btn-icon"
          onClick={onClose}
          aria-label="Close DevTools"
          title="Close DevTools"
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <div className="ps-devtools-drawer__tabs" role="tablist" aria-label="Playtest DevTools tabs">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`ps-devtools-drawer__tab${active ? ' is-active' : ''}`}
            >
              <Icon size={11} aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="ps-devtools-drawer__body">
        {activeTab === 'flags' && (
          <div>
            <form onSubmit={handleAddFlag} className="ps-devtools-drawer__form">
              <input
                className="ps-input ps-devtools-drawer__input-sm ps-devtools-drawer__input-flex"
                placeholder="flag key"
                value={newFlagKey}
                onChange={e => setNewFlagKey(e.target.value)}
              />
              <input
                className="ps-input ps-devtools-drawer__input-sm ps-devtools-drawer__input-val"
                placeholder="value"
                value={newFlagVal}
                onChange={e => setNewFlagVal(e.target.value)}
              />
              <button type="submit" className="ps-btn ps-devtools-drawer__btn-sm">
                Set
              </button>
            </form>
            {Object.keys(flags).length === 0 ? (
              <div className="ps-devtools-drawer__muted">No flags set yet.</div>
            ) : (
              Object.entries(flags).map(([k, v]) => (
                <div key={k} className="ps-devtools-drawer__flag-row">
                  <code className="ps-devtools-drawer__flag-key">{k}</code>
                  <input
                    className="ps-input ps-devtools-drawer__input-flag"
                    aria-label={`Flag ${k}`}
                    value={flagDrafts[k] ?? (typeof v === 'object' ? JSON.stringify(v) : String(v))}
                    onFocus={() => setFocusedFlagKey(k)}
                    onChange={e => setFlagDrafts(prev => ({ ...prev, [k]: e.target.value }))}
                    onBlur={e => {
                      setFocusedFlagKey(null);
                      handleSetFlag(k, e.target.value);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                  />
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'repl' && (
          <div className="ps-devtools-drawer__repl">
            <div className="ps-devtools-drawer__repl-log">
              {replHistory.length === 0 ? (
                <div className="ps-devtools-drawer__muted">
                  Run PixoScript (e.g. <code>return pixos.get_flag(&apos;gold&apos;)</code>)
                </div>
              ) : (
                replHistory.map((item, idx) => (
                  <div key={idx} className="ps-mb-sm">
                    <div className="ps-devtools-drawer__repl-code">&gt; {item.code}</div>
                    <div className={`ps-devtools-drawer__repl-out${item.error ? ' is-error' : ''}`}>
                      {item.output}
                    </div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleRunRepl} className="ps-row-tight">
              <input
                className="ps-input ps-devtools-drawer__repl-input"
                aria-label="Lua REPL input"
                placeholder="pixos.set_flag('hp', 99)"
                value={replInput}
                onChange={e => setReplInput(e.target.value)}
              />
              <button
                type="submit"
                className="ps-btn ps-devtools-drawer__repl-run"
                aria-label="Run script"
                title="Run script"
              >
                <Play size={11} aria-hidden="true" />
              </button>
            </form>
          </div>
        )}

        {activeTab === 'overlays' && (
          <div className="ps-devtools-drawer__stack">
            <label className="ps-devtools-drawer__check">
              <input type="checkbox" checked={heightOverlay} onChange={toggleHeightOverlay} />
              <span>Walkability &amp; Elevation Height Overlay</span>
            </label>
            <label className="ps-devtools-drawer__check">
              <input type="checkbox" checked={hitboxOverlay} onChange={toggleHitboxOverlay} />
              <span>2.5D Physics Hitbox &amp; Trigger Overlay</span>
            </label>
            <div className="ps-devtools-drawer__section">
              <label className="ps-devtools-drawer__check">
                <input
                  type="checkbox"
                  checked={shadowsEnabled}
                  onChange={e => applyShadowConfig({ enabled: e.target.checked })}
                />
                <span>Dynamic Shadows</span>
              </label>
              {shadowsEnabled && (
                <>
                  <div>
                    <div className="ps-devtools-drawer__sublabel">Sprite Shadow Style</div>
                    <div className="ps-row-tight">
                      {[
                        { id: 'directional', label: 'Directional' },
                        { id: 'pixel-vfx', label: 'Pixel VFX' },
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`ps-btn ps-devtools-drawer__btn-sm${spriteShadowMode === opt.id ? ' ps-btn-primary' : ' ps-btn-secondary'}`}
                          onClick={() => applyShadowConfig({ spriteShadowMode: opt.id })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="ps-devtools-drawer__range-field">
                    <span className="ps-devtools-drawer__sublabel">
                      Shadow Strength ({shadowStrength.toFixed(2)})
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={shadowStrength}
                      onChange={e => applyShadowConfig({ strength: parseFloat(e.target.value) })}
                    />
                  </label>
                </>
              )}
            </div>
            <div className="ps-devtools-drawer__section">
              <div className="ps-devtools-drawer__sublabel">
                Simulation Time Scale: {timeScale}x
              </div>
              <div className="ps-row-tight">
                {[0.25, 0.5, 1, 2].map(s => (
                  <button
                    key={s}
                    type="button"
                    className={`ps-btn ps-devtools-drawer__btn-sm${timeScale === s ? ' ps-btn-secondary' : ''}`}
                    onClick={() => applyTimeScale(s)}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'profiler' && (
          <div className="ps-devtools-drawer__profiler">
            <span className="ps-opacity-70">FPS</span>
            <strong>{fps ?? '—'}</strong>
            <span className="ps-opacity-70">Frame Time (Avg / p95)</span>
            <strong
              className={
                profiler.withinBudget
                  ? 'ps-devtools-drawer__status-ok'
                  : 'ps-devtools-drawer__status-err'
              }
            >
              {profiler.avgFrameMs != null
                ? `${profiler.avgFrameMs.toFixed(1)}ms / ${(profiler.p95FrameMs ?? profiler.avgFrameMs).toFixed(1)}ms`
                : '—'}
            </strong>
            <span className="ps-opacity-70">60fps Budget (16.6ms)</span>
            <strong
              className={
                profiler.withinBudget
                  ? 'ps-devtools-drawer__status-ok'
                  : 'ps-devtools-drawer__status-warn'
              }
            >
              {profiler.withinBudget ? 'Within budget' : 'Over budget'}
            </strong>
            {profiler.samples.length > 0 && (
              <div style={{ gridColumn: '1 / -1', marginTop: 4 }} aria-label="Frame time sparkline">
                <svg width="100%" height="34" viewBox="0 0 200 34" preserveAspectRatio="none">
                  <line
                    x1="0"
                    y1="17"
                    x2="200"
                    y2="17"
                    stroke="rgba(251,191,36,0.45)"
                    strokeDasharray="3,3"
                    strokeWidth="1"
                  />
                  {profiler.samples.map((ms, idx) => {
                    const barW = 200 / Math.max(1, profiler.samples.length);
                    const h = Math.max(2, Math.min(32, (Number(ms) / 33.3) * 32));
                    const fill = Number(ms) > 16.67 ? '#f87171' : '#34d399';
                    return (
                      <rect
                        key={idx}
                        x={idx * barW}
                        y={34 - h}
                        width={Math.max(1, barW - 1)}
                        height={h}
                        fill={fill}
                      />
                    );
                  })}
                </svg>
              </div>
            )}
            <span className="ps-opacity-70">Fixed Sim Tick (60Hz)</span>
            <strong>{profiler.simTick}</strong>
            <span className="ps-opacity-70">Draw Calls (Scene)</span>
            <strong>{profiler.drawCalls}</strong>
            <span className="ps-opacity-70">Est. Tile Triangles</span>
            <strong>{profiler.triangles}</strong>
            <span className="ps-opacity-70">GL Programs / Buffers / Tex</span>
            <strong>
              {profiler.programs} / {profiler.buffers} / {profiler.textures}
            </strong>
            <span className="ps-opacity-70">Physics Bodies</span>
            <strong>{profiler.bodies}</strong>
            <span className="ps-opacity-70">Trigger Volumes</span>
            <strong>{profiler.triggers}</strong>
            <span className="ps-opacity-70">Active Particles</span>
            <strong>{profiler.particles}</strong>
          </div>
        )}

        {activeTab === 'saves' && (
          <div className="ps-flex-col-sm">
            <button
              type="button"
              className="ps-btn"
              onClick={async () => {
                await engineRef?.current?.saveManager?.quickSave?.();
                setSaveSlots([...(engineRef?.current?.saveManager?.getSlots?.() || [])]);
              }}
            >
              Quick Save (Slot 0)
            </button>
            {saveSlots.length === 0 ? (
              <div className="ps-devtools-drawer__muted">No save slots recorded yet.</div>
            ) : (
              saveSlots.map(slot => (
                <div key={slot.id} className="ps-devtools-drawer__save-card">
                  <div>
                    <div className="ps-devtools-drawer__save-name">
                      {slot.name || `Slot ${slot.id}`}
                    </div>
                    <div className="ps-devtools-drawer__save-meta">
                      {slot.zone || 'unknown'} · {slot.branch || 'main'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ps-btn ps-devtools-drawer__btn-xs"
                    onClick={() => engineRef?.current?.saveManager?.loadGame?.(slot.id)}
                  >
                    Load
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

PlaytestDevTools.propTypes = {
  engineRef: PropTypes.shape({ current: PropTypes.any }),
  fps: PropTypes.number,
  onClose: PropTypes.func,
};
